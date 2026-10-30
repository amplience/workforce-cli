# Export and import extension releases

**Goal:** copy extension releases and their parent extension definitions.

**Prerequisites:** Bash/zsh, verified `source-hub` and `target-hub` [profiles](manage-profiles.md), read/import permissions, a test destination, and a fresh working directory.

Releases belong to extensions. They are matched on the target by the parent extension and release label. Installed instances are separate and are not included by this recipe.

## 1. Export releases and their dependencies

```sh
workforce profiles use --name source-hub
workforce whoami
workforce extensions releases export \
  --with-dependencies --dependencies-outdir ./deps > releases.jsonl
```

This exports all releases on the source hub, not just one extension's releases. Inspect the file before proceeding. `deps` contains their parent extension definitions; it must be empty or not yet exist before export.

## 2. Preview the import

Switch the default to the destination and check the hub before continuing:

```sh
workforce profiles use --name target-hub
workforce whoami
workforce extensions releases import \
  --file ./releases.jsonl --with-dependencies --dependencies-dir ./deps \
  --dry-run --log-file ./preview.log
```

Check both release actions and extension-definition actions. Existing matching entities can be updated. Resolve all warnings, skips, and failures before writing.

To reuse existing target definitions without updating them, omit `--with-dependencies` from the preview and real import, but keep `--dependencies-dir ./deps`. The parent extension labels must already resolve on the target.

## 3. Import for real

```sh
workforce extensions releases import \
  --file ./releases.jsonl --with-dependencies --dependencies-dir ./deps \
  --log-file ./import.log
```

Confirm only after reviewing the preview. Note the backup path printed for existing overwritten entities.

## 4. Verify releases on the target

```sh
workforce extensions list
```

Copy a target extension ID, replace `TARGET_EXTENSION_ID`, and inspect its releases:

```sh
workforce extensions releases list --extension-id TARGET_EXTENSION_ID
```

Check expected release labels for each affected extension and review `import.log`. Importing releases does not configure installed instances or their secrets.

Reference: [Extensions commands](../commands/extensions.md), [import/export behavior](../paradigms/import-export.md), and [backup/recovery limits](backup-and-restore.md#automatic-import-backups).
