`workforce exports`
===================

Work with data produced by export commands, such as secret placeholders

* [`workforce exports secrets generate`](#workforce-exports-secrets-generate)
* [`workforce exports secrets list`](#workforce-exports-secrets-list)

## `workforce exports secrets generate`

Generate a stub secrets file, ready to populate, for every placeholder in an exported file and/or dependencies directory

```
USAGE
  $ workforce exports secrets generate [--verbose] [--dependencies <value>] [--file <value>]

FLAGS
  --dependencies=<value>  Path to a dependencies directory, as written by --dependencies-outdir on export commands
  --file=<value>          Path to an exported .json/.jsonl file, its raw contents, or "-" to read from stdin
  --verbose               Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Generate a stub secrets file, ready to populate, for every placeholder in an exported file and/or dependencies
  directory

EXAMPLES
  $ workforce exports secrets generate --file ./export.json > hubname.secrets.json

  $ workforce exports secrets generate --dependencies ./export-dependencies > hubname.secrets.json
```

_See code: [src/commands/exports/secrets/generate/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/exports/secrets/generate/index.ts)_

## `workforce exports secrets list`

List secret placeholders left in an exported file and/or dependencies directory

```
USAGE
  $ workforce exports secrets list [--json] [--verbose] [--dependencies <value>] [--file <value>]

FLAGS
  --dependencies=<value>  Path to a dependencies directory, as written by --dependencies-outdir on export commands
  --file=<value>          Path to an exported .json/.jsonl file, its raw contents, or "-" to read from stdin
  --verbose               Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List secret placeholders left in an exported file and/or dependencies directory

EXAMPLES
  $ workforce exports secrets list --file ./export.json

  $ workforce exports secrets list --dependencies ./export-dependencies

  $ workforce exports secrets list --file ./export.json --dependencies ./export-dependencies --json
```

_See code: [src/commands/exports/secrets/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/exports/secrets/list/index.ts)_
