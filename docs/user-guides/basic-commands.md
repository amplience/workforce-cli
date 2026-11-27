# Everyday commands quick reference

**Goal:** find the command for a common profile or flow task, with both the prompted form and the fully specified form.

**Prerequisites:** an [installed CLI](getting-started.md), Bash/zsh, and a default [profile](manage-profiles.md). Check the hub with `workforce whoami` before running anything that changes configuration.

These commands are representative, not exhaustive: run any command with `--help` to see all of its flags, or see the [command reference](../../README.md#command-topics).

## Prompted or fully specified

Most commands prompt for any value you leave out. For example, this asks for a profile name, a masked token and a hub:

```sh
workforce profiles add
```

This supplies the same values as flags. The token is read from a file (or `-` for stdin) so it never appears in the command or your shell history:

```sh
workforce profiles add --name dev --token-file ./token.txt --hub HUB_ID
```

See [Use interactive prompts](use-interactive-prompts.md) for how prompts, confirmations, `--force` and `--no-input` interact.

## Profiles

| Task | Prompted | Fully specified |
| --- | --- | --- |
| Show the default profile, user and hub | `workforce whoami` | |
| Add a profile | `workforce profiles add` | `workforce profiles add --name dev --token-file ./token.txt --hub HUB_ID` |
| Change the default profile | `workforce profiles use` | `workforce profiles use --name dev` |
| Assign a hub to a profile | `workforce profiles set-hub` | `workforce profiles set-hub --name dev --hub HUB_ID` |
| List profiles | `workforce profiles list` | |
| Remove a profile | `workforce profiles remove` | `workforce profiles remove --name dev` |

The first profile you add becomes the default. More detail: [Manage profiles](manage-profiles.md).

## Find flows and runs

| Task | Command | Notes |
| --- | --- | --- |
| List flows | `workforce flows list` | In a terminal you can page through the results. |
| List a page of flows | `workforce flows list --first 10` | `--last N` lists from the end instead. |
| List the next page | `workforce flows list --first 10 --after CURSOR` | `--after` and `--before` take a page cursor (see `pageInfo` in `--json` output), not a flow ID. |
| Get a flow | `workforce flows get --id FLOW_ID` | Shows the flow as a table. |
| Get a flow as JSON | `workforce flows get --id FLOW_ID --json > flow.json` | Saves a file you can edit and use with `create` or `update`. |
| List flow runs | `workforce runs list` | Asks which statuses to include; add `--status FAILED,ABORTED` to skip the prompt. |
| List runs of one flow | `workforce runs list --flow-id FLOW_ID --status FAILED` | Pagination flags work as for `flows list`. |
| Get a flow run | `workforce runs get --id RUN_ID` | |

## Create, update and delete a flow

These commands change the hub and ask for confirmation first. Answer **no** unless you intend the change.

| Task | Command | Notes |
| --- | --- | --- |
| Create a flow from a file | `workforce flows create --file ./new-flow.json` | The file needs `label`, `description` and `flow`. Start from `flows get --id FLOW_ID --json`, then edit it. |
| Create a flow from flags | `workforce flows create --label "The label" --description "The description" --flow ./flow-definition.json` | `--flow` takes a path to the flow definition or an escaped JSON string; omit it to create an empty flow. Cannot be combined with `--file`. |
| Update a flow from a file | `workforce flows update --file ./flow.json` | The file must include the flow's `id`. Cannot be combined with `--id`, `--label`, `--description` or `--flow`. |
| Update only the label | `workforce flows update --id FLOW_ID --label "New label"` | Only the fields you supply are changed. |
| Update several fields | `workforce flows update --id FLOW_ID --label "New label" --description "New description"` | Add `--flow` to replace the definition too. |
| Duplicate a flow | `workforce flows duplicate --id FLOW_ID --label "Copy of my flow"` | Creates a new flow on the same hub. |
| Enable or disable a flow | `workforce flows enable --id FLOW_ID` / `workforce flows disable --id FLOW_ID` | |
| Delete a flow | `workforce flows delete --id FLOW_ID` | An enabled flow is disabled before it is deleted. |

Leave out `--id` (or any other value) to be prompted for it. Add `--force` only when you have checked the hub and want to skip the confirmation.

## Export and import flows

Exports write to stdout, so redirect them to a file. The default format is NDJSON (one JSON object per line, `.jsonl`); add `--format json` for a single JSON array.

| Task | Command | Notes |
| --- | --- | --- |
| Export all flows | `workforce flows export > flows.jsonl` | Without `>` the export is printed to the terminal. |
| Export one flow | `workforce flows export --flow-id FLOW_ID > flows.jsonl` | |
| Export as a JSON array | `workforce flows export --format json > flows.json` | |
| Export with dependencies | `workforce flows export --with-dependencies --dependencies-outdir ./deps > flows.jsonl` | `./deps` must be empty or not yet exist. |
| Preview an import | `workforce flows import --file ./flows.jsonl --dependencies-dir ./deps --dry-run` | `--dependencies-dir` is always required for flow imports. |
| Import, creating or updating dependencies | `workforce flows import --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps` | |

Imports match flows **by label**, not by ID: a flow whose label already exists on the target hub is updated, otherwise a new flow is created. There is no `--replace` flag. `--force` skips the confirmation and the skipped-entity prompt; it does not change what is imported.

Always preview first. For the complete, step-by-step recipe, see [Export and import flows](export-import-flows.md).

## Confirmations and summaries

Commands that change the hub show what they are about to do and ask you to confirm. The default answer is **no**. Imports then print a summary of what was created, updated, skipped or failed, followed by details of any skipped items. Read it even when the command succeeds.

## Common flags

| Flag | Effect |
| --- | --- |
| `--help` | Lists a command's flags and examples. |
| `--profile NAME` (`-p`) | Uses another profile for one command without changing the default. Not available on `whoami`. |
| `--json` | Prints the result as JSON instead of a table. |
| `--force` (`-f`) | Skips confirmation prompts. Values you leave out are still prompted for. |
| `--no-input` | Never prompts; fails if a required value or confirmation is missing. |
| `--dry-run` | On imports, previews the changes without applying them. |
| `--verbose` | Prints the full stack trace when an unexpected error occurs. |

## Next steps

- [Save command output](save-command-output.md)
- [Export and import extensions](export-import-extensions.md) and [extension releases](export-import-extension-releases.md)
- [Command reference](../../README.md#command-topics), including extension, release and instance create/update/delete commands in [extensions](../commands/extensions.md)
