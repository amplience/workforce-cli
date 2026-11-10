`workforce exports`
===================

Work with data produced by export commands, such as secret placeholders

* [`workforce exports secrets generate`](#workforce-exports-secrets-generate)
* [`workforce exports secrets list`](#workforce-exports-secrets-list)

## `workforce exports secrets generate`

Generate a stub secrets file, ready to populate, for every placeholder in a directory of export files

```
USAGE
  $ workforce exports secrets generate --dir <value> [--no-input] [--verbose]

FLAGS
  --dir=<value>  (required) Path to a directory of export files (.json/.jsonl, searched recursively) to scan for secret
                 placeholders
  --no-input     Never prompt for input; fail if required input is missing
  --verbose      Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Generate a stub secrets file, ready to populate, for every placeholder in a directory of export files

EXAMPLES
  $ workforce exports secrets generate --dir ./export > hubname.secrets.json
```

_See code: [src/commands/exports/secrets/generate/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/exports/secrets/generate/index.ts)_

## `workforce exports secrets list`

List secret placeholders left in a directory of export files

```
USAGE
  $ workforce exports secrets list --dir <value> [--json] [--no-input] [--verbose]

FLAGS
  --dir=<value>  (required) Path to a directory of export files (.json/.jsonl, searched recursively) to scan for secret
                 placeholders
  --no-input     Never prompt for input; fail if required input is missing
  --verbose      Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List secret placeholders left in a directory of export files

EXAMPLES
  $ workforce exports secrets list --dir ./export

  $ workforce exports secrets list --dir ./export --json
```

_See code: [src/commands/exports/secrets/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/exports/secrets/list/index.ts)_
