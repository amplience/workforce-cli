# QA test cases: set flow status (`flows enable` and `flows disable`, merged to main)

**Prereqs:** a profile on hub A and a profile on hub B. Hub A has one ENABLED flow and one DISABLED flow, and hub B has one flow. Run commands with `./bin/dev.js`. If a command isn't discovered, move aside the stale `oclif.manifest.json`.

## 1. `flows enable`

| #    | Steps                                          | Expected                                                                                                                                 |
| ---- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1  | `flows enable --id <disabledA>`, answer `y`    | Prompts "Are you sure you want to enable flow…"; prints `Enabled flow "<id>"`; the flow is ENABLED when fetched again (e.g. `flows get`) |
| 1.2  | Same command, answer `n`                       | Aborts, status unchanged, no mutation                                                                                                    |
| 1.3  | `--force`                                      | No prompt; the flow is enabled                                                                                                           |
| 1.4  | `--force` on an already-enabled flow           | `Enabled flow "<id>"`; the status change is sent anyway (one mutation call)                                                              |
| 1.5  | `--force --json`                               | Stdout is only JSON `{id, status:"ENABLED"}`                                                                                             |
| 1.6  | `--id` omitted on a TTY                        | Prompts for "Flow ID"                                                                                                                    |
| 1.7  | `--id` omitted, non-TTY                        | Errors that the id is required; does not hang                                                                                            |
| 1.8  | `--id bogus`                                   | `Flow "bogus" does not exist on the hub assigned to profile "<profile>"`; non-zero exit                                                  |
| 1.9  | Hub B flow id while the profile is on hub A    | The same "does not exist on the hub assigned to profile" error, so existence isn't leaked. The flow is unchanged (check on hub B)        |
| 1.10 | The API rejects the update                     | `Failed to set flow "<id>" to ENABLED`; non-zero exit                                                                                    |
| 1.11 | Flow has a null `cmsHub`                       | Treated as not on the hub (the same "does not exist" error), not a crash                                                                 |
| 1.12 | Bad or expired token                           | Friendly API error message, no stack trace                                                                                               |
| 1.13 | `--profile <hubB profile>` with the hub B flow | Works                                                                                                                                    |

## 2. `flows disable`

Repeat 1.1–1.13 with the target status DISABLED.

- The confirmation text says "disable".
- Disabling an already-disabled flow sends the change anyway and prints `Disabled flow "<id>"`.
- Disabling an ENABLED flow succeeds.

## 3. Regression: `flows duplicate` (shared fetch refactor)

| #   | Steps                                           | Expected                                                                    |
| --- | ----------------------------------------------- | --------------------------------------------------------------------------- |
| 3.1 | Duplicate a hub A flow with `--label X --force` | New flow created in hub A; definition matches the source                    |
| 3.2 | Hub B flow id with a hub A profile              | "does not belong to the hub of the selected profile" error; nothing created |
| 3.3 | Unknown id                                      | `No flow found with id…`                                                    |
| 3.4 | `--json`                                        | Stdout is only the created flow JSON                                        |

## 4. Regression: other flow commands using `fetchContentFlow`

Check `flows get`, `flows export`, `flows delete` and `flows update` (if present).

- Each still returns the flow with all fields, including `cmsHub` (the hub the ownership check relies on).
- A missing id returns the usual not-found error: `No flow found with id…` for `get` and `export --flow-id`, and `Flow "<id>" does not exist on the hub assigned to profile "<profile>"` for `delete` and `update`.
- Read commands are not hub-checked (see `docs/paradigms/hub-ownership.md`): `get` and `export --flow-id` return a hub B flow while the profile is on hub A.

Automated by: `e2e/set-flow-status.e2e.ts` (cases are listed in `e2e/test-scripts/set-flow-status.resolved.md`)
