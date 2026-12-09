import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {type AddressInfo} from 'node:net'
import {tmpdir} from 'node:os'
import path from 'node:path'

export type FakeViewer = {email: string; id: string; name: string}
export type FakeHub = {id: string; name: string}

export type FakeEnvironmentOptions = {
  /** Hub assigned to the default profile and returned by the API. `null` leaves the profile without a hub. */
  hub?: FakeHub | null
  organization?: {id: string; name: string}
  /** Port for the fake API. Defaults to any free port. */
  port?: number
  viewer?: FakeViewer
}

export type FakeEnvironment = {
  /** Environment variables that point the CLI at the fake API and the throwaway home directory. */
  env: Record<string, string>
  home: string
  stop: () => Promise<void>
}

const DEFAULT_VIEWER: FakeViewer = {email: 'jane@example.com', id: 'user-1', name: 'Jane Doe'}
const DEFAULT_HUB: FakeHub = {id: 'hub-1', name: 'Demo Hub'}
const DEFAULT_ORGANIZATION = {id: 'org-1', name: 'Acme Org'}

export async function startFakeEnvironment(options: FakeEnvironmentOptions = {}): Promise<FakeEnvironment> {
  const {hub = DEFAULT_HUB, organization = DEFAULT_ORGANIZATION, port = 0, viewer = DEFAULT_VIEWER} = options

  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      const {query} = JSON.parse(body) as {query: string}
      const data = query.includes('GetViewer')
        ? {viewer}
        : {viewer: {organizations: {edges: [{node: {cmsHubs: hub ? [hub] : [], ...organization}}]}}}

      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({data}))
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/graphql`

  // The CLI reads credentials from the home directory, so point it at a throwaway one.
  const home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-e2e-'))
  const credentialsDir = path.join(home, '.amplience', 'workforce')
  await mkdir(credentialsDir, {recursive: true})
  await writeFile(
    path.join(credentialsDir, 'credentials.json'),
    JSON.stringify({default: 'e2e', profiles: {e2e: {...(hub && {hubId: hub.id}), token: 'fake-token'}}}),
  )

  return {
    env: {GRAPHQL_ENDPOINT: endpoint, HOME: home, USERPROFILE: home},
    home,
    async stop() {
      await new Promise((resolve) => {
        server.close(resolve)
      })
      await rm(home, {force: true, recursive: true})
    },
  }
}
