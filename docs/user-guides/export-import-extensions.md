# Export and import extensions

**Goal:** copy extension definitions from one hub to another.

**Prerequisites:** Bash/zsh, verified `source-hub` and `target-hub` [profiles](manage-profiles.md), read/import permissions, a test destination, and a fresh working directory.

This recipe copies **definitions**, not releases or installed instances. For releases, follow [Export and import extension releases](export-import-extension-releases.md). A [flow export with dependencies](export-import-flows.md) can include the releases and instances that a flow uses.

## 1. Export definitions

```sh
workforce profiles use --name source-hub
workforce whoami
workforce extensions export > extensions.jsonl
```

Check that the command succeeded and inspect `extensions.jsonl`. By default this exports all extension definitions on the source hub.

For a JSON array instead, use `--format json > extensions.json` and change the input filename in subsequent commands.

## 2. Preview target changes

Switch the default to the destination and check the hub before continuing:

```sh
workforce profiles use --name target-hub
workforce whoami
workforce extensions import \
  --file ./extensions.jsonl --dry-run --log-file ./preview.log
```

Existing definitions with matching labels can be updated; otherwise definitions are created. Check the target hub and all proposed actions, warnings, skips, and failures.

If values need to change, prepare [substitutions](change-values-on-import.md) and pass `--substitutions-file ./substitutions.json` to both the preview and real import.

## 3. Apply the import

```sh
workforce extensions import \
  --file ./extensions.jsonl --log-file ./import.log
```

Confirm only if the preview is correct. Keep the printed automatic-backup path for existing definitions that were overwritten.

## 4. Verify

```sh
workforce extensions list
```

Compare expected labels and review `import.log`. To inspect one definition, copy its target ID and replace `TARGET_EXTENSION_ID`:

```sh
workforce extensions get --id TARGET_EXTENSION_ID
```

See [Backups and recovery](backup-and-restore.md#automatic-import-backups), [import/export behavior](../paradigms/import-export.md), and the [extensions command reference](../commands/extensions.md).
