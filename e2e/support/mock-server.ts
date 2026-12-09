/**
 * Shared layer: a programmable GraphQL server for the CLI under test to talk to. It has no knowledge of any
 * domain and no data of its own.
 *
 * Requests are answered by MSW handlers (https://mswjs.io) held in a list that `use()` prepends to, so the
 * latest registered mock wins and a spec can mock the same request again with a different response. A request
 * no handler answers gets the GraphQL error `No mock registered for <type> <name>`, so a missing mock is obvious
 * and a spec cannot pass by accident. Every request is logged (type, operation, root field, variables, bearer
 * token) so specs can assert on what the CLI actually sent, for example that no mutation was made.
 *
 * `GET /__control/requests?type=&operation=&field=&select=` serves that log as JSON (`select` picks one property,
 * dotted paths allowed), so a spec and a QA run can run the same `curl` in the terminal to see what the CLI sent.
 * Any other `/__control/*` request is handed to an optional `control` handler; this file serves none itself (the
 * agent runner provides one in e2e/agent-runner).
 */
import {getResponse, type RequestHandler} from 'msw'
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http'
import {type AddressInfo} from 'node:net'

export type GraphqlOperationType = 'mutation' | 'query' | 'subscription'

export type LoggedRequest = {
  field?: string
  operation?: string
  query: string
  token?: string
  type: GraphqlOperationType
  variables: Record<string, unknown>
}

export type RequestFilter = {
  field?: string
  operation?: string
  type?: GraphqlOperationType
}

export type ControlRequest = {
  body: unknown
  method: string
  path: string
  searchParams: URLSearchParams
}

export type ControlResponse = {body?: unknown; status?: number}

/** Handles `/__control/*` requests; returning `undefined` answers 404. */
export type ControlHandler = (request: ControlRequest) => Promise<ControlResponse | undefined>

export type MockServer = {
  requests: (filter?: RequestFilter) => LoggedRequest[]
  /** Drops every registered handler and clears the request log. */
  reset: () => void
  stop: () => Promise<void>
  url: string
  /** Registers handlers ahead of any already registered, so the latest registration wins. */
  use: (...handlers: RequestHandler[]) => void
}

export type MockServerOptions = {
  control?: ControlHandler
  port?: number
}

export const CONTROL_PREFIX = '/__control/'

const OPERATION_HEADER = /^\s*(?:(query|mutation|subscription)\b\s*([A-Za-z_]\w*)?)?/
const ROOT_FIELD = /^\s*\{\s*(?:[A-Za-z_]\w*\s*:\s*)?([A-Za-z_]\w*)/

function skipVariableDefinitions(query: string, from: number): number {
  let index = from
  while (/\s/.test(query[index] ?? '')) index++
  if (query[index] !== '(') return from

  let depth = 0
  for (; index < query.length; index++) {
    if (query[index] === '(') depth++
    if (query[index] === ')') depth--
    if (depth === 0) return index + 1
  }

  return from
}

export function describeOperation(query: string): Pick<LoggedRequest, 'field' | 'operation' | 'type'> {
  const header = OPERATION_HEADER.exec(query)
  const afterHeader = header ? header[0].length : 0
  const body = query.slice(skipVariableDefinitions(query, afterHeader))

  return {
    field: ROOT_FIELD.exec(body)?.[1],
    operation: header?.[2],
    type: (header?.[1] as GraphqlOperationType | undefined) ?? 'query',
  }
}

// An anonymous request makes MSW warn once per named handler; only `operation()` handlers can serve one.
function isCatchAllHandler(handler: RequestHandler): boolean {
  return (handler as {info?: {operationType?: string}}).info?.operationType === 'all'
}

function pick(value: unknown, dottedPath: string): unknown {
  let current = value
  for (const key of dottedPath.split('.')) {
    current = (current as Record<string, unknown> | undefined)?.[key]
  }

  return current
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(chunk as Buffer)
  }

  return Buffer.concat(chunks)
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {'content-type': 'application/json'})
  response.end(JSON.stringify(body))
}

export async function startMockServer(options: MockServerOptions = {}): Promise<MockServer> {
  let handlers: RequestHandler[] = []
  let log: LoggedRequest[] = []

  async function handleGraphql(request: IncomingMessage, response: ServerResponse, body: Buffer): Promise<void> {
    const payload = JSON.parse(body.toString('utf8')) as {query: string; variables?: Record<string, unknown>}
    const {authorization} = request.headers
    const entry: LoggedRequest = {
      ...describeOperation(payload.query),
      query: payload.query,
      token: authorization?.replace(/^Bearer\s+/i, ''),
      variables: payload.variables ?? {},
    }
    log.push(entry)

    const headers = new Headers()
    for (const [name, value] of Object.entries(request.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    }

    const candidates = entry.operation === undefined ? handlers.filter((handler) => isCatchAllHandler(handler)) : handlers
    const mocked = await getResponse(
      candidates,
      new Request(`http://${request.headers.host}${request.url}`, {body: new Uint8Array(body), headers, method: 'POST'}),
    )

    if (mocked === undefined) {
      const target = entry.operation ?? entry.field ?? 'anonymous operation'
      sendJson(response, 200, {errors: [{message: `No mock registered for ${entry.type} ${target}`}]})
      return
    }

    response.writeHead(mocked.status, Object.fromEntries(mocked.headers))
    response.end(Buffer.from(await mocked.arrayBuffer()))
  }

  function requests(filter: RequestFilter = {}): LoggedRequest[] {
    return log.filter(
      (entry) =>
        (filter.field === undefined || entry.field === filter.field) &&
        (filter.operation === undefined || entry.operation === filter.operation) &&
        (filter.type === undefined || entry.type === filter.type),
    )
  }

  async function handleControl(request: IncomingMessage, response: ServerResponse, body: Buffer): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost')

    // The request log is read-only shared infrastructure, so it is served here rather than by an optional control
    // handler: a spec and a QA run can then run the same `curl` in the terminal to see what the CLI sent.
    if (request.method === 'GET' && url.pathname === `${CONTROL_PREFIX}requests`) {
      const {searchParams} = url
      const matching = requests({
        field: searchParams.get('field') ?? undefined,
        operation: searchParams.get('operation') ?? undefined,
        type: (searchParams.get('type') as GraphqlOperationType | null) ?? undefined,
      })
      const select = searchParams.get('select')

      // A single property keeps terminal output short enough to assert on without line wrapping.
      sendJson(response, 200, select === null ? matching : matching.map((entry) => pick(entry, select)))
      return
    }

    const result = await options.control?.({
      body: body.length > 0 ? JSON.parse(body.toString('utf8')) : undefined,
      method: request.method ?? 'GET',
      path: url.pathname.slice(CONTROL_PREFIX.length),
      searchParams: url.searchParams,
    })

    sendJson(response, result?.status ?? (result ? 200 : 404), result?.body ?? {})
  }

  const server = createServer(async (request, response) => {
    try {
      const body = await readBody(request)
      await ((request.url ?? '').startsWith(CONTROL_PREFIX)
        ? handleControl(request, response, body)
        : handleGraphql(request, response, body))
    } catch (error) {
      sendJson(response, 500, {errors: [{message: error instanceof Error ? error.message : String(error)}]})
    }
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', resolve)
  })

  return {
    requests,
    reset() {
      handlers = []
      log = []
    },
    async stop() {
      server.closeAllConnections()
      await new Promise((resolve) => {
        server.close(resolve)
      })
    },
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    use(...added) {
      handlers = [...added, ...handlers]
    },
  }
}
