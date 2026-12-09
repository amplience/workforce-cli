# Resolved: QA test cases: set flow status (`flows enable` and `flows disable`)

Source: e2e/test-scripts/set-flow-status.md
Branch: main (the work from `feat/set-flow-status` is merged: #116 enable/disable, #123 hub ownership enforcement)
Terminal: 120x30

Run on main: 40 of 40 cases passed in one recorded session (`.tui-test/recordings/set-flow-status.mp4`, git-ignored). The e2e spec was generated from that run.

Automated by: `e2e/set-flow-status.e2e.ts`

Updated for the merged behaviour: the source script was written for an earlier iteration of the branch. Cases 1.4, 1.5, 1.8, 1.9, 1.11, 2.4, 2.5, 2.8, 2.9 and 2.11 and section 4 now describe what is on main, per the code, its unit specs and `docs/paradigms/hub-ownership.md`. All cases are `expected-pass`. Cases 4.9 and 4.10 are new (read commands are not hub-checked).

Pre-check: before the update every case was run once against the real CLI on `main` with a throwaway runner; the 28 unchanged-behaviour cases passed and the 10 outdated ones failed for the reasons now corrected.

## Conventions

- Baseline profile `e2e` (default, token `fake-token`, hub `hub-1`) comes from the mock environment. Extra profiles are added per case: `hub-b` (token `token-b`, hub `hub-2`) and `expired` (token `expired`, hub `hub-1`).
- Flow ids are plain strings: `disabledA` and `enabledA` live on hub A (`hub-1`), `hubBFlow` on hub B (`hub-2`), `nullHub` has no hub. Mocks are defined in `e2e/mocks/flows.ts` and `e2e/mocks/auth.ts`. A later `mock:` for the same request overrides an earlier one, which is how "fetched again" is modelled.
- "No mutation" is asserted from the mock's request log: `run: curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"` prints `[]` or `["setContentFlowStatus"]`.
- Exit codes come from the code: a deliberate `this.error()` exits `2`, an API failure exits `1`, a declined prompt (`Aborted`) exits `130`.
- Sections 2.1 to 2.13 are written out in full for `flows disable` (script section 2 says "repeat 1.1-1.13 with DISABLED"). Its three bullets are covered by 2.1 (confirmation says "disable"), 2.4 (already disabled: the change is sent anyway) and 2.1/2.3 (disabling an ENABLED flow succeeds).
- On main there is no "already enabled/disabled" short-circuit (#123 removed the no-op check), so cases 1.4 and 2.4 expect the mutation to be sent.
- A flow that is missing or on another hub gives `Flow "<id>" does not exist on the hub assigned to profile "e2e"` for the commands that change it (enable, disable, update, delete), as documented in `docs/paradigms/hub-ownership.md`.

## Open questions

1. **Exit codes.** The script says "non-zero exit". I assert the exact code the code path uses (`2`), as the grammar has no "non-zero" assertion. 1.7 and 2.7 pipe through `cat`, so their exit code is `cat`'s and is not asserted.
2. **Description prompt.** `flows duplicate` prompts for a description in a terminal even with `--force`, so 3.1 answers it (Enter accepts the default) and 3.4 adds `--description Copy` to avoid a prompt hidden by `2>/dev/null`.
3. **`cmsHub` in output.** The old script said the refactor strips `cmsHub` from `get --json` and export output. On main it is not stripped (`toExportedFlow` only prunes `virtualActions`, and an import spec fixture contains `cmsHub`), so 4.1 and 4.3 now assert it is present. If stripping is actually wanted, that is a code change, not a script change.
4. **Section 4 scope.** "export files" is taken to mean the stdout export; `--with-dependencies` file output is not covered.

## 1. `flows enable`

### Case 1.1: prompts, then enables on `y` (source row 1.1)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. start: `node bin/run.js flows enable --id disabledA`
4. expect text: `Are you sure you want to enable flow "disabledA"?`
5. type: `y`
6. press: `Enter`
7. finish
8. expect text: `Enabled flow "disabledA"`
9. expect exit code: `0`
10. mock: `flows.ts#getFlow({"id":"disabledA","status":"ENABLED"})`
11. run: `node bin/run.js flows get --id disabledA`
12. expect text (regex): `Status\s+│\s+ENABLED`
13. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
14. expect text: `["setContentFlowStatus"]`

### Case 1.2: answering `n` aborts without a mutation (source row 1.2)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. start: `node bin/run.js flows enable --id disabledA`
4. expect text: `Are you sure you want to enable flow "disabledA"?`
5. type: `n`
6. press: `Enter`
7. finish
8. expect text: `Aborted`
9. expect exit code: `130`
10. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
11. expect text: `[]`

### Case 1.3: `--force` skips the prompt (source row 1.3)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows enable --id disabledA --force`
4. expect text: `Enabled flow "disabledA"`
5. expect no text: `Are you sure`
6. expect exit code: `0`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `["setContentFlowStatus"]`

### Case 1.4: `--force` on an already-enabled flow sends the change anyway (source row 1.4)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows enable --id enabledA --force`
4. expect text: `Enabled flow "enabledA"`
5. expect exit code: `0`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `["setContentFlowStatus"]`

### Case 1.5: `--force --json` prints only the JSON result (source row 1.5)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows enable --id disabledA --force --json 2>/dev/null`
4. expect text: `"id": "disabledA"`
5. expect text: `"status": "ENABLED"`
6. expect no text: `Enabled flow`
7. expect no text: `┌`
8. expect exit code: `0`

### Case 1.6: `--id` omitted on a TTY prompts for the flow id (source row 1.6)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. start: `node bin/run.js flows enable --force`
4. expect text: `Flow ID`
5. type: `disabledA`
6. press: `Enter`
7. finish
8. expect text: `Enabled flow "disabledA"`
9. expect exit code: `0`

### Case 1.7: `--id` omitted without a TTY errors instead of hanging (source row 1.7)

Status: expected-pass

1. run: `node bin/run.js flows enable --force 2>&1 | cat`
2. expect text: `The --id flag is required`

### Case 1.8: `--id bogus` does not exist on the hub (source row 1.8)

Status: expected-pass

1. mock: `flows.ts#getFlowWithInvalidId("bogus")`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows enable --id bogus --force`
4. expect text: `Flow "bogus" does not exist on the hub assigned to profile "e2e"`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 1.9: a hub B flow id with a hub A profile looks the same as a missing one (source row 1.9)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows enable --id hubBFlow --force`
4. expect text: `Flow "hubBFlow" does not exist on the hub assigned to profile "e2e"`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 1.10: the API rejects the update (source row 1.10)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(false)`
3. run: `node bin/run.js flows enable --id disabledA --force`
4. expect text: `Failed to set flow "disabledA" to ENABLED`
5. expect exit code: `1`

### Case 1.11: a flow with a null `cmsHub` is treated as not on the hub (source row 1.11)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"nullHub","cmsHub":null})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows enable --id nullHub --force`
4. expect text: `Flow "nullHub" does not exist on the hub assigned to profile "e2e"`
5. expect no text: `TypeError`
6. expect exit code: `2`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `[]`

### Case 1.12: a bad or expired token gives a friendly error (source row 1.12)

Status: expected-pass

1. profile: `expired` token=`expired` hub=`hub-1`
2. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
3. mock: `auth.ts#rejectToken("expired")`
4. run: `node bin/run.js flows enable --id disabledA --force --profile expired`
5. expect text: `Authentication failed`
6. expect no text (regex): `\(.*:\d+:\d+\)`
7. expect exit code: `1`

### Case 1.13: `--profile` with a hub B flow works (source row 1.13)

Status: expected-pass

1. profile: `hub-b` token=`token-b` hub=`hub-2`
2. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2","status":"DISABLED"})`
3. mock: `flows.ts#setFlowStatus(true)`
4. run: `node bin/run.js flows enable --id hubBFlow --force --profile hub-b`
5. expect text: `Enabled flow "hubBFlow"`
6. expect exit code: `0`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `["setContentFlowStatus"]`

## 2. `flows disable`

### Case 2.1: prompts with "disable", then disables on `y` (source row 1.1 + bullets 1 and 3)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. start: `node bin/run.js flows disable --id enabledA`
4. expect text: `Are you sure you want to disable flow "enabledA"?`
5. type: `y`
6. press: `Enter`
7. finish
8. expect text: `Disabled flow "enabledA"`
9. expect exit code: `0`
10. mock: `flows.ts#getFlow({"id":"enabledA","status":"DISABLED"})`
11. run: `node bin/run.js flows get --id enabledA`
12. expect text (regex): `Status\s+│\s+DISABLED`
13. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
14. expect text: `["setContentFlowStatus"]`

### Case 2.2: answering `n` aborts without a mutation (source row 1.2)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. start: `node bin/run.js flows disable --id enabledA`
4. expect text: `Are you sure you want to disable flow "enabledA"?`
5. type: `n`
6. press: `Enter`
7. finish
8. expect text: `Aborted`
9. expect exit code: `130`
10. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
11. expect text: `[]`

### Case 2.3: `--force` skips the prompt (source row 1.3)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows disable --id enabledA --force`
4. expect text: `Disabled flow "enabledA"`
5. expect no text: `Are you sure`
6. expect exit code: `0`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `["setContentFlowStatus"]`

### Case 2.4: `--force` on an already-disabled flow sends the change anyway (source row 1.4 + bullet 2)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows disable --id disabledA --force`
4. expect text: `Disabled flow "disabledA"`
5. expect exit code: `0`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `["setContentFlowStatus"]`

### Case 2.5: `--force --json` prints only the JSON result (source row 1.5)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows disable --id enabledA --force --json 2>/dev/null`
4. expect text: `"id": "enabledA"`
5. expect text: `"status": "DISABLED"`
6. expect no text: `Disabled flow`
7. expect no text: `┌`
8. expect exit code: `0`

### Case 2.6: `--id` omitted on a TTY prompts for the flow id (source row 1.6)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. start: `node bin/run.js flows disable --force`
4. expect text: `Flow ID`
5. type: `enabledA`
6. press: `Enter`
7. finish
8. expect text: `Disabled flow "enabledA"`
9. expect exit code: `0`

### Case 2.7: `--id` omitted without a TTY errors instead of hanging (source row 1.7)

Status: expected-pass

1. run: `node bin/run.js flows disable --force 2>&1 | cat`
2. expect text: `The --id flag is required`

### Case 2.8: `--id bogus` does not exist on the hub (source row 1.8)

Status: expected-pass

1. mock: `flows.ts#getFlowWithInvalidId("bogus")`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows disable --id bogus --force`
4. expect text: `Flow "bogus" does not exist on the hub assigned to profile "e2e"`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 2.9: a hub B flow id with a hub A profile looks the same as a missing one (source row 1.9)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows disable --id hubBFlow --force`
4. expect text: `Flow "hubBFlow" does not exist on the hub assigned to profile "e2e"`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 2.10: the API rejects the update (source row 1.10)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(false)`
3. run: `node bin/run.js flows disable --id enabledA --force`
4. expect text: `Failed to set flow "enabledA" to DISABLED`
5. expect exit code: `1`

### Case 2.11: a flow with a null `cmsHub` is treated as not on the hub (source row 1.11)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"nullHub","cmsHub":null,"status":"ENABLED"})`
2. mock: `flows.ts#setFlowStatus(true)`
3. run: `node bin/run.js flows disable --id nullHub --force`
4. expect text: `Flow "nullHub" does not exist on the hub assigned to profile "e2e"`
5. expect no text: `TypeError`
6. expect exit code: `2`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `[]`

### Case 2.12: a bad or expired token gives a friendly error (source row 1.12)

Status: expected-pass

1. profile: `expired` token=`expired` hub=`hub-1`
2. mock: `flows.ts#getFlow({"id":"enabledA","status":"ENABLED"})`
3. mock: `auth.ts#rejectToken("expired")`
4. run: `node bin/run.js flows disable --id enabledA --force --profile expired`
5. expect text: `Authentication failed`
6. expect no text (regex): `\(.*:\d+:\d+\)`
7. expect exit code: `1`

### Case 2.13: `--profile` with a hub B flow works (source row 1.13)

Status: expected-pass

1. profile: `hub-b` token=`token-b` hub=`hub-2`
2. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2","status":"ENABLED"})`
3. mock: `flows.ts#setFlowStatus(true)`
4. run: `node bin/run.js flows disable --id hubBFlow --force --profile hub-b`
5. expect text: `Disabled flow "hubBFlow"`
6. expect exit code: `0`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `["setContentFlowStatus"]`

## 3. Regression: `flows duplicate`

### Case 3.1: duplicating a hub A flow creates it in hub A with the same definition (source row 3.1)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","flow":"def-A"})`
2. mock: `flows.ts#createFlow("new-flow-id")`
3. start: `node bin/run.js flows duplicate --id disabledA --label X --force`
4. expect text: `Description`
5. press: `Enter`
6. finish
7. expect text: `new-flow-id`
8. expect text (regex): `Label\s+│\s+X`
9. expect exit code: `0`
10. run: `curl -s "$FAKE_API_URL/__control/requests?operation=CreateContentFlow&select=variables.cmsHubId"`
11. expect text: `["hub-1"]`
12. run: `curl -s "$FAKE_API_URL/__control/requests?operation=CreateContentFlow&select=variables.flow"`
13. expect text: `["def-A"]`

### Case 3.2: a hub B flow id with a hub A profile is refused (source row 3.2)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2"})`
2. mock: `flows.ts#createFlow("new-flow-id")`
3. run: `node bin/run.js flows duplicate --id hubBFlow --label X --force`
4. expect text: `does not belong to the hub of the selected profile`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 3.3: an unknown id is reported (source row 3.3)

Status: expected-pass

1. mock: `flows.ts#getFlow()`
2. run: `node bin/run.js flows duplicate --id missing-id --label X --force`
3. expect text: `No flow found with id "missing-id"`
4. expect exit code: `2`

### Case 3.4: `--json` prints only the created flow (source row 3.4)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA"})`
2. mock: `flows.ts#createFlow("new-flow-id")`
3. run: `node bin/run.js flows duplicate --id disabledA --label X --description Copy --force --json 2>/dev/null`
4. expect text: `"id": "new-flow-id"`
5. expect text: `"label": "X"`
6. expect no text: `Are you sure`
7. expect no text: `┌`
8. expect exit code: `0`

## 4. Regression: other flow commands using `fetchContentFlow`

### Case 4.1: `flows get --json` returns every field, including `cmsHub` (script bullet 1)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","label":"Product descriptions","description":"Generates product descriptions","status":"DISABLED"})`
2. run: `node bin/run.js flows get --id disabledA --json 2>/dev/null`
3. expect text: `"id": "disabledA"`
4. expect text: `"label": "Product descriptions"`
5. expect text: `"description": "Generates product descriptions"`
6. expect text: `"status": "DISABLED"`
7. expect text: `"flow":`
8. expect text: `"createdDate":`
9. expect text: `"updatedDate":`
10. expect text: `"lastRunDate":`
11. expect text: `"cmsHub": {`
12. expect exit code: `0`

### Case 4.2: `flows get` for a missing id gives the usual error (script bullet 3)

Status: expected-pass

1. mock: `flows.ts#getFlow()`
2. run: `node bin/run.js flows get --id missing-id`
3. expect text: `No flow found with id "missing-id"`
4. expect exit code: `2`

### Case 4.3: `flows export` returns every field, including `cmsHub` (script bullet 1)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","label":"Product descriptions","description":"Generates product descriptions","status":"DISABLED"})`
2. run: `node bin/run.js flows export --flow-id disabledA --format json 2>/dev/null`
3. expect text: `"id": "disabledA"`
4. expect text: `"label": "Product descriptions"`
5. expect text: `"description": "Generates product descriptions"`
6. expect text: `"status": "DISABLED"`
7. expect text: `"flow":`
8. expect text: `"createdDate":`
9. expect text: `"updatedDate":`
10. expect text: `"lastRunDate":`
11. expect text: `"cmsHub": {`
12. expect exit code: `0`

### Case 4.4: `flows export --flow-id` for a missing id gives the usual error (script bullet 3)

Status: expected-pass

1. mock: `flows.ts#getFlow()`
2. run: `node bin/run.js flows export --flow-id missing-id`
3. expect text: `No flow found with id "missing-id"`
4. expect exit code: `2`

### Case 4.5: `flows delete` still deletes a flow (script bullet 1)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA","status":"DISABLED"})`
2. mock: `flows.ts#deleteFlow(true)`
3. run: `node bin/run.js flows delete --id disabledA --force`
4. expect text: `Deleted flow "disabledA"`
5. expect exit code: `0`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `["deleteContentFlow"]`

### Case 4.6: `flows delete` for a missing id gives the usual error (script bullet 3)

Status: expected-pass

1. mock: `flows.ts#getFlow()`
2. mock: `flows.ts#deleteFlow(true)`
3. run: `node bin/run.js flows delete --id missing-id --force`
4. expect text: `Flow "missing-id" does not exist on the hub assigned to profile "e2e"`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 4.7: `flows update` still updates a flow (script bullet 1)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"disabledA"})`
2. mock: `flows.ts#updateFlow({"id":"disabledA"})`
3. run: `node bin/run.js flows update --id disabledA --label New --force --json 2>/dev/null`
4. expect text: `"id": "disabledA"`
5. expect text: `"label": "New"`
6. expect exit code: `0`
7. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
8. expect text: `["updateContentFlow"]`

### Case 4.8: `flows update` for a missing id gives the usual error (script bullet 3)

Status: expected-pass

1. mock: `flows.ts#getFlow()`
2. mock: `flows.ts#updateFlow({"id":"missing-id"})`
3. run: `node bin/run.js flows update --id missing-id --label New --force`
4. expect text: `Flow "missing-id" does not exist on the hub assigned to profile "e2e"`
5. expect exit code: `2`
6. run: `curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"`
7. expect text: `[]`

### Case 4.9: `flows get` returns a flow from another hub (script bullet 3, read commands)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2"})`
2. run: `node bin/run.js flows get --id hubBFlow --json 2>/dev/null`
3. expect text: `"id": "hubBFlow"`
4. expect text: `"id": "hub-2"`
5. expect exit code: `0`

### Case 4.10: `flows export --flow-id` returns a flow from another hub (script bullet 3, read commands)

Status: expected-pass

1. mock: `flows.ts#getFlow({"id":"hubBFlow","hubId":"hub-2"})`
2. run: `node bin/run.js flows export --flow-id hubBFlow --format json 2>/dev/null`
3. expect text: `"id": "hubBFlow"`
4. expect text: `"id": "hub-2"`
5. expect exit code: `0`
