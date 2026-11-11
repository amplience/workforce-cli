# QA: `workforce profiles webhooks add --secret-file`

## Setup

- A profile with a hub assigned (`workforce profiles use --name <profile>`).
- Two webhooks on that hub: one with **HMAC** security (`<hmac-id>`) and one with **no security** (`<plain-id>`).
- A secret file: `printf 'my-secret\n' > ./secret.txt`.
- Inspect the result with `workforce profiles webhooks list` or the credentials file. Remove the entry between runs.

## Tests

| #   | Scenario                               | Command                                                                              | Expected                                                                                                      |
| --- | -------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| 1   | HMAC, secret from file                 | `workforce profiles webhooks add --name a --id <hmac-id> --secret-file ./secret.txt` | No prompt. Webhook added. Stored secret is `my-secret` (no trailing newline).                                 |
| 2   | HMAC, secret from stdin                | `printf 'my-secret\n' \| workforce profiles webhooks add --name a --id <hmac-id> --secret-file -` | No prompt. Webhook added. Stored secret is `my-secret`.                                         |
| 3   | HMAC, interactive prompt               | `workforce profiles webhooks add --name a --id <hmac-id>` (in a TTY)                 | Masked "Webhook secret" prompt on stderr. Typed value is stored. Nothing echoed.                              |
| 4   | HMAC, non-interactive, no file         | `workforce profiles webhooks add --name a --id <hmac-id> --no-input`                 | Fails: `The --secret-file flag is required`. Nothing saved.                                                   |
| 5   | HMAC, non-TTY, no file                 | `workforce profiles webhooks add --name a --id <hmac-id> < /dev/null \| cat`         | Fails with the same error. Nothing saved.                                                                     |
| 6   | Inline `--secret` rejected (HMAC)      | `workforce profiles webhooks add --name a --id <hmac-id> --secret abc`               | Fails: `Passing --secret directly exposes it…Use --secret-file instead`. Nothing saved.                       |
| 7   | Inline `--secret` rejected (non-HMAC)  | `workforce profiles webhooks add --name a --id <plain-id> --secret abc`              | Same failure as #6. Nothing saved.                                                                            |
| 8   | `--secret` with `--secret-file`        | `workforce profiles webhooks add --name a --id <hmac-id> --secret abc --secret-file ./secret.txt` | Fails on mutually exclusive flags. Nothing saved.                                                |
| 9   | Non-HMAC, secret from file             | `workforce profiles webhooks add --name a --id <plain-id> --secret-file ./secret.txt` | No prompt. Webhook added with `secret` stored as `my-secret`.                                                |
| 10  | Non-HMAC, no secret                    | `workforce profiles webhooks add --name a --id <plain-id>`                           | No prompt. Webhook added with no `secret` property.                                                           |
| 11  | Missing secret file                    | `workforce profiles webhooks add --name a --id <hmac-id> --secret-file ./missing.txt` | Fails: `File not found: "./missing.txt"`. Nothing saved.                                                     |
| 12  | Surrounding spaces preserved           | `printf '  pad  \n' > ./pad.txt`, then `… --secret-file ./pad.txt`                   | Stored secret is `  pad  ` (spaces kept, only the newline removed).                                           |
| 13  | CRLF file                              | `printf 'my-secret\r\n' > ./crlf.txt`, then `… --secret-file ./crlf.txt`             | Stored secret is `my-secret`.                                                                                 |
| 14  | Secret not leaked                      | Run #6 and inspect the error log                                                     | The secret value (`abc`) appears as `[REDACTED]` in the error report argv.                                     |
| 15  | Help and docs                          | `workforce profiles webhooks add --help`                                             | Lists `--secret-file` and the updated `--secret` text; example uses `--secret-file ./secret.txt`.             |
| 16  | Existing checks unaffected             | Use a webhook from another hub, and a nonexistent id, each with `--secret-file`      | Same errors as before: `does not belong to the hub…` and `No webhook found with id…`. Nothing saved.          |
