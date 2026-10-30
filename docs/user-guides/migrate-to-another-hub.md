# Move configuration to another hub

**Goal:** copy a flow and its dependencies to a different hub, adapting destination-specific values.

**Prerequisites:** Bash/zsh, source read access, destination import permissions, a test destination, and a fresh working directory. [Set up and verify profiles](manage-profiles.md) named `source-hub` and `target-hub` first.

This is a copy/import, not a deletion from the source. Matching labels on the destination can be overwritten, including shared dependencies.

## 1. Check both hubs

```sh
workforce profiles use --name source-hub
workforce whoami
workforce profiles use --name target-hub
workforce whoami
```

Check the hub names and IDs are correct and different. Commands use the default profile, so switch it back to the source before exporting and to the destination before importing.

## 2. Export the selected flow

```sh
workforce profiles use --name source-hub
workforce whoami
workforce flows list
```

Replace `FLOW_ID` with the selected source flow ID:

```sh
workforce flows export --flow-id FLOW_ID \
  --with-dependencies --dependencies-outdir ./deps > flows.jsonl
```

Inspect the files and resolve export warnings. The dependency directory must be empty or not yet exist.

## 3. Prepare destination values

- Follow [Supply secrets](supply-secrets.md) to create and populate `secrets.json` if placeholders exist.
- Follow [Change values on import](change-values-on-import.md) to create `substitutions.json` if hostnames or other non-secret text must change.

The commands below show both optional mapping files. **Remove either mapping flag and its filename from both commands if that file is not needed.** Do not create empty files just to satisfy the examples.

## 4. Preview

Switch the default to the destination and check the hub before continuing:

```sh
workforce profiles use --name target-hub
workforce whoami
workforce flows import \
  --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps \
  --secrets-file ./secrets.json --substitutions-file ./substitutions.json \
  --dry-run --log-file ./preview.log
```

Review the flow and dependency actions, especially updates to existing labels. Resolve missing dependencies, unresolved placeholders, skips, and failures before applying changes.

## 5. Apply the same import

```sh
workforce flows import \
  --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps \
  --secrets-file ./secrets.json --substitutions-file ./substitutions.json \
  --log-file ./import.log
```

Confirm only after checking the target and preview. Note the automatic-backup path printed by the CLI. This is not a transaction or an automatic rollback; see [backup/recovery limits](backup-and-restore.md#automatic-import-backups).

## 6. Verify the destination

```sh
workforce flows list
```

Find the expected label and inspect its target ID:

```sh
workforce flows get --id TARGET_FLOW_ID
```

Check the dependencies and destination-specific values in Workforce. Review `import.log` for skipped/failed items; command completion does not prove every entity imported or that the flow runs successfully. Remove populated secrets files according to your handling policy.

For an entire hub's configuration instead of one flow, use the [hub backup/import recipe](backup-and-restore.md); do not assume a flow export includes unrelated configuration.

Reference: [Flows commands](../commands/flows.md), [profiles](../paradigms/profiles.md), and [import/export behavior](../paradigms/import-export.md).
