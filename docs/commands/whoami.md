`workforce whoami`
==================

Show the user and hub for the default profile.

* [`workforce whoami`](#workforce-whoami)

## `workforce whoami`

Show the user and hub for the default profile.

```
USAGE
  $ workforce whoami [--json] [--no-input] [--verbose] [--all]

FLAGS
  --all       Also fetch and show the webhooks configured on the profile.
  --no-input  Never prompt for input; fail if required input is missing.
  --verbose   Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Show the user and hub for the default profile.

EXAMPLES
  $ workforce whoami

  $ workforce whoami --all
```

_See code: [src/commands/whoami/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/whoami/index.ts)_
