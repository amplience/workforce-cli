# Troubleshooting

Every command reports failures in a consistent way, so you can tell at a glance what went wrong and where to look for details.

## Friendly error messages

Common API failures are shown as short, actionable messages rather than raw stack traces:

- **Network failure** — "Could not reach the Amplience API. Check your internet connection and try again."
- **Rate limited (HTTP 429)** — "Too many requests. Wait a moment and try again."
- **Authentication failure (HTTP 401/403)** — "Authentication failed. Check your credentials with `workforce whoami`." If credentials are valid, the user's role on the hub may be too low for the command — see [Permissions](paradigms/permissions.md).

Fetching a resource by an id that does not exist (for example `workforce flows get --id <unknown-id>`) reports that nothing was found and points you at the matching `list` command to discover valid ids. If a profile's assigned hub id is no longer valid, commands tell you to fix it with `workforce profiles set-hub`.

## Verbose output

Every command accepts a `--verbose` flag that prints the full stack trace to stderr when something goes wrong. You can also enable this by setting the `DEBUG` environment variable.

```sh
# Print the full stack trace on failure
workforce flows list --verbose

# Same, via an environment variable
DEBUG=1 workforce flows list
```

## Error reports

Whenever a command fails, a detailed report is appended to a rolling log file:

```
~/.amplience/workforce/logs/error.log
```

Each report records the timestamp, CLI version, Node version, platform, the command and its (redacted) arguments, and the error with its stack trace. The log is rotated to `error.log.1` once it grows beyond ~1 MB. When you report an issue, attaching this report helps with diagnosis.
