---
name: qa-runner
description: "Execute the markdown QA scripts in e2e/qa/ against the workforce CLI in a real terminal with the tui-test CLI while the user watches and a video is recorded, then generate an equivalent @microsoft/tui-test e2e test from exactly what was executed. Use when asked to run, execute or automate a QA script or QA scenario."
---

# qa-runner

Runs a QA script from `e2e/qa/<name>.md` as a live, recorded session, then turns what was actually executed into `e2e/<name>.e2e.ts`. Use the `tui-test` skill for general `tui-test` usage; this skill only defines the workflow.

Never use real credentials or the real Amplience API. Everything runs against the fake environment in `e2e/support/`.

## 1. Prepare

1. Read the QA script fully. If a step is not in the grammar below, stop and ask; do not improvise.
2. Check `which tui-test ffmpeg`. If either is missing, stop and tell the user how to install it (`brew install ffmpeg`; see https://tui-test.dev).
3. Run `pnpm build`.
4. Start the fake environment as a background (non-detached) process: `pnpm --silent e2e:env <fixture flags>`. The fixture flags come from the script's `## Setup` section. Read its output: one `KEY=VALUE` line each for `GRAPHQL_ENDPOINT`, `HOME` and `USERPROFILE`.
5. Open the session at the repository root, passing every printed variable with `--env`, using the size from the script:
   `tui-test --session qa-<name> open --cwd <repo root> --cols <C> --rows <R> --env KEY=VALUE ...`
6. Tell the user to run `tui-test monitor --session qa-<name>` in another terminal, then use `ask_user` to wait for confirmation that they are watching. Do not run scenarios until they confirm.

## 2. Execute each scenario

For every `## Scenario` in the script, in order:

1. Use `ask_user` to confirm the user is ready for that scenario. Include its title.
2. Start the recording: `tui-test --session qa-<name> record start .tui-test/recordings/<name>-<scenario-number>.mp4`.
3. Run each step with the matching CLI command from the table, in order, one at a time. After each step, run `tui-test --session qa-<name> wait idle` so the user can follow along.
4. Append every command you ran, verbatim, to an execution log (kept in your notes or the session files folder, not in the repo).
5. Stop the recording: `record stop`, also when a step failed.
6. Report the scenario result (pass or fail per assertion) and the recording path.

If an assertion fails: stop that scenario, keep the recording, run `tui-test --session qa-<name> text` and report what was on screen. Do not retry silently, do not weaken the assertion, and do not generate a test for a failed scenario. Ask the user how to proceed. If the QA script itself is wrong (for example a typo in expected text), fix the script, tell the user, and re-run that scenario from the start so the log reflects one clean, passing run.

## 3. Step grammar and its mapping

QA scripts use only these steps. The same step maps to both the CLI (execution) and the SDK (generated test).

| QA step | CLI (execution) | SDK (generated test) |
| --- | --- | --- |
| `run: <command>` | `submit "<command>"` then `wait command` | `await terminal.submit('<command>')` then `await terminal.waitCommand()` |
| `type: <text>` | `type "<text>"` | `await terminal.type('<text>')` |
| `press: <key>` | `key press <key>` | `await terminal.keyboard.press('<key>')` |
| `expect text: <text>` | `expect text "<text>"` | `await terminal.getByText('<text>').expect()` |
| `expect no text: <text>` | `expect text "<text>" --not` | `await terminal.getByText('<text>').expect({not: true})` |
| `expect exit code: <n>` | `expect exit-code <n>` | `await terminal.expectExitCode(<n>)` |

Notes:

- `run:` commands use `node bin/run.js ...` so they exercise the built CLI.
- `expect exit-code` waits for the foreground command itself, but still keep the `wait command` from `run:`.
- Text assertions are literal unless the script says `(regex)`; then add `--regex` / pass a `RegExp`.

## 4. Generate the e2e test

Only after every scenario in the script passed, write `e2e/<name>.e2e.ts` from the execution log, not from the markdown, so the test contains exactly what was executed and asserted.

- Use the `e2e/whoami.e2e.ts` structure: `startFakeEnvironment(<fixture overrides>)` in `beforeAll`, `environment.stop()` in `afterAll`, and `withTerminal({cols, cwd: repoRoot, env: environment.env, rows}, ...)` per scenario, with `repoRoot` derived from `import.meta.url`.
- One `it` per scenario, named after the scenario title. Keep step order and assertions identical to the log; add no extra assertions and drop none.
- The fixture flags in `## Setup` map to `startFakeEnvironment` options (`--no-hub` is `{hub: null}`). If a scenario needs fake-API behaviour the helper lacks, extend `e2e/support/fake-environment.ts` and `e2e/support/serve.ts` together so both entry points stay in sync.
- Follow the repo conventions in `.github/copilot-instructions.md` (pnpm, `node:` imports, comments only for why).
- Add a line `Automated by: e2e/<name>.e2e.ts` to the QA script if missing.
- Run `pnpm test:e2e` and `pnpm lint`; both must pass.

## 5. Tear down

Always, including after failures: `tui-test --session qa-<name> close`, then stop the fake environment process (it deletes its temporary home directory). Confirm `tui-test sessions` shows none left.

Final report: scenarios passed or failed, recording paths under `.tui-test/recordings/` (git-ignored, do not commit), the generated test file, and the `pnpm test:e2e` / `pnpm lint` results.
