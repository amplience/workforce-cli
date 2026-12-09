# QA: `workforce whoami`

Executed with the `qa-runner` skill (`.agents/skills/qa-runner/SKILL.md`).

## Setup

- Fixture flags: none (default profile with the hub `Demo Hub`)
- Terminal: 100 columns by 30 rows

## Scenario 1: shows the user and hub for the default profile

1. run: `node bin/run.js whoami`
2. expect text: `Jane Doe`
3. expect text: `jane@example.com`
4. expect text: `Demo Hub`
5. expect text: `Acme Org`
6. expect exit code: `0`

Automated by: `e2e/whoami.e2e.ts`
