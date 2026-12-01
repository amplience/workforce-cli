# Export and import flows

**Goal:** copy one flow, or all flows, together with the configuration they reference.

**Prerequisites:** Bash/zsh, verified `source-hub` and `target-hub` [profiles](manage-profiles.md), permission to read the source and import into a test destination, and a fresh working directory.

A flow can depend on brands, tones, extensions, releases, instances, and other configuration. Export dependencies even when you intend to reuse existing target configuration: the import needs their source labels to resolve target IDs.

## 1. Find the flow

```sh
workforce profiles use --name source-hub
workforce whoami
workforce flows list
```

Replace `FLOW_ID` below with the selected flow's ID.

## 2. Export with dependencies

```sh
workforce flows export --flow-id FLOW_ID \
  --with-dependencies --dependencies-outdir ./deps > flows.jsonl
```

The flow goes into `flows.jsonl`; referenced entities go into per-type files under `deps`. The dependency directory must be empty or not yet exist. Inspect both the flow and dependency files and resolve export warnings before importing.

To export **all flows**, omit `--flow-id FLOW_ID`. To write a JSON array instead, add `--format json` and save to `flows.json`; use that filename in later imports. Do not rerun an export into a populated dependency directory.

## 3. Prepare the destination

Imports match flows by label: an existing target flow with the same label can be updated. Dependencies are also matched, not blindly copied by source ID.

If the bundle contains secret placeholders, follow [Supply secrets](supply-secrets.md). If hostnames or other values must change, follow [Change values on import](change-values-on-import.md). Add the resulting `--secrets-file` and/or `--substitutions-file` flags to **both** commands in the next two steps.

## 4. Preview the import

Switch the default to the destination and check the hub before continuing:

```sh
workforce profiles use --name target-hub
workforce whoami
workforce flows import \
  --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps \
  --secrets-file ./flow-secrets.json \
  --substitutions-file ./flow-substitutions.json \
  --dry-run
```

This previews creating/updating dependencies as well as flows. Read the summary, warnings, and skipped-item report. Resolve missing dependencies and secret values before proceeding.

Keep `--dependencies-dir ./deps`: it is still required. In this mode dependencies are only resolved against the target, not created or updated. 

If dependencies should **already exist** on the target, omit `--with-dependencies` from this and the real import. 

## 5. Import for real

```sh
workforce flows import \
  --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps \
  --secrets-file ./flow-secrets.json \
  --substitutions-file ./flow-substitutions.json
```

Confirm only after checking the destination and preview. Existing configuration being overwritten is backed up by default; note the printed backup path. See [Backup limits and recovery](backup-and-restore.md#automatic-import-backups).

## 6. Verify

```sh
workforce flows list
```

Find the expected label, copy its **target** ID, and inspect it:

```sh
workforce flows get --id TARGET_FLOW_ID
```

Also check the target in Workforce to confirm the flow's configuration and referenced entities. Importing does not prove a flow can run successfully. Review `import.log` for skipped or failed entities even if the command completed.

For a complete cross-hub checklist, see [Move configuration to another hub](migrate-to-another-hub.md). Reference: [Import/export](../paradigms/import-export.md) and [flows commands](../commands/flows.md).

## 7 Import backups

Backups are always created during an import.  See [Backup and Restore](backup-and-restore.md#automatic-import-backups).
