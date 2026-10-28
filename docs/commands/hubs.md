`workforce hubs`
================

Export and manage entire hubs

* [`workforce hubs clean`](#workforce-hubs-clean)
* [`workforce hubs export`](#workforce-hubs-export)
* [`workforce hubs import`](#workforce-hubs-import)

## `workforce hubs clean`

Permanently remove every Workforce entity from the hub assigned to the default profile, except globally-managed entities. AI models cannot be removed and are enabled instead. A backup is taken first by default. See docs/paradigms/import-export.md for the backup layout.

```
USAGE
  $ workforce hubs clean [--json] [--verbose] [-p <value>] [--backup] [--backup-dir <value>] [--confirm <value>]
    [--log-file <value>] [--output ndjson|json]

FLAGS
  -p, --profile=<value>     Profile to use instead of the default profile
      --[no-]backup         Back up every entity this run removes, and record every applied change, before cleaning
      --backup-dir=<value>  Directory to write the backup to, instead of the default ~/.amplience/workforce/backups
                            location
      --confirm=<value>     The exact hub name, for non-interactive use
      --log-file=<value>    Append the action log to this file, in addition to writing it to stderr (defaults to
                            ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)
      --output=<option>     [default: ndjson] Output format for the backup files
                            <options: ndjson|json>
      --verbose             Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Permanently remove every Workforce entity from the hub assigned to the default profile, except globally-managed
  entities. AI models cannot be removed and are enabled instead. A backup is taken first by default. See
  docs/paradigms/import-export.md for the backup layout.

EXAMPLES
  $ workforce hubs clean

  $ workforce hubs clean --confirm "My Hub"

  $ workforce hubs clean --confirm "My Hub" --backup-dir ./hub-backup
```

_See code: [src/commands/hubs/clean/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/hubs/clean/index.ts)_

## `workforce hubs export`

Export every entity on the hub assigned to the default profile into a directory, one file per entity type. The layout matches the export commands, so the result can be re-imported (e.g. with "flows import --with-dependencies"). See docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce hubs export [--json] [--verbose] [-p <value>] [--outdir <value>] [--output ndjson|json]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --outdir=<value>   Directory to write the export to (must be empty or not yet exist)
      --output=<option>  [default: ndjson] Output format for each file
                         <options: ndjson|json>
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

## `workforce hubs import`

Import every entity in a directory produced by "hubs export" (one file per entity type) into the hub assigned to the default profile, creating or updating entities by matching on label. Entities are imported in dependency order so references between them resolve. See docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce hubs import [--json] [--verbose] [-p <value>] [--backup] [--backup-dir <value>] [--dir <value>]
    [--dry-run] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>]

FLAGS
  -f, --force                         Skip the confirmation prompt
  -p, --profile=<value>               Profile to use instead of the default profile
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location
      --dir=<value>                   Directory to read the hub export from (the layout "hubs export --outdir" writes)
      --dry-run                       Preview the changes without applying them
      --log-file=<value>              Append the action log to this file, in addition to writing it to stderr (defaults
                                      to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)
      --secrets-file=<value>          Path to a JSON file mapping placeholder tokens to real secret values
      --substitutions-file=<value>    Path to a JSON file mapping arbitrary strings to their replacement values
      --substitutions-output=<value>  Write the substituted (but not secret-replaced) contents of every file in --dir to
                                      this directory instead of importing. Requires --dry-run
      --verbose                       Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import every entity in a directory produced by "hubs export" (one file per entity type) into the hub assigned to the
  default profile, creating or updating entities by matching on label. Entities are imported in dependency order so
  references between them resolve. See docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for
  details.

EXAMPLES
  $ workforce hubs import --dir ./hub-backup

  $ workforce hubs import --dir ./hub-backup --dry-run

  $ workforce hubs import --dir ./hub-backup --secrets-file ./secrets.json

  $ workforce hubs import --profile target-hub --dir ./hub-backup --force
```

_See code: [src/commands/hubs/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/hubs/import/index.ts)_
