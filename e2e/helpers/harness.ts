/**
 * The harness ties a scenario together: it creates an isolated, throwaway HOME
 * directory, seeds a credentials file, starts a mock GraphQL server, runs the
 * packed CLI as a child process, and captures the result. Everything it creates
 * lives under a temporary directory that is removed afterwards, so scenarios
 * leave no profiles or files behind on the machine.
 */
import {spawn} from 'cross-spawn'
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
  'COMSPEC',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LC_ALL',
  'PATH',
  'PATHEXT',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'SHELL',
  'SYSTEMDRIVE',
  'SYSTEMROOT',
  'WINDIR',
])

type SandboxDirectories = {
  appData: string
  cache: string
  config: string
  data: string
  localAppData: string
  temp: string
}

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

async function createSandboxDirectories(home: string): Promise<SandboxDirectories> {
  const directories = {
    appData: path.join(home, '.appdata'),
    cache: path.join(home, '.cache'),
    config: path.join(home, '.config'),
    data: path.join(home, '.local', 'share'),
    localAppData: path.join(home, '.local-appdata'),
    temp: path.join(home, '.tmp'),
  }

  await Promise.all(Object.values(directories).map((directory) => mkdir(directory, {mode: 0o700, recursive: true})))

  return directories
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

/**
 * Write a scenario's fixture files into `cwd` (validated as relative,
 * traversal-free paths by `validateFiles`) so commands that read from the
 * filesystem — e.g. `--dependencies-dir` — have something to read.
 */
async function seedFiles(cwd: string, files: Record<string, string> | undefined): Promise<void> {
  if (files === undefined) {
    return
  }

  for (const [relativePath, contents] of Object.entries(files)) {
    const target = path.join(cwd, relativePath)
    // eslint-disable-next-line no-await-in-loop
    await mkdir(path.dirname(target), {recursive: true})
    // eslint-disable-next-line no-await-in-loop
    await writeFile(target, contents)
  }
}

function runCli(
  invoker: string[],
  scenario: Scenario,
  env: NodeJS.ProcessEnv,
  cwd: string,
): Promise<{exitCode: number; stderr: string; stdout: string}> {
  return new Promise((resolve, reject) => {
    const [command, ...baseArgs] = invoker
    const commandArgs = scenario.command.split(' ').filter(Boolean)
    const args = [...baseArgs, ...commandArgs, ...(scenario.args ?? [])]

    // cross-spawn resolves Windows .cmd/.bat shims itself, so we never need shell: true.
    const child = spawn(command, args, {cwd, env, stdio: ['pipe', 'pipe', 'pipe']})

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
    const directories = await createSandboxDirectories(home)
    await seedCredentials(home, scenario.profiles)
    await seedFiles(home, scenario.files)
    const server = await startMockServer(scenario.mocks ?? [])

    try {
      const env: NodeJS.ProcessEnv = {
        ...pickHostEnv(),
        APPDATA: directories.appData,
        // Deterministic, colourless table output.
        COLUMNS: '200',
        FORCE_COLOR: '0',
        GRAPHQL_ENDPOINT: server.url,
        // Isolate credentials: os.homedir() reads HOME on POSIX, USERPROFILE on Windows.
        HOME: home,
        LOCALAPPDATA: directories.localAppData,
        NO_COLOR: '1',
        // Run the CLI as the shipped production build so oclif loads the compiled
        // output instead of trying (and failing) to fall back to ts-node/source.
        NODE_ENV: 'production',
        TEMP: directories.temp,
        TMP: directories.temp,
        TMPDIR: directories.temp,
        USERPROFILE: home,
        XDG_CACHE_HOME: directories.cache,
        XDG_CONFIG_HOME: directories.config,
        XDG_DATA_HOME: directories.data,
      }

      // Relative paths in a scenario's args/files (e.g. --log-file, --dependencies-dir)
      // resolve against this same throwaway directory, so nothing lands in the repo.
      const {exitCode, stderr, stdout} = await runCli(invoker, scenario, env, home)
      return {calls: server.calls, exitCode, stderr, stdout}
    } finally {
      await server.close()
    }
  } finally {
    await rm(home, {force: true, recursive: true})
  }
}
