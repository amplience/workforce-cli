# Back up and restore hub configuration

**Goal:** save a hub's exportable configuration and re-import it when needed.

**Prerequisites:** Bash/zsh, a verified `source-hub` [profile](manage-profiles.md), read access, and a fresh working directory. Restoring also requires a verified `target-hub` profile and import permissions. Start with a test destination.

An export is configuration data, not a complete service backup: it cannot recover secret values the API does not return, and it does not capture execution history or external-system state.

## 1. Export the hub

```sh
workforce profiles use --name source-hub
workforce whoami
workforce hubs export --outdir ./hub-backup
```

`hub-backup` must be empty or not yet exist. The CLI writes one file per exported entity type, normally using `.jsonl`. Add `--output json` to write arrays in `.json` files instead.

Check the reported entity/file counts and inspect the directory. Read warnings and make sure the export command succeeded before treating it as a backup.

For a subset, use the appropriate [flow](export-import-flows.md), [extension](export-import-extensions.md), or [release](export-import-extension-releases.md) recipe.

## 2. Decide what can be stored in source control

Review every exported file for confidential content and your organization's storage policy. Write-only secret values are represented by placeholders, but other fields can still contain sensitive information.

If approved, keep the reviewed export in your team's chosen backup repository. Never commit `credentials.json`, a populated secrets mapping, or unreviewed logs. Do not put these exports in the CLI source repository merely because you ran this recipe there.

## 3. Prepare restoration

Use [Manage profiles](manage-profiles.md) to set `target-hub` to the intended restore destination. It may be the original hub or a separate test hub. Select it as the default and verify it:

```sh
workforce profiles use --name target-hub
workforce whoami
```

To find missing secret values and generate a mapping:

```sh
workforce exports secrets list --dependencies ./hub-backup
workforce exports secrets generate --dependencies ./hub-backup > secrets.json
```

If placeholders exist, populate `secrets.json` as described in [Supply secrets](supply-secrets.md). If none exist, omit `--secrets-file ./secrets.json` from both following imports. Add a [substitutions file](change-values-on-import.md) to both if non-secret values need to change.

## 4. Preview and restore

```sh
workforce hubs import --dir ./hub-backup \
  --secrets-file ./secrets.json --dry-run --log-file ./restore-preview.log
```

Review the actions for every entity type. Import matches labels (global IDs for AI models) and can overwrite existing configuration. It does **not** remove entities absent from the export or guarantee an exact point-in-time rollback.

After resolving warnings, skips, and failures, apply the same import:

```sh
workforce hubs import --dir ./hub-backup \
  --secrets-file ./secrets.json --log-file ./restore.log
```

Confirm only if the destination and preview are correct. Check the summary/log and inspect affected entities in Workforce. For example:

```sh
workforce flows list
workforce extensions list
```

Check other imported types too; these two lists alone do not verify a whole hub. Retain the original export, and handle populated secrets files according to your policy.

## Automatic import backups

Real imports back up existing entities they are about to overwrite by default. The CLI prints the backup path under `~/.amplience/workforce/backups/`. Dry runs do not create these snapshots.

- Use `--backup-dir ./before-import` on a real import to choose a different, empty or not-yet-existing directory.
- Keep backups enabled while learning. `--no-backup` disables them.
- Read `manifest.json` and `journal.jsonl` to understand the run and its per-type snapshot files.
- Snapshots are not a full hub export. Newly created entities have no prior version to restore; required unchanged dependencies may not all be included.
- Secret values are still placeholders. You need the real values from your approved secret store.
- There is no dedicated restore command or automatic rollback. Re-importing snapshots is a new write, not an undo operation; it will not delete entities created by the original import.

If recovering from an unwanted import, review the journal and snapshot contents with your team first. Use the matching import command, supply any missing dependency files and secrets, and preview before writing. Do not assume pointing `hubs import` at a partial automatic backup restores everything.

Reference: [Hub commands](../commands/hubs.md) and [import/export behavior](../paradigms/import-export.md#automatic-backups).
