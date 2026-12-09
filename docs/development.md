# Development

```sh
# Install
pnpm install

# Run in development mode (uses ts-node, no build required)
./bin/dev.js <COMMAND>

# Lint
pnpm lint

# Run tests
pnpm test

# Build
pnpm build

# Run end-to-end tests (builds first)
pnpm test:e2e
```

## End-to-end tests

End-to-end tests live in `e2e/*.e2e.ts` and are separate from `pnpm test`. They use [`@microsoft/tui-test`](https://github.com/microsoft/tui-test) to run the built CLI (`bin/run.js`) in a real pseudo-terminal and assert on what is visible on screen. Each test points `HOME` at a temporary directory containing a throwaway credentials file and sets `GRAPHQL_ENDPOINT` to a local mock API (see `e2e/support/fake-environment.ts`), so they never touch your real profiles or the Amplience API. `pnpm test:e2e` fails fast if `dist/` is missing or a stale, git-ignored `oclif.manifest.json` does not list a built command; delete or move the manifest aside if it does.

### Layout

| Folder | Layer | Used by |
| --- | --- | --- |
| `e2e/*.e2e.ts` | The specs themselves. | `pnpm test:e2e` |
| `e2e/mocks/` | Domain mock factories (`flows.ts`, `whoami.ts`, `auth.ts`) on a shared MSW `api` link. | Specs and the agent runner |
| `e2e/support/` | Shared infrastructure: the mock GraphQL server (including the read-only `GET /__control/requests` request log), profile store and `startFakeEnvironment()`, plus the Vitest `globalSetup` build check. No domain knowledge. | Specs and the agent runner |
| `e2e/agent-runner/` | Agent only: `serve.ts` (`pnpm e2e:agent:env`), the mutating `/__control/*` HTTP endpoints (`use`, `profiles`, `reset`), and `check-build.ts` (`pnpm e2e:agent:check`). Specs never import from here. | The `qa-runner` skill |
| `e2e/test-scripts/` | Test scripts in markdown, and the `.resolved.md` files translated from them. Git-ignored: local to each machine. | The `qa-runner` skill |

Each source file starts with a comment saying which layer it belongs to and what it does.

### Mocking GraphQL

The mock API has no built-in data: it answers only what a spec registers, and replies to anything else with the GraphQL error `No mock registered for <type> <name>`. Mocks are [MSW](https://mswjs.io) GraphQL handlers, so any query or mutation can be mocked, with any data, errors or HTTP status.

```ts
import {HttpResponse} from 'msw'

import {api} from './mocks/api.js'
import {getFlow, setFlowStatus} from './mocks/flows.js'

environment.use(getFlow({id: 'flowA', status: 'DISABLED'}), setFlowStatus(true))
// ...run the CLI and assert...

// The latest registered mock wins, so mock the same request again to change the response.
environment.use(getFlow({id: 'flowA', status: 'ENABLED'}))

// Anything else is a plain MSW handler; anonymous mutations need api.operation().
environment.use(api.query('GetViewer', () => HttpResponse.json({errors: [{message: 'Unauthorized'}]})))

environment.requests({type: 'mutation'}) // what the CLI actually sent
await environment.addProfile('hub-b', {hubId: 'hub-2', token: 'token-b'})
await environment.reset() // clears mocks and the request log, restores the baseline profile (`e2e` on `hub-1`)
```

Put reusable handler factories in `e2e/mocks/<area>.ts` (see `flows.ts`, `whoami.ts`, `auth.ts`); a new area of the CLI adds a file and never changes `e2e/support/`. Take operation names and response shapes from the service code under `src/commands/`. Call `environment.reset()` in `beforeEach` so specs stay independent.

### QA scripts

Manual QA scripts are markdown files in `e2e/test-scripts/` (git-ignored, so they stay local; the generated e2e specs are what is committed), either as step lists (`e2e/test-scripts/whoami.md`) or as prose tables (`e2e/test-scripts/set-flow-status.md`). An agent with the `qa-runner` skill (`.agents/skills/qa-runner/SKILL.md`) first translates a table script into a reviewable `<name>.resolved.md` of concrete steps, mocks and profiles. After you approve it, the agent executes it with the `tui-test` CLI while you watch (`tui-test monitor --session qa-<name>`), records the run to `.tui-test/recordings/` (one MP4 per script, needs `ffmpeg`; git-ignored), and then generates the matching e2e test from exactly the steps it ran.

`pnpm e2e:agent:env` starts the same mock API for manual `tui-test` sessions and prints the `--env` values to use. Mocks and profiles are added to it over the HTTP endpoints in `e2e/agent-runner/control.ts`, for example `POST $FAKE_API_URL/__control/use` with `{"module": "whoami.ts", "export": "whoamiMocks"}`; the skill documents them all.

## Packaging

To try a production build the way it will be installed by end users, pack it into a tarball and install that globally instead of publishing:

```sh
pnpm install
pnpm build
pnpm pack
npm install -g ./amplience-workforce-cli-*.tgz
```

## Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Commit messages are linted with [commitlint](https://commitlint.js.org/). The commit type decides the next version when releasing, and pull requests are squash-merged so the pull request title must follow the convention too. See [releasing.md](development/releasing.md).

## Releasing

Releases are published to npm with semantic-release through a manually started, approval-gated workflow. See [releasing.md](development/releasing.md) for how to cut a release, preview the next version and roll back.

## Import/export architecture

See [import-export-architecture.md](development/import-export-architecture.md) for a deep dive into the base command classes, importer contracts, and dependency orchestration behind the `--with-dependencies` import/export commands.

## Trigger webhooks architecture

See [trigger-webhooks-architecture.md](development/trigger-webhooks-architecture.md) for how `flows trigger webhooks` sends payloads, tracks the runs they start, persists state so it can be resumed, and keeps within rate limits. The user-facing behaviour is documented in [trigger-flows-in-bulk.md](user-guides/trigger-flows-in-bulk.md).

## Writing user guides

[User guides and recipes](user-guides/README.md) explain tasks, not implementation details. When changing user-visible behavior, update affected guides alongside the code. Keep shared explanations in [paradigms](paradigms/) and link to them; command references in [commands](commands/) are generated with `pnpm build && pnpm docs:build`, not hand-edited. `docs:build` reads the compiled `dist/` output, so always build first; otherwise the references describe whatever was last built, which may be another branch.

Keep each guide small and self-contained:

- State the goal, prerequisites, shell, and expected result.
- Explain placeholders and required files before the commands that use them.
- Use numbered steps, copyable commands, consistent filenames, and fictitious data.
- Use the default profile in guide examples. For transfers, switch it with `workforce profiles use` and verify the hub with `workforce whoami` before exporting or importing. Show supported dry runs before writes and explain warnings, overwrite behavior, and recovery limits.
- Include a way to verify the result and links to the relevant concepts and command reference.
- Make videos optional: no required step should exist only in a recording.

Keep local tarball installation instructions available. Check examples against command definitions and existing tests, and check that rendered Markdown and links work in your pull request. Do not execute live writes solely to check documentation without explicit authorization.
