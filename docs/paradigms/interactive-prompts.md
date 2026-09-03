# Interactive prompts

Many `workforce` commands can be used interactively. When a supported flag is omitted, the command prompts for the value instead of requiring every option to be entered on the command line.

## Prompt types

The CLI uses several prompt types depending on the value it needs:

- **Text prompts** ask for values such as labels, descriptions, ids and JSON input.
- **Selection prompts** display a list of available choices, such as profiles, hubs, security types and HMAC options.
- **Password prompts** mask sensitive values while they are entered, including profile personal access tokens and webhook secrets.
- **Confirmation prompts** protect actions that create, update, delete, enable or disable entities. The default answer is `no`.

For example, this command prompts for the flow definition, label and description, then asks for confirmation:

```sh
workforce flows create
```

The equivalent non-interactive form supplies the values as flags and skips the confirmation:

```sh
workforce flows create \
  --label "The Label" \
  --description "The description" \
  --flow '<escaped flow JSON string>' \
  --force
```

## Omitted flags

Prompting is available across the entity commands, including many `create`, `update`, `get`, `delete`, `enable` and `disable` commands. The command reference for each topic lists the available flags and examples.

Some common interactive workflows are:

```sh
# Prompt for the profile name, token and available hub
workforce profiles add

# Prompt for the flow id, then the fields to update
workforce flows update

# Prompt for the flow id, then ask for confirmation
workforce flows delete
```

For an update, if no optional fields are supplied, the CLI prompts for each updateable field. Submit a blank answer to leave that field unchanged. Supplying one or more update flags limits the update to those fields; the id can still be prompted for when it is omitted.

Webhook secrets are entered with a masked password prompt when they are not included in the input file. Profile tokens are also entered with a masked password prompt. A profile token entered interactively is used to fetch available hubs for selection when no hub is supplied.

## Automation and `--force`

Interactive prompts are intended for terminal use. For CI, scripts and pipelines, provide every required value explicitly and use `--force` for commands that would otherwise ask for confirmation.

`--force` has two related effects:

- It skips destructive-action confirmation prompts.
- It disables value prompts. Required values that are missing then produce an error, so a command cannot continue with incomplete input.

For example:

```sh
workforce flows delete --id <flow-id> --force
workforce flows import --file ./flows.jsonl --force
```

`--force` is not a replacement for values that are normally optional. In an update, only the fields supplied as flags are sent when prompts are skipped.

## Capturing command output

Command results are written to **stdout**. Prompts, progress messages and errors are written to **stderr**. This keeps interactive questions visible without polluting JSON or NDJSON that is redirected or piped:

```sh
# The JSON result is written to flow.json; the id prompt remains visible in the terminal
workforce flows get --json > flow.json
```

You can redirect the two streams separately, or combine them when you want one log file:

```sh
# Save the command result and messages separately
workforce flows export > flows.jsonl 2> export.log

# Combine stdout and stderr in one file
workforce flows export > export.log 2>&1
```

See [Piping & stdin](piping-and-stdin.md) for combining prompts with files, stdin and pipelines.
