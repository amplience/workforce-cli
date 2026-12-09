---
name: qa-runner
description: "Execute the markdown QA scripts in e2e/test-scripts/ (strict step lists or prose tables) against the workforce CLI in a real terminal with the tui-test CLI while the user watches and a video is recorded, then generate an equivalent @microsoft/tui-test e2e test from exactly what was executed. Use when asked to run, execute, translate or automate a QA script or QA test case."
---

# qa-runner

Runs a QA script from `e2e/test-scripts/<name>.md` as one live, recorded session, then turns what was actually executed into `e2e/<name>.e2e.ts`. Use the `tui-test` skill for general `tui-test` usage; this skill defines the workflow.

Never use real credentials or the real Amplience API. The CLI talks to a mock GraphQL server and a throwaway home directory from `e2e/support/`; `e2e/agent-runner/` holds the parts only this skill uses.

## 1. Inputs

Two script formats are accepted:

- **Strict**: `## Scenario N:` sections whose numbered steps already use the step grammar in section 5 (see `e2e/test-scripts/whoami.md`). No translation needed; each scenario is a case.
- **Table**: prose `| # | Steps | Expected |` tables, "repeat with ..." sections and bullet lists (see `e2e/test-scripts/set-flow-status.md`). These must be translated (section 3) into a **resolved file** in the strict grammar before anything runs.

Execution only ever follows strict-grammar steps, from the script itself or from the approved resolved file.

`e2e/test-scripts/` is git-ignored: scripts live on the author's machine, so the example files above exist only where someone has written them. The generated `e2e/<name>.e2e.ts` is the committed artefact; its header comment names the local script it came from.

## 2. The mock environment

`pnpm --silent e2e:agent:env` (`e2e/agent-runner/serve.ts`) starts it for CLI runs; `startFakeEnvironment()` (`e2e/support/fake-environment.ts`) starts the same thing for tests.

- It serves GraphQL at `$GRAPHQL_ENDPOINT`, owns a throwaway `HOME` with `~/.amplience/workforce/credentials.json`, and prints `GRAPHQL_ENDPOINT`, `FAKE_API_URL`, `HOME` and `USERPROFILE`.
- It has **no built-in data**. Nothing answers until a mock is registered; an unmocked request returns the GraphQL error `No mock registered for <type> <name>`, which makes a missing mock obvious. The CLI wraps long errors mid-sentence at about 80 columns, so assert on the short prefix `No mock registered`.
- **Mocks** are [MSW](https://mswjs.io) handlers produced by factory functions in `e2e/mocks/*.ts` (`whoami.ts`, `flows.ts`, `auth.ts`, on the shared `api` link in `api.ts`). The latest registered mock wins, so the same request can be mocked again with a different response. `{once: true}` mocks fall back to the earlier one.
- Anonymous operations (`mutation ($input: ...) { setContentFlowStatus(input: $input) }`) cannot be matched by name; mock them with `api.operation(...)` on the query text, as `setFlowStatus` does.
- **Profiles**: the baseline is profile `e2e` (token `fake-token`, hub `hub-1`, default). Add others with the `profile:` step.
- If a case needs a mock that does not exist, add a factory to the matching `e2e/mocks/<area>.ts` (create the file for a new CLI area). Read the service code under `src/commands/**` for the exact operation name and response shape (`FLOW_FIELDS`, `graphqlRequest`'s `action`). Never add domain logic to `e2e/support/`.
- Control endpoints on `$FAKE_API_URL` (used by the runner, not by the CLI under test). `GET /__control/requests` is served by the shared mock server (`e2e/support/mock-server.ts`), so specs can run the same `curl`; the rest are agent-only (`e2e/agent-runner/control.ts`):
  - `POST /__control/use` body `{"module": "flows.ts", "export": "getFlow", "args": [...]}` registers the handler(s) the factory returns (`module` is relative to `e2e/mocks/`).
  - `GET /__control/requests?type=&operation=&field=&select=` returns the request log; `select=field` returns just that property per request (dotted paths such as `variables.input.status` work).
  - `POST /__control/profiles` body `{"name","token","hubId","default"}`, `DELETE /__control/profiles/<name>`.
  - `POST /__control/reset` clears mocks and the log and restores the baseline profile.

## 3. Translate a table script

Do this first, before any execution, for table scripts.

1. Read the script and the code it targets (`src/commands/<topic>/<command>`, their `*.spec.ts`, shared services). Note the script's branch name (usually in the title) and compare it with `git branch --show-current`.
2. Expand the script into **cases**, one per table row:
   - "Repeat X-Y with Z" sections become cloned cases with the stated substitutions (e.g. `enable`/`ENABLED` to `disable`/`DISABLED`) plus the extra bullets as their own cases.
   - Bullet lists that apply to several commands become one case per command.
   - Keep the script's numbering for case ids (`1.1`, `2.7`, `4.get`...).
3. Turn each case into strict-grammar steps: the `profile:` and `mock:` setup, then the commands and assertions. Rules:
   - Derive asserted text and exit codes from the command source and its unit spec, not from the script's loose wording. Use the shortest literal that is stable (`Enabled flow "flowA"`, not a whole table row).
   - Use only ids and profile names you define in the case. Make the id a plain string such as `flowA`.
   - "No mutation call" and "unchanged" become a request-log assertion: `run: curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"` then `expect text: []` (or `["setContentFlowStatus"]` when it must have been called).
   - "Fetched again" means mocking the same request again with the new response, in the right place in the step list.
   - Anything you cannot derive from the code goes in **Open questions**; do not guess.
4. Write `e2e/test-scripts/<name>.resolved.md` next to the source (format below). `e2e/test-scripts/` is git-ignored, so it stays local; the generated e2e spec is what gets committed.
5. Compare each case's expectation with the checked-out code. Where the code cannot satisfy the script (e.g. the script describes behaviour from another branch), mark the case `expected-fail` with the reason. Do not drop or soften it.
6. **Review gate**: tell the user where the file is and use `ask_user` to get approval or changes. Run nothing until approved. Re-read the file after approval; it is the only source for execution.

Resolved file format:

```markdown
# Resolved: <script title>

Source: e2e/test-scripts/<name>.md
Branch: <git branch>
Terminal: <cols>x<rows>

## Open questions
- <or "none">

## Case 1.1: <short title> (source row 1.1)

Status: expected-pass | expected-fail: <reason>

1. profile: `hub-b` token=`token-b` hub=`hub-2`
2. mock: `flows.ts#getFlow({"id":"flowA","status":"DISABLED"})`
3. start: `node bin/run.js flows enable --id flowA`
4. expect text: `Are you sure you want to enable flow "flowA"?`
5. type: `y`
6. press: `Enter`
7. finish
8. expect text: `Enabled flow "flowA"`
9. expect exit code: `0`
```

## 4. Prepare

1. Check `which tui-test ffmpeg`. If either is missing, stop and tell the user how to install it (`brew install ffmpeg`; see https://tui-test.dev).
2. Run `pnpm build`, then `pnpm --silent e2e:agent:check`. If the check reports a stale `oclif.manifest.json`, ask the user before moving it aside (it is git-ignored and regenerated on pack).
3. Start the mock environment as a background (non-detached) process: `pnpm --silent e2e:agent:env`. Read its `KEY=VALUE` output.
4. Open one session at the repository root, passing every printed variable with `--env`, using the script's terminal size:
   `tui-test --session qa-<name> open --cwd <repo root> --cols <C> --rows <R> --env KEY=VALUE ...`
5. Tell the user to run `tui-test monitor --session qa-<name>` in another terminal, then use `ask_user` once to confirm they are watching and ready for the whole script. Do not run anything until they confirm.

## 5. Execute

Start one recording for the whole script: `tui-test --session qa-<name> record start .tui-test/recordings/<name>.mp4`.

Run the cases in order. Between cases: `POST $FAKE_API_URL/__control/reset`, then `clear` in the terminal (assertions search the visible screen, so the previous case's output must be gone). These two are housekeeping and are not logged as steps.

Run each step with the matching command from the table. Use `--session qa-<name>` on every command. After each step run `tui-test --session qa-<name> wait idle` so the user can follow along. Setup steps (`profile:`, `mock:`) run from your own shell with `curl` and are not recorded in the video; log them.

| Step | CLI (execution) | SDK (generated test) |
| --- | --- | --- |
| `profile: <name> token=<t> [hub=<id>] [default]` | `curl -s -X POST $FAKE_API_URL/__control/profiles -d '{"name":..,"token":..,"hubId":..,"default":..}'` | `await environment.addProfile('<name>', {hubId, token}, {default})` |
| `mock: <module>#<export>(<json args>)` | `curl -s -X POST $FAKE_API_URL/__control/use -d '{"module":"<module>","export":"<export>","args":[<args>]}'` | `environment.use(<export>(<args>))`, spreading (`...`) when the factory returns an array |
| `run: <command>` | `submit "<command>"` then `wait command` | `await terminal.submit('<command>')` then `await terminal.waitCommand()` |
| `start: <command>` | `submit "<command>"` | `await terminal.submit('<command>')` |
| `finish` | `wait command` | `await terminal.waitCommand()` |
| `type: <text>` | `type "<text>"` | `await terminal.type('<text>')` |
| `press: <key>` | `key press <key>` | `await terminal.keyboard.press('<key>')` |
| `expect text: <text>` | `expect text "<text>"` | `await terminal.getByText('<text>').expect()` |
| `expect no text: <text>` | `expect text "<text>" --not` | `await terminal.getByText('<text>').expect({not: true})` |
| `expect text (regex): <pattern>` | `expect text --regex "<pattern>"` | `await terminal.getByText('<pattern>', {regex: true}).expect()` (escape backslashes in the string literal) |
| `expect no text (regex): <pattern>` | `expect text --regex "<pattern>" --not` | `await terminal.getByText('<pattern>', {regex: true}).expect({not: true})` |
| `expect exit code: <n>` | `expect exit-code <n>` | `await terminal.expectExitCode(<n>)` |

Notes:

- `run:` commands use `node bin/run.js ...` (the built CLI), not `./bin/dev.js`.
- A successful `tui-test` assertion prints nothing; rely on the exit code. A failed one exits 1.
- Use `start:` for anything that prompts or otherwise does not finish by itself, then `type:`/`press:`, then `finish`.
- Non-TTY cases: append `2>&1 | cat` so stderr is a pipe (interactivity is `process.stderr.isTTY`; prompts draw to stderr) while the error stays visible.
- Stdout-only cases (`--json`): append `2>/dev/null` and assert on the JSON text; `expect no text` for anything that should not be there.
- Wait for a prompt with `expect text` on the prompt message before typing the answer.
- Append every executed step, verbatim and with its result, to an execution log kept outside the repo (your session files folder).

A failed assertion fails that **case**, not the script: run `tui-test --session qa-<name> text`, record what was on screen, reset and continue with the next case. Never retry silently or weaken an assertion. A case marked `expected-fail` that passes, or an `expected-pass` case that fails, is reported as unexpected either way.

Stop the recording with `record stop` after the last case (also if you abort early).

## 6. Generate the e2e test

Only from cases that passed as expected, written from the execution log (not from the markdown), so the test contains exactly what was executed and asserted.

- `e2e/<name>.e2e.ts`, following `e2e/whoami.e2e.ts`: `startFakeEnvironment()` in `beforeAll`, `environment.reset()` in `beforeEach`, `environment.stop()` in `afterAll`, `repoRoot` derived from `import.meta.url`.
- One `it` per case, named with the case id and title, grouped with `describe` per script section. Each `it` runs its setup steps, then `withTerminal({cols, cwd: repoRoot, env: environment.env, rows}, async (terminal) => {...})` with the terminal steps in the same order. Setup steps may sit before `withTerminal`.
- Keep order and assertions identical to the log; add none, drop none. Do not log `clear` or reset (the test uses a fresh terminal and `beforeEach`).
- Cases that fail or are `expected-fail` are not generated as passing tests; list them in the report instead.
- Follow `.github/copilot-instructions.md` and the existing e2e files (`node:` imports, comments only for why).
- Add `Automated by: e2e/<name>.e2e.ts` to the QA script.
- Run `pnpm test:e2e` and `pnpm lint`; both must pass.

## 7. Tear down

Always, including after failures: `tui-test --session qa-<name> close`, then stop the mock environment process (it deletes its temporary home directory). Confirm `tui-test sessions` shows none left.

Final report: cases passed, failed and unexpected; the recording path under `.tui-test/recordings/` (git-ignored, do not commit); the resolved file and generated test paths; and the `pnpm test:e2e` / `pnpm lint` results.
