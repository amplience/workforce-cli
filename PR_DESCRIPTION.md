## What does this change?

Adds an end-to-end test setup that runs the built CLI in a real pseudo-terminal against a mock Amplience API, so we can check user-facing behaviour (prompts, output, exit codes, `--json`, non-TTY) without a hub or real credentials. There are no changes under `src/`.

- **Terminal tests:** specs live in `e2e/specs/<name>/<name>.e2e.ts` and use [`@microsoft/tui-test`](https://github.com/microsoft/tui-test) to run `node bin/run.js` (the compiled `dist/`) and assert on what is visible on screen. Two specs so far:
  - `whoami`: 1 test.
  - `set-flow-status`: 40 tests covering `flows enable`/`disable` (prompt, `--force`, `--json`, missing `--id`, wrong hub, API failure, bad token, `--profile`), plus regression checks on `flows duplicate`, `get`, `export`, `delete` and `update`.
- **Mock API:** `e2e/support/` starts a local GraphQL server built on [MSW](https://mswjs.io). It has no built-in data: unmocked requests return `No mock registered for <type> <name>`, so a missing mock fails loudly. It logs every request (type, operation, root field, variables, bearer token), so specs can assert on what the CLI sent, for example that declining a prompt sends no mutation.
- **Isolated environment:** each run gets a throwaway `HOME` with its own `credentials.json` and `GRAPHQL_ENDPOINT` pointing at the mock, so the tests never touch real profiles or the real API.
- **Mocks live with their spec:** each spec folder has a `<name>.mocks.ts` and a `mocks/*.json` folder of GraphQL responses named for what they model (for example `get-flow-a-disabled.json`). Only mocks shared by several specs (`auth.ts`, `unauthorized.json`) and the `mockQuery`/`mockMutation`/`mockOperationContaining` helpers sit in `e2e/mocks/`.
- **Videos:** `pnpm test:e2e` records each test's terminal to `e2e/recordings/<spec>/<test>.mp4` (git-ignored). This needs `ffmpeg` installed locally.
- **Scripts and config:**
  - `pnpm test:e2e` runs `pnpm build && oclif manifest && vitest run --config vitest.e2e.config.js`. It always rebuilds `dist/` and regenerates `oclif.manifest.json`, so a stale manifest cannot hide a new command.
  - `vitest.e2e.config.js` is a separate config, so `pnpm test` is unaffected. `vitest.config.js` now excludes `.agents/**` and `eslint.config.mjs` ignores it.
  - New dev dependencies are `@microsoft/tui-test`, `msw` and `graphql`. `koffi` is disabled in `pnpm-workspace.yaml`'s `allowBuilds`.
- **Agent skill (vendored):** `.agents/skills/tui-test` is the upstream `microsoft/tui-test` skill (pinned in `skills-lock.json`) to help agents write these specs. It accounts for most of the changed files in this PR and is third-party code, so it can be skipped when reviewing.
- **Docs:** `docs/development.md` has a new "End-to-end tests" section covering the layout, how mocking works and how to run the tests.

## How was it tested?

On this branch:

- `pnpm lint`: passes.
- `pnpm test`: 222 files, 2027 tests pass (unchanged by this PR).
- `pnpm test:e2e`: 3 files, 50 tests pass. That is the 41 terminal tests plus 9 tests of the mock server itself in `e2e/support/mock-server.e2e.ts`. It writes one MP4 per terminal test to `e2e/recordings/`.
- `pnpm build` runs as the first step of `pnpm test:e2e` and succeeds.

The e2e tests are not run in CI yet (`build.yml` is unchanged), and they need `ffmpeg` installed to record videos. No manual checks against a real hub were needed, because the specs never talk to one.

## Checklist

- [ ] PR title follows [Conventional Commits](https://www.conventionalcommits.org/) (e.g. `feat(flows): add run listing`)
- [x] `pnpm lint`, `pnpm test` and `pnpm build` pass
- [x] Tests added or updated (co-located `*.spec.ts`)
- [ ] User guides or paradigms updated for user-visible changes; command docs regenerated with `pnpm build && pnpm docs:build`
- [x] No tokens, secrets or real hub data in code, tests, fixtures or screenshots
