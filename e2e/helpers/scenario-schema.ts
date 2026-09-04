/**
 * Type definitions and runtime validation for the YAML scenario files that make
 * up the end-to-end suite. The validation exists so that a mistake in a
 * scenario (a misspelled field, a missing command) fails with a clear,
 * human-readable message pointing at the offending file rather than a cryptic
 * runtime error deep inside the harness.
 */
import path from 'node:path'

/** A mocked GraphQL response, matched against outgoing requests. */
export type MockResponse = {
  /**
   * GraphQL error messages to return instead of data. Use this to exercise the
   * CLI's error handling.
   */
  errors?: string[]
  /**
   * The GraphQL operation name to match (e.g. `ListContentFlows`, `GetViewer`).
   * Taken from the `query X { ... }` / `mutation X { ... }` in the source.
   */
  operation: string
  /** The `data` payload to return when this mock matches. */
  response?: unknown
  /**
   * Optional subset of request variables that must match. Use this when the same
   * operation is called more than once in a scenario and each call needs a
   * different response.
   */
  variables?: Record<string, unknown>
}

/** A profile to seed into the isolated credentials file before the CLI runs. */
export type ScenarioProfile = {
  /** Marks this profile as the default. Defaults to the first profile listed. */
  default?: boolean
  /** The hub assigned to the profile. Omit to leave the profile without a hub. */
  hubId?: string
  /** The profile name (kebab-case, e.g. `dev`). */
  name: string
  /** The (fake) personal access token stored for the profile. */
  token: string
}

/** Assertions applied to a captured stream (stdout or stderr). */
export type StreamExpectation = {
  /** The stream must contain each of these substrings. */
  contains?: string | string[]
  /** The stream must equal this string exactly (after trimming trailing space). */
  equals?: string
}

/** The expected outcome of running the CLI. */
export type ScenarioExpect = {
  /** Expected process exit code. Defaults to 0. */
  exitCode?: number
  /** Assertions on standard error. */
  stderr?: StreamExpectation
  /** Assertions on standard output. */
  stdout?: StreamExpectation
}

/** A single end-to-end scenario parsed from a YAML file. */
export type Scenario = {
  /** Extra CLI arguments/flags, e.g. `['--first', '5', '--json']`. */
  args?: string[]
  /** The CLI command to run, e.g. `flows list` or `whoami`. */
  command: string
  /** What to assert about the run. */
  expect: ScenarioExpect
  /**
   * Files to write into the CLI's working directory before it runs, keyed by
   * a relative path (e.g. `deps/audiences.jsonl`) with the file contents as
   * the value. Use this alongside relative `args` (e.g. `--dependencies-dir
   * ./deps`) for commands that read from the filesystem rather than the API.
   */
  files?: Record<string, string>
  /** Mocked GraphQL responses. */
  mocks?: MockResponse[]
  /** Human-readable scenario name, shown as the test title. */
  name: string
  /** Profiles to seed into the isolated credentials file. */
  profiles?: ScenarioProfile[]
  /** Text piped to the command's standard input. */
  stdin?: string
}

function fail(file: string, message: string): never {
  throw new Error(`Invalid scenario in ${file}: ${message}`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Characters that a shell (notably Windows `cmd.exe`, which the packed CLI is
 * launched through) would interpret rather than pass through literally. The
 * packed CLI is spawned with `shell: true` on Windows, and Node does not escape
 * arguments in that mode, so a value containing any of these would behave
 * differently across operating systems — and could inject shell commands if a
 * scenario ever came from an untrusted source. Rejecting them at validation
 * time keeps scenarios portable and closes the injection vector.
 */
const SHELL_METACHARACTERS = /[&|;<>^$`"'\\%()!\n\r]/

function assertNoShellMetacharacters(file: string, field: string, value: string): void {
  const match = SHELL_METACHARACTERS.exec(value)
  if (match !== null) {
    fail(
      file,
      `"${field}" must not contain the shell metacharacter ${JSON.stringify(match[0])} (found in ${JSON.stringify(
        value,
      )}). Commands are run through a shell on Windows, so these characters are not portable.`,
    )
  }
}

function validateStream(file: string, field: string, raw: unknown): StreamExpectation | undefined {
  if (raw === undefined) {
    return undefined
  }

  if (!isRecord(raw)) {
    fail(file, `"${field}" must be a mapping with "contains" and/or "equals"`)
  }

  const {contains, equals} = raw

  if (contains !== undefined && typeof contains !== 'string' && !Array.isArray(contains)) {
    fail(file, `"${field}.contains" must be a string or a list of strings`)
  }

  if (equals !== undefined && typeof equals !== 'string') {
    fail(file, `"${field}.equals" must be a string`)
  }

  return {contains, equals} as StreamExpectation
}

/**
 * Validate a parsed YAML document and narrow it to a {@link Scenario}. Throws a
 * descriptive error (naming the file) if anything is missing or the wrong type.
 */
export function validateScenario(raw: unknown, file: string): Scenario {
  if (!isRecord(raw)) {
    fail(file, 'the file must contain a single scenario mapping')
  }

  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    fail(file, '"name" is required and must be a non-empty string')
  }

  if (typeof raw.command !== 'string' || raw.command.trim() === '') {
    fail(file, '"command" is required and must be a non-empty string (e.g. "flows list")')
  }

  assertNoShellMetacharacters(file, 'command', raw.command)

  if (raw.args !== undefined && (!Array.isArray(raw.args) || raw.args.some((a) => typeof a !== 'string'))) {
    fail(file, '"args" must be a list of strings')
  }

  if (Array.isArray(raw.args)) {
    for (const [index, arg] of raw.args.entries()) {
      assertNoShellMetacharacters(file, `args[${index}]`, arg as string)
    }
  }

  if (raw.stdin !== undefined && typeof raw.stdin !== 'string') {
    fail(file, '"stdin" must be a string')
  }

  const profiles = validateProfiles(file, raw.profiles)
  const mocks = validateMocks(file, raw.mocks)
  const expect = validateExpect(file, raw.expect)
  const files = validateFiles(file, raw.files)

  return {
    args: raw.args as string[] | undefined,
    command: raw.command,
    expect,
    files,
    mocks,
    name: raw.name,
    profiles,
    stdin: raw.stdin as string | undefined,
  }
}

function validateFiles(file: string, raw: unknown): Record<string, string> | undefined {
  if (raw === undefined) {
    return undefined
  }

  if (!isRecord(raw)) {
    fail(file, '"files" must be a mapping of relative path to file contents')
  }

  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') {
      fail(file, `"files[${JSON.stringify(key)}]" must be a string`)
    }

    // Writing is confined to the isolated working directory (see harness.ts);
    // reject any path that could escape it.
    const segments = key.split('/')
    if (path.isAbsolute(key) || segments.includes('..') || key.includes('\\')) {
      fail(file, `"files[${JSON.stringify(key)}]" must be a relative path without ".." segments`)
    }
  }

  return raw as Record<string, string>
}

function validateProfiles(file: string, raw: unknown): ScenarioProfile[] | undefined {
  if (raw === undefined) {
    return undefined
  }

  if (!Array.isArray(raw)) {
    fail(file, '"profiles" must be a list')
  }

  return raw.map((entry, index) => {
    if (!isRecord(entry)) {
      fail(file, `"profiles[${index}]" must be a mapping`)
    }

    if (typeof entry.name !== 'string') {
      fail(file, `"profiles[${index}].name" is required and must be a string`)
    }

    if (typeof entry.token !== 'string') {
      fail(file, `"profiles[${index}].token" is required and must be a string`)
    }

    if (entry.hubId !== undefined && typeof entry.hubId !== 'string') {
      fail(file, `"profiles[${index}].hubId" must be a string`)
    }

    if (entry.default !== undefined && typeof entry.default !== 'boolean') {
      fail(file, `"profiles[${index}].default" must be true or false`)
    }

    return {
      default: entry.default as boolean | undefined,
      hubId: entry.hubId as string | undefined,
      name: entry.name,
      token: entry.token,
    }
  })
}

function validateMocks(file: string, raw: unknown): MockResponse[] | undefined {
  if (raw === undefined) {
    return undefined
  }

  if (!Array.isArray(raw)) {
    fail(file, '"mocks" must be a list')
  }

  return raw.map((entry, index) => {
    if (!isRecord(entry)) {
      fail(file, `"mocks[${index}]" must be a mapping`)
    }

    if (typeof entry.operation !== 'string') {
      fail(file, `"mocks[${index}].operation" is required and must be a string`)
    }

    if (entry.variables !== undefined && !isRecord(entry.variables)) {
      fail(file, `"mocks[${index}].variables" must be a mapping`)
    }

    if (
      entry.errors !== undefined &&
      (!Array.isArray(entry.errors) || entry.errors.some((e) => typeof e !== 'string'))
    ) {
      fail(file, `"mocks[${index}].errors" must be a list of strings`)
    }

    return {
      errors: entry.errors as string[] | undefined,
      operation: entry.operation,
      response: entry.response,
      variables: entry.variables as Record<string, unknown> | undefined,
    }
  })
}

function validateExpect(file: string, raw: unknown): ScenarioExpect {
  if (raw === undefined) {
    return {}
  }

  if (!isRecord(raw)) {
    fail(file, '"expect" must be a mapping')
  }

  if (raw.exitCode !== undefined && typeof raw.exitCode !== 'number') {
    fail(file, '"expect.exitCode" must be a number')
  }

  return {
    exitCode: raw.exitCode as number | undefined,
    stderr: validateStream(file, 'expect.stderr', raw.stderr),
    stdout: validateStream(file, 'expect.stdout', raw.stdout),
  }
}
