# User guides and recipes

Use these guides to complete everyday tasks with the Workforce CLI. They explain what to run, what to expect, and how to check the result, without requiring knowledge of the implementation.

These guides cover installation and everyday CLI workflows. They replace the previous Confluence user guides; videos may supplement the written steps but are not required.

## Start here

1. [Install the CLI and connect to a hub](getting-started.md).
2. [Manage profiles and choose a hub](manage-profiles.md).
3. [Use interactive prompts](use-interactive-prompts.md).
4. [Everyday commands quick reference](basic-commands.md).

## Work with files

- [Save command output](save-command-output.md)
- [Import from files, text, or stdin](import-from-files.md)

## Export, import, and move configuration

- [Export and import flows](export-import-flows.md) - one flow or all flows, with or without importing dependencies
- [Export and import extensions](export-import-extensions.md)
- [Export and import extension releases](export-import-extension-releases.md)
- [Move configuration to another hub](migrate-to-another-hub.md) - combines profiles, dependencies, secrets, and substitutions
- [Supply secrets during an import](supply-secrets.md)
- [Change values during an import](change-values-on-import.md)

## Bulk actions

- [Trigger flows in bulk](trigger-flows-in-bulk.md)

## Backups and help

- [Back up and restore hub configuration](backup-and-restore.md)
- [Troubleshoot common problems](troubleshooting.md)

## Before copying commands

- Examples use **Bash or zsh**, such as a macOS terminal. They are not PowerShell instructions; multiline `\`, command substitution, and file commands may need adaptation on Windows.
- Replace values such as `FLOW_ID` and `VERSION` with your own values before running a command. Never put a real token or secret directly in a command.
- Commands use your default profile automatically. The first profile you add becomes the default; `workforce profiles use` changes it. `--profile` optionally overrides it for one command.
- Cross-hub recipes switch the default between `source-hub` and `target-hub` using `workforce profiles use`, then verify it with `workforce whoami`. Keep the destination selected through preview, import, and verification. Choose a test destination first; an import can update existing configuration with matching labels.
- Run each recipe in a fresh working directory. Reusing an export filename with `>` replaces that file; dependency export directories must be empty or not yet exist.
- A dry run previews hub changes but still contacts the API and may write local logs or preview files. Read warnings and skipped-item reports before proceeding.
- Never commit credentials or populated secrets files. Review exports and logs for confidential data and obtain any required approval before storing them in source control.

## Technical reference

For detailed behavior, use the [principles of operation](../../README.md#principles-of-operation), [command reference](../../README.md#command-topics), and [development documentation](../development.md). To suggest a correction, use the repository's normal contribution workflow; [guide-writing guidance](../development.md#writing-user-guides) explains the intended style.
