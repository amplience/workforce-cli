`workforce hubs`
================

Export and manage entire hubs

* [`workforce hubs export`](#workforce-hubs-export)

## `workforce hubs export`

Export every entity on the hub assigned to the default profile into a directory, one file per entity type. The layout matches the export commands, so the result can be re-imported (e.g. with "flows import --with-dependencies"). See docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce hubs export [--json] [--verbose] [--profile <value>] [--outdir <value>] [--output ndjson|json]

FLAGS
  --outdir=<value>   Directory to write the export to (must be empty or not yet exist)
  --output=<option>  [default: ndjson] Output format for each file
                     <options: ndjson|json>
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export every entity on the hub assigned to the default profile into a directory, one file per entity type. The layout
  matches the export commands, so the result can be re-imported (e.g. with "flows import --with-dependencies"). See
  docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for details.

EXAMPLES
  $ workforce hubs export --outdir ./hub-backup

  $ workforce hubs export --outdir ./hub-backup --output json

  $ workforce hubs export --outdir ./hub-backup --json
```

_See code: [src/commands/hubs/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/hubs/export/index.ts)_
