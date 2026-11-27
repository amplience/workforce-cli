# Interactive prompts

`workforce` commands can be used interactively. When a supported flag is omitted, the command prompts for the value instead of requiring every option to be entered on the command line.

## Prompt types

The CLI uses several prompt types depending on the value it needs:

- **Text prompts** ask for values such as labels, descriptions, ids and JSON input.
- **Selection prompts** display a list of available choices, such as profiles, hubs, security types and HMAC options.
- **Password prompts** mask sensitive values while they are entered, including profile personal access tokens and webhook secrets.
- **Confirmation prompts** protect actions that create, update, delete, enable or disable entities. The default answer is `no`.

For example, this command prompts for the label and description, then asks for confirmation. The flow definition is not prompted for; an empty flow is created unless `--flow` is supplied:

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

## Automation, `--force` and `--no-input`

Interactive prompts are intended for terminal use. The CLI only prompts when stderr (where prompts are drawn) is an interactive terminal and `--no-input` is not set; otherwise it never prompts and fails instead.

- **Without a terminal** (CI, scripts, pipelines) a required value that is missing produces an error such as `The --id flag is required`, rather than hanging on a prompt. A command that needs confirmation errors unless `--force` is given.
- **`--no-input`** gives the same behaviour in an interactive terminal: nothing is prompted for, and missing required values (or an unconfirmed action) produce an error.
- **`--force`** only skips confirmation prompts. It works the same with or without a terminal, and in a terminal missing values are still prompted for unless `--no-input` is also set.

For CI and scripts, provide every required value explicitly and use `--force` for commands that would otherwise ask for confirmation:

```sh
workforce flows delete --id <flow-id> --force
workforce flows import --file ./flows.jsonl --force
```

To guarantee a command never waits for input, even in a terminal:

```sh
workforce flows delete --id <flow-id> --force --no-input
```

`--force` and `--no-input` are not replacements for values that are normally optional. In an update, only the fields supplied as flags are sent when prompts are skipped.

## Capturing command output

Command results are written to **stdout**. Prompts, progress messages and errors are written to **stderr**. This keeps interactive questions visible without polluting JSON or NDJSON that is redirected or piped.

See [Chaining, stdout & stdin](chaining-stdout-and-stdin.md) for combining prompts with files, stdin and pipelines.
