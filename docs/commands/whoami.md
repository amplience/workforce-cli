`workforce whoami`
==================

Show the user and hub for the default profile

* [`workforce whoami`](#workforce-whoami)

## `workforce whoami`

Show the user and hub for the default profile

```
USAGE
  $ workforce whoami [--json] [--verbose] [--with-webhooks]

FLAGS
  --verbose        Print the full stack trace when an unexpected error occurs
  --with-webhooks  Also fetch and show the webhooks configured on the profile

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Show the user and hub for the default profile

EXAMPLES
  $ workforce whoami

  $ workforce whoami --with-webhooks
```

_See code: [src/commands/whoami/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/whoami/index.ts)_
