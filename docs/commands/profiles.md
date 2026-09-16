`workforce profiles`
====================

Manage profiles that store credentials for CLI use — see docs/paradigms/profiles.md

* [`workforce profiles add`](#workforce-profiles-add)
* [`workforce profiles list`](#workforce-profiles-list)
* [`workforce profiles remove`](#workforce-profiles-remove)
* [`workforce profiles set-hub`](#workforce-profiles-set-hub)
* [`workforce profiles use`](#workforce-profiles-use)

## `workforce profiles add`

Add a profile to store credentials for later CLI use

```
USAGE
  $ workforce profiles add [--verbose] [--hub <value>] [-n <value>] [--token <value> | --token-file <value>]

FLAGS
  -n, --name=<value>        Name of the profile
      --hub=<value>         ID of the hub to assign to the profile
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
  $ workforce profiles list [--json] [--verbose]

FLAGS
  --verbose  Print the full stack trace when an unexpected error occurs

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
  $ workforce profiles remove [--verbose] [-f] [-n <value>]

FLAGS
  -f, --force         Skip the confirmation prompt
  -n, --name=<value>  Name of the profile to remove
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
  $ workforce profiles set-hub [--verbose] [--hub <value>] [-n <value>]

FLAGS
  -n, --name=<value>  Name of the profile to assign the hub to
      --hub=<value>   ID of the hub to assign to the profile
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
  $ workforce profiles use [--verbose] [-n <value>]

FLAGS
  -n, --name=<value>  Name of the profile to use as the default
      --verbose       Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Set the default profile used when commands are run

EXAMPLES
  $ workforce profiles use

  $ workforce profiles use --name dev
```

_See code: [src/commands/profiles/use/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/profiles/use/index.ts)_
