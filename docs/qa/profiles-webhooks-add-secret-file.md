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
| 6   | Removed `--secret` flag                | `workforce profiles webhooks add --name a --id <hmac-id> --secret abc`               | Fails: `Nonexistent flag: --secret`. Nothing saved.                                                           |
| 7   | Typed secret that looks like a path    | Run #3 and enter `./not/a/file.txt` at the prompt                                    | Stored secret is exactly `./not/a/file.txt`; it is not read as a file and no "File not found" error.        |
| 9   | Non-HMAC, secret from file             | `workforce profiles webhooks add --name a --id <plain-id> --secret-file ./secret.txt` | No prompt. Webhook added with `secret` stored as `my-secret`.                                                |
| 10  | Non-HMAC, no secret                    | `workforce profiles webhooks add --name a --id <plain-id>`                           | No prompt. Webhook added with no `secret` property.                                                           |
| 11  | Missing secret file                    | `workforce profiles webhooks add --name a --id <hmac-id> --secret-file ./missing.txt` | Fails: `The --secret-file flag must be the path to an existing file, or "-" to read from stdin`. Path not echoed. Nothing saved. |
| 11a | Inline text as `--secret-file`         | `workforce profiles webhooks add --name a --id <hmac-id> --secret-file hunter2`      | Same failure as #11, and `hunter2` is not echoed. Nothing saved.                                              |
| 12  | Surrounding spaces preserved           | `printf '  pad  \n' > ./pad.txt`, then `… --secret-file ./pad.txt`                   | Stored secret is `  pad  ` (spaces kept, only the newline removed).                                           |
| 13  | CRLF file                              | `printf 'my-secret\r\n' > ./crlf.txt`, then `… --secret-file ./crlf.txt`             | Stored secret is `my-secret`.                                                                                 |
| 15  | Help and docs                          | `workforce profiles webhooks add --help`                                             | Lists `--secret-file` and the updated `--secret` text; example uses `--secret-file ./secret.txt`.             |
| 16  | Existing checks unaffected             | Use a webhook from another hub, and a nonexistent id, each with `--secret-file`      | Same errors as before: `does not belong to the hub…` and `No webhook found with id…`. Nothing saved.          |
