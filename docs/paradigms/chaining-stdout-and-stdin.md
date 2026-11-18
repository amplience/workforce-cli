# Chaining commands, stdout & stdin

Commands are designed to compose with each other and with standard shell tools, so you rarely need to hand-write a file to move data around.

## Capturing command output

Command results are written to **stdout**, so you can save or pipe them with standard shell tools. Prompts, progress messages and errors are written to **stderr** and do not pollute captured JSON or NDJSON output.

```sh
# Save a single JSON result
workforce flows get --id <flow-id> --json > flow.json

# Save an NDJSON export (the default export format)
workforce flows export > flows.jsonl

# Save a JSON array instead
workforce flows export --format json > flows.json

# Pipe command output into another command
workforce flows get --id <flow-id> --json | jq '.label'
```

To capture progress and errors as well, redirect **stderr** separately or combine it with stdout:

```sh
# Capture the result and messages in separate files
workforce flows export > flows.jsonl 2> export.log

# Capture both streams in one file
workforce flows export > export.log 2>&1
```

## `--file` accepts a path, raw contents, or `-`

Every command that reads input data (`import` commands, `create`/`update` commands that accept `--file`) resolves the flag the same way: the value is treated as a path when it resolves to a file on disk; otherwise it's parsed directly as the file's contents. Passing `-` reads the contents from stdin instead:

```sh
# From a file on disk
workforce flows import --file ./export.jsonl --dependencies-dir ./deps --log-file ./import.log

# Passing the raw contents directly
workforce flows import --file "$(cat ./export.jsonl)" --dependencies-dir ./deps --log-file ./import.log

# Reading from stdin
cat ./export.jsonl | workforce flows import --file - --dependencies-dir ./deps --log-file ./import.log
```

This lets you pipe or paste an export inline without ever writing it to disk first.

## Chaining commands

Because `get --json`/`export` return the same shape `create`/`update`/`import` accept via `--file`, output from one command can be saved to a file (or piped), optionally edited, and fed straight into another. `--file` cannot be combined with field flags such as `--label`, so make any changes to the JSON itself:

```sh
workforce flows get --id <id> --json | jq '.label = "New label"' | workforce flows update --file -
```

This applies to every `create` and `update` command: `--file` always takes the shape `get --json` or `export` produces (for example an extension release or instance references its extension as `extension: {"id": ...}`), never a command-specific shape.

Write-only secrets are the one gap, since the API never returns them. For `webhooks create`, pass `--secret-file` (or enter it when prompted) alongside `--file` when the file has no real secret. For `webhooks update`, a secret that is missing (as in `get --json` output) or still an export placeholder leaves the current secret unchanged. Placeholders in an instance `env` are sent as-is by `extensions instances create`/`update`; see [Secrets](secrets.md).

Both commands must run against the same hub: an `update` or `delete` refuses an id that belongs to a different hub than its profile's (see [Hub ownership](hub-ownership.md)). To copy an entity to another hub, use `export` and `import` instead, or use a profile with the correct hub assigned.

## Output vs. messaging streams

Commands send their actual output (tables, JSON, NDJSON) to **stdout** and progress/errors/prompts to **stderr**, so redirecting stdout to a file never captures noise:

```sh
# Only the exported flows land in export.jsonl; progress still prints to the terminal
workforce flows export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

See [Interactive prompts](interactive-prompts.md) for commands that can ask for omitted values and how to use them in scripts.

## Why NDJSON by default

Export commands default to newline-delimited JSON (one entity per line) rather than a single JSON array (`--format json`). NDJSON can be streamed and processed line by line with tools like `jq`, `grep` or `sed` without holding the whole export in memory, and a partial file (e.g. from an interrupted export) still contains complete, parseable entities up to the point it stopped — a JSON array cut off midway is not valid JSON at all. See [Import & export](import-export.md) for the full format details.
