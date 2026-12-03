# Writing end-to-end tests

These tests check the **workforce CLI** end to end: they run the real,
packaged command against a fake API, so you can verify a command's behaviour
without a network connection, real credentials, or any risk to real data.

You do **not** need to write code to add a test. Each test is a small
**YAML file** describing what to run and what you expect to see.

## Quick start

1. Copy an existing file in [`scenarios/`](scenarios) that is close to what you
   want to test.
2. Change the values (see the fields below).
3. Run the suite:

   ```sh
   pnpm test:e2e
   ```

That's it — the runner finds every `.yaml` file under `scenarios/` and runs it.

## Anatomy of a scenario

```yaml
name: whoami shows the signed-in user # test title (required)

profiles: # fake credentials to seed (optional)
  - name: dev
    token: fake-token # never use a real token
    hubId: hub-123 # omit to leave the profile hubless
    default: true # the profile the CLI uses

mocks: # canned API responses (optional)
  - operation: GetViewer # GraphQL operation name
    response: # the data to return
      viewer:
        name: Ada Lovelace
        email: ada@example.com
        id: user-123

command: whoami # the command to run (required)
args: # extra flags (optional)
  - --json

files: # fixture files to write before the CLI runs (optional)
  deps/audiences.jsonl: |
    {"id":"...","label":"..."}

expect: # what to check (optional)
  exitCode: 0 # process exit code (default 0)
  stdout:
    contains: # output must include these
      - Ada Lovelace
  stderr:
    contains: some error text # for failure scenarios
```

### `mocks`

The CLI talks to the API using named **operations**. To mock one, use the same
name that appears in the CLI. Common ones:

| Command      | Operation(s)               |
| ------------ | -------------------------- |
| `whoami`     | `GetViewer`, `listOrgHubs` |
| `flows list` | `ListContentFlows`         |

- Use `response:` to return successful data.
- Use `errors:` (a list of messages) to simulate an API error.
- If a command makes the same call twice with different inputs, add `variables:`
  to a mock to match a specific call.

If the CLI calls an operation you did not mock, the test fails with a message
telling you which operation to add.

### `files`

The CLI runs with its working directory set to the same throwaway directory
used for the isolated `HOME`. Use `files` to write fixtures there before the
CLI runs, keyed by a relative path with the file contents as the value. This
is for commands that read from the filesystem rather than the API, such as
`--dependencies-dir` or `--file` (when not piping via `stdin`). Reference the
same relative path in `args`, e.g. `--dependencies-dir ./deps`.

### `expect`

- `exitCode` — `0` means success; a failing command is usually `1`.
- `stdout` / `stderr` — assert with either:
  - `contains:` a single string or a list of strings that must all appear, or
  - `equals:` the exact expected text.

## How isolation works (why it's safe)

- Each scenario runs in a **throwaway home directory** that is deleted
  afterwards, so it never touches your real profiles in `~/.amplience`.
- All API calls go to a **local mock server**, so nothing leaves your machine
  and no real token is ever needed.
- Tokens in scenarios are **fake** — they are only written to the throwaway
  directory.

## Running against the packaged CLI

By default the suite runs the freshly built CLI (fast). To run against the
actual packaged tarball — the same artifact users install — use:

```sh
pnpm test:e2e:packed
```

This packs the CLI, installs it into a throwaway directory, and runs it through
the `workforce` command shim exactly as someone who ran `npm install -g
workforce-cli` would type it in their terminal.

## Tips

- Commands that would normally prompt for input will **fail fast** in tests.
  Pass every required flag (or `--force`) in `args` so the command can run
  without a prompt.
- Keep one scenario per file and give it a clear `name` — the name is what you
  see in the test report.
