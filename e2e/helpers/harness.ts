/**
 * The harness ties a scenario together: it creates an isolated, throwaway HOME
 * directory, seeds a credentials file, starts a mock GraphQL server, runs the
 * packed CLI as a child process, and captures the result. Everything it creates
 * lives under a temporary directory that is removed afterwards, so scenarios
 * leave no profiles or files behind on the machine.
 */
import {spawn} from 'node:child_process'
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'

import type {Scenario, ScenarioProfile} from './scenario-schema.js'

import {type MockServer, startMockServer} from './mock-server.js'

/** The captured result of running the CLI for a scenario. */
export type ScenarioResult = {
  /** Requests the CLI made to the mock server. */
  calls: MockServer['calls']
  /** Process exit code (0 on success). */
  exitCode: number
  /** Captured standard error. */
  stderr: string
  /** Captured standard output. */
  stdout: string
}

/** How long to wait for the CLI before assuming it is stuck on a prompt. */
const CLI_TIMEOUT_MS = process.platform === 'win32' ? 120_000 : 20_000

/**
 * Environment variables the spawned CLI (and, on Windows, the shell/shim that
 * launches it) genuinely needs. Everything else in the parent environment —
 * including any CI secrets such as `GITHUB_TOKEN` or `NPM_TOKEN` — is dropped
 * before spawning, so a scenario can never leak host secrets into the CLI. The
 * comparison is case-insensitive because Windows env var names are.
 */
const ENV_ALLOWLIST = new Set([
  'APPDATA',
  'COMSPEC',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LC_ALL',
  'LOCALAPPDATA',
  'PATH',
  'PATHEXT',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'SHELL',
  'SYSTEMDRIVE',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'TMPDIR',
  'WINDIR',
])

/**
 * The credentials-isolating `HOME`/`USERPROFILE` and the runtime overrides are
 * deliberately absent from the allow-list — the caller layers those on top of
 * the result.
 */
function pickHostEnv(): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (ENV_ALLOWLIST.has(key.toUpperCase())) {
      result[key] = value
    }
  }

  return result
}

/**
 * Build the on-disk credentials file shape from a scenario's profiles. The
 * default profile is the one flagged `default: true`, falling back to the first
 * profile listed.
 */
function buildCredentials(profiles: ScenarioProfile[]): string {
  const entries = profiles.map((profile) => [
    profile.name,
    profile.hubId === undefined ? {token: profile.token} : {hubId: profile.hubId, token: profile.token},
  ])

  const defaultProfile = profiles.find((profile) => profile.default) ?? profiles[0]

  return `${JSON.stringify({default: defaultProfile.name, profiles: Object.fromEntries(entries)}, null, 2)}\n`
}

async function seedCredentials(home: string, profiles: ScenarioProfile[] | undefined): Promise<void> {
  if (profiles === undefined || profiles.length === 0) {
    return
  }

  const dir = path.join(home, '.amplience', 'workforce')
  await mkdir(dir, {mode: 0o700, recursive: true})
  await writeFile(path.join(dir, 'credentials.json'), buildCredentials(profiles), {mode: 0o600})
}

function runCli(
  invoker: string[],
  scenario: Scenario,
  env: NodeJS.ProcessEnv,
): Promise<{exitCode: number; stderr: string; stdout: string}> {
  return new Promise((resolve, reject) => {
    const [command, ...baseArgs] = invoker
    const commandArgs = scenario.command.split(' ').filter(Boolean)
    const args = [...baseArgs, ...commandArgs, ...(scenario.args ?? [])]

    // Windows batch shims (e.g. workforce.cmd) can only be launched through a
    // shell; POSIX shims and `node` are spawned directly.
    const useShell = command.endsWith('.cmd') || command.endsWith('.bat')
    const child = spawn(command, args, {env, shell: useShell, stdio: ['pipe', 'pipe', 'pipe']})

    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })

    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(
        new Error(
          `CLI did not exit within ${CLI_TIMEOUT_MS}ms. It is likely waiting for interactive input — ` +
            'make sure the scenario passes every required flag (or --force).',
        ),
      )
    }, CLI_TIMEOUT_MS)

    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })

    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({exitCode: code ?? 0, stderr, stdout})
    })

    // Feed stdin so commands that read it never block, then close the stream.
    if (scenario.stdin !== undefined) {
      child.stdin.write(scenario.stdin)
    }

    child.stdin.end()
  })
}

/**
 * Run a single scenario end-to-end and return what the CLI produced. The
 * temporary HOME and mock server are always torn down, even if the CLI fails.
 *
 * @param scenario the validated scenario to run
 * @param invoker the command used to launch the CLI, e.g. `['node', '/path/bin/run.js']`
 */
export async function runScenario(scenario: Scenario, invoker: string[]): Promise<ScenarioResult> {
  const home = await mkdtemp(path.join(tmpdir(), 'workforce-e2e-'))

  try {
    await seedCredentials(home, scenario.profiles)
    const server = await startMockServer(scenario.mocks ?? [])

    try {
      const env: NodeJS.ProcessEnv = {
        ...pickHostEnv(),
        // Deterministic, colourless table output.
        COLUMNS: '200',
        FORCE_COLOR: '0',
        GRAPHQL_ENDPOINT: server.url,
        // Isolate credentials: os.homedir() reads HOME on POSIX, USERPROFILE on Windows.
        HOME: home,
        NO_COLOR: '1',
        // Run the CLI as the shipped production build so oclif loads the compiled
        // output instead of trying (and failing) to fall back to ts-node/source.
        NODE_ENV: 'production',
        USERPROFILE: home,
      }

      const {exitCode, stderr, stdout} = await runCli(invoker, scenario, env)
      return {calls: server.calls, exitCode, stderr, stdout}
    } finally {
      await server.close()
    }
  } finally {
    await rm(home, {force: true, recursive: true})
  }
}
