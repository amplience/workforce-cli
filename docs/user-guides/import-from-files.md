# Import from files, text, or stdin

**Goal:** supply an exported file to an import command using the simplest input method for your task.

**Prerequisites:** Bash/zsh and verified `source-hub` and `target-hub` [profiles](manage-profiles.md). Use a test destination, permission to import extensions, and a fresh working directory.

This example uses extensions so no dependency directory is needed. Flows and extension releases have additional requirements; use their [recipes](README.md#export-import-and-move-configuration) rather than changing just the command name.

## 1. Create an input file

```sh
workforce profiles use --name source-hub
workforce whoami
workforce extensions export > extensions.jsonl
```

Check that the command succeeded and the file contains the extensions you intend to import. Imports accept NDJSON (`.jsonl`) or a JSON array (`.json`).

## 2. Preview from a file path (recommended)

Switch the default to the destination and check the hub before continuing:

```sh
workforce profiles use --name target-hub
workforce whoami
workforce extensions import \
  --file ./extensions.jsonl --dry-run --log-file ./preview.log
```

This previews creating or updating target extensions with matching labels. Review all warnings, skipped items, and failures before continuing.

## 3. Try alternative input forms (optional)

Each of these previews reads the same data. Run only the form you need.

Pass the contents as a quoted argument:

```sh
workforce extensions import \
  --file "$(cat ./extensions.jsonl)" --dry-run --log-file ./preview.log
```

Read from stdin, using `--file -`:

```sh
cat ./extensions.jsonl | workforce extensions import \
  --file - --dry-run --log-file ./preview.log
```

The previews should report the same proposed changes. Prefer file paths for large files and to keep sensitive contents out of process arguments. File contents supplied with `-` come from stdin, not a filename literally called `-`.

## 4. Import after reviewing the preview

Use the file-path form so the terminal remains available for confirmation:

```sh
workforce extensions import \
  --file ./extensions.jsonl --log-file ./import.log
workforce extensions list
```

Only confirm if the target and proposed changes are correct. Verify the expected extensions in the target list and review the import summary/log; an import can complete while skipping items. Existing overwritten entities are backed up by default; see [Backups and recovery](backup-and-restore.md#automatic-import-backups).

Reference: [File inputs and streams](../paradigms/chaining-stdout-and-stdin.md), [import/export behavior](../paradigms/import-export.md), and [extensions commands](../commands/extensions.md).
