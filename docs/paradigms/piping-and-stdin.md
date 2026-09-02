# Piping & stdin

Commands are designed to compose with each other and with standard shell tools, so you rarely need to hand-write a file to move data around.

## `--file` accepts a path, raw contents, or `-`

Every command that reads input data (`import` commands, `create`/`update` commands that accept `--file`) resolves the flag the same way: the value is treated as a path when it resolves to a file on disk; otherwise it's parsed directly as the file's contents. Passing `-` reads the contents from stdin instead:

```sh
# From a file on disk
workforce flows import --file ./export.jsonl --log-file ./import.log

# Passing the raw contents directly
workforce flows import --file "$(cat ./export.jsonl)" --log-file ./import.log

# Reading from stdin
cat ./export.jsonl | workforce flows import --file - --log-file ./import.log
```

This lets you pipe or paste an export inline without ever writing it to disk first.

## Chaining commands

Because `get --json`/`export` return the same shape `create`/`update`/`import` accept via `--file`, output from one command can be saved to a file (or piped) and fed straight into another:

```sh
workforce flows get --id <id> --json | workforce flows update --file - --label "New label"
```

## Output vs. messaging streams

Commands send their actual output (tables, JSON, NDJSON) to **stdout** and progress/errors/prompts to **stderr**, so redirecting stdout to a file never captures noise:

```sh
# Only the exported flows land in export.jsonl; progress still prints to the terminal
workforce flows export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

## Why NDJSON by default

Export commands default to newline-delimited JSON (one entity per line) rather than a single JSON array (`--output json`). NDJSON can be streamed and processed line by line with tools like `jq`, `grep` or `sed` without holding the whole export in memory, and a partial file (e.g. from an interrupted export) still contains complete, parseable entities up to the point it stopped — a JSON array cut off midway is not valid JSON at all. See [Import & export](import-export.md) for the full format details.
