# `workforce profiles`

Manage profiles that store credentials for CLI use — see docs/paradigms/profiles.md

- [`workforce profiles add`](#workforce-profiles-add)
- [`workforce profiles list`](#workforce-profiles-list)
- [`workforce profiles remove`](#workforce-profiles-remove)
- [`workforce profiles set-hub`](#workforce-profiles-set-hub)
- [`workforce profiles use`](#workforce-profiles-use)
- [`workforce profiles webhooks add`](#workforce-profiles-webhooks-add)
- [`workforce profiles webhooks remove`](#workforce-profiles-webhooks-remove)

## `workforce profiles add`

Add a profile to store credentials for later CLI use

```
USAGE
  $ workforce profiles add [--no-input] [--verbose] [--hub <value>] [--name <value>] [--token <value> |
    --token-file <value>]

FLAGS
  --hub=<value>         ID of the hub to assign to the profile
  --name=<value>        Name of the profile
  --no-input            Never prompt for input; fail if required input is missing
  --token=<value>       Personal access token but cannot be provided directly; use --token-file instead
  --token-file=<value>  Path to a file containing the personal access token, or "-" to read it from stdin
  --verbose             Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Add a profile to store credentials for later CLI use

EXAMPLES
  $ workforce profiles add --name dev --token-file ./token.txt

  $ workforce profiles add --name dev --token-file ./token.txt --hub <hub-id>

  $ workforce profiles add
```

_See code: [src/commands/profiles/add/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/add/index.ts)_

## `workforce profiles list`

List available profiles

```
USAGE
  $ workforce profiles list [--json] [--no-input] [--verbose]

FLAGS
  --no-input  Never prompt for input; fail if required input is missing
  --verbose   Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List available profiles

EXAMPLES
  $ workforce profiles list
```

_See code: [src/commands/profiles/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/list/index.ts)_

## `workforce profiles remove`

Remove a profile

```
USAGE
  $ workforce profiles remove [--no-input] [--verbose] [-f] [--name <value>]

FLAGS
  -f, --force         Skip the confirmation prompt
      --name=<value>  Name of the profile to remove
      --no-input      Never prompt for input; fail if required input is missing
      --verbose       Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Remove a profile

EXAMPLES
  $ workforce profiles remove

  $ workforce profiles remove --name dev

  $ workforce profiles remove --name dev --force
```

_See code: [src/commands/profiles/remove/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/remove/index.ts)_

## `workforce profiles set-hub`

Assign an Amplience hub to a profile

```
USAGE
  $ workforce profiles set-hub [--no-input] [--verbose] [--hub <value>] [--name <value>]

FLAGS
  --hub=<value>   ID of the hub to assign to the profile
  --name=<value>  Name of the profile to assign the hub to
  --no-input      Never prompt for input; fail if required input is missing
  --verbose       Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Assign an Amplience hub to a profile

EXAMPLES
  $ workforce profiles set-hub

  $ workforce profiles set-hub --name dev

  $ workforce profiles set-hub --name dev --hub 5f9b2c1d4e6a7b8c9d0e1f23
```

_See code: [src/commands/profiles/set-hub/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/set-hub/index.ts)_

## `workforce profiles use`

Set the default profile used when commands are run

```
USAGE
  $ workforce profiles use [--no-input] [--verbose] [--name <value>]

FLAGS
  --name=<value>  Name of the profile to use as the default
  --no-input      Never prompt for input; fail if required input is missing
  --verbose       Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Set the default profile used when commands are run

EXAMPLES
  $ workforce profiles use

  $ workforce profiles use --name dev
```

_See code: [src/commands/profiles/use/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/use/index.ts)_

## `workforce profiles webhooks add`

Add a webhook configuration to the default profile

```
USAGE
  $ workforce profiles webhooks add [--no-input] [--verbose] [-p <value>] [--id <value>] [--limit-per-hour <value>] [--name
    <value>] [--secret <value> | --secret-file <value>]

FLAGS
  -p, --profile=<value>         Profile to use instead of the default profile
      --id=<value>              Webhook ID
      --limit-per-hour=<value>  [default: 100] Maximum webhook requests per hour
      --name=<value>            Name for the webhook configuration
      --no-input                Never prompt for input; fail if required input is missing
      --secret=<value>          Webhook signing secret but cannot be provided directly; use --secret-file instead
      --secret-file=<value>     Path to a file containing the webhook signing secret, or "-" to read it from stdin
      --verbose                 Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Add a webhook configuration to the default profile

EXAMPLES
  $ workforce profiles webhooks add --name orders --id webhook-123

  $ workforce profiles webhooks add --name orders --id webhook-123 --secret-file ./secret.txt --limit-per-hour 50
```

_See code: [src/commands/profiles/webhooks/add/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/webhooks/add/index.ts)_

## `workforce profiles webhooks remove`

Remove a webhook configuration from the default profile

```
USAGE
  $ workforce profiles webhooks remove --name <value> [--no-input] [--verbose] [-f]

FLAGS
  -f, --force         Skip the confirmation prompt
      --name=<value>  (required) Name of the webhook configuration to remove
      --no-input      Never prompt for input; fail if required input is missing
      --verbose       Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Remove a webhook configuration from the default profile

EXAMPLES
  $ workforce profiles webhooks remove --name orders

  $ workforce profiles webhooks remove --name orders --force
```

_See code: [src/commands/profiles/webhooks/remove/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/webhooks/remove/index.ts)_
