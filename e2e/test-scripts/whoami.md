# QA: `workforce whoami`

Executed with the `qa-runner` skill (`.agents/skills/qa-runner/SKILL.md`).

## Setup

- Baseline profile: `e2e` on hub `hub-1`
- Terminal: 100 columns by 30 rows

## Scenario 1: shows the user and hub for the default profile

1. mock: `whoami.ts#whoamiMocks()`
2. run: `node bin/run.js whoami`
3. expect text: `Jane Doe`
4. expect text: `jane@example.com`
5. expect text: `Demo Hub`
6. expect text: `Acme Org`
7. expect exit code: `0`

Automated by: `e2e/whoami.e2e.ts`
