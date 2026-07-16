/**
 * A tiny in-process GraphQL server used to intercept every request the CLI
 * makes. The CLI sends all traffic to `process.env.GRAPHQL_ENDPOINT`, so
 * pointing that at this server means no scenario ever touches the network.
 *
 * Requests are matched to mocks by GraphQL operation name (and, optionally, a
 * subset of variables). This keeps scenario files readable: authors reference
 * the operation by the name they can see in the CLI source rather than pasting
 * whole queries.
 */
import {createServer, type Server} from 'node:http'
import {type AddressInfo} from 'node:net'

import type {MockResponse} from './scenario-schema.js'

/** A request the CLI made to the mock server, recorded for debugging. */
export type RecordedCall = {
  operation: string
  variables: Record<string, unknown>
}

export type MockServer = {
  /** Requests received, in order. */
  calls: RecordedCall[]
  /** Stop the server and release its port. */
  close: () => Promise<void>
  /** Base URL to hand to the CLI as GRAPHQL_ENDPOINT. */
  url: string
}

const OPERATION_NAME_PATTERN = /\b(?:query|mutation|subscription)\s+(\w+)/

function extractOperationName(query: string): string {
  const match = OPERATION_NAME_PATTERN.exec(query)
  return match?.[1] ?? 'anonymous'
}

/**
 * Whether every key in `expected` is present in `actual` with a deep-equal
 * value. A missing `expected` matches anything.
 */
function variablesMatch(expected: Record<string, unknown> | undefined, actual: Record<string, unknown>): boolean {
  if (expected === undefined) {
    return true
  }

  return Object.entries(expected).every(([key, value]) => JSON.stringify(actual[key]) === JSON.stringify(value))
}

function findMock(
  mocks: MockResponse[],
  operation: string,
  variables: Record<string, unknown>,
): MockResponse | undefined {
  return mocks.find((mock) => mock.operation === operation && variablesMatch(mock.variables, variables))
}

/**
 * Start a mock GraphQL server that answers requests using `mocks`. Requests with
 * no matching mock receive a GraphQL error, so a scenario that forgets to mock
 * an operation fails loudly instead of hanging or hitting the real API.
 */
export async function startMockServer(mocks: MockResponse[]): Promise<MockServer> {
  const calls: RecordedCall[] = []

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      let operation = 'anonymous'
      let variables: Record<string, unknown> = {}

      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          query?: string
          variables?: Record<string, unknown>
        }
        operation = extractOperationName(body.query ?? '')
        variables = body.variables ?? {}
      } catch {
        res.writeHead(400, {'content-type': 'application/json'})
        res.end(JSON.stringify({errors: [{message: 'Mock server received a malformed request'}]}))
        return
      }

      calls.push({operation, variables})

      const mock = findMock(mocks, operation, variables)

      res.writeHead(200, {'content-type': 'application/json'})

      if (mock === undefined) {
        res.end(
          JSON.stringify({
            errors: [
              {message: `No mock defined for GraphQL operation "${operation}". Add it to the scenario's "mocks".`},
            ],
          }),
        )
        return
      }

      if (mock.errors !== undefined) {
        res.end(JSON.stringify({errors: mock.errors.map((message) => ({message}))}))
        return
      }

      res.end(JSON.stringify({data: mock.response ?? null}))
    })
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })

  const {port} = server.address() as AddressInfo

  return {
    calls,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
    url: `http://127.0.0.1:${port}/graphql`,
  }
}
