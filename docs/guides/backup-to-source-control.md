# Guide: back up a hub to source control

Export every entity type on a hub and commit the result, so you have a versioned, restorable snapshot of the hub's configuration.

## 1. Export the whole hub in one command

`workforce hubs export` fetches every entity on the hub and writes one file per type into a directory, in the same layout the individual `export` commands and `import --with-dependencies` use:

```sh
workforce hubs export --outdir backup
```

The directory must be empty or not yet exist. Pass `--output json` to write JSON arrays instead of NDJSON. This is the recommended way to capture a full backup; the sections below cover exporting individual entity types when you only need part of the hub.

## 2. Export each entity type individually (optional)

```sh
mkdir -p backup
workforce ai-models export > backup/ai-models.jsonl
workforce audiences export > backup/audiences.jsonl
workforce brands export --with-dependencies --dependencies-outdir backup/brands-deps > backup/brands.jsonl
workforce custom-templates export --with-dependencies --dependencies-outdir backup/custom-templates-deps > backup/custom-templates.jsonl
workforce extensions export > backup/extensions.jsonl
workforce extensions releases export --extension-id <id> > backup/extension-releases.jsonl
workforce extensions instances export > backup/extension-instances.jsonl
workforce tones export > backup/tones.jsonl
workforce webhooks export > backup/webhooks.jsonl
```

## 3. Export flows with their full dependency graph

Flows reference most other entity types, so exporting them `--with-dependencies` captures everything a flow needs in one place — useful as the primary backup even if you also export other entities individually for direct access:

```sh
workforce flows export --with-dependencies --dependencies-outdir backup/flows-deps > backup/flows.jsonl
```

## 4. Recommended repo layout

The `hubs export` directory holds one file per entity type:

```
backup/
  ai-models.jsonl
  audiences.jsonl
  brands.jsonl
  custom-templates.jsonl
  extensions.jsonl
  extension-instances.jsonl
  extension-releases.jsonl
  flows.jsonl
  tones.jsonl
  webhooks.jsonl
```

## 5. What's safe to commit

Exported files never contain real secret values — write-only extension-instance env vars and webhook HMAC secrets are replaced with `{{WORKFORCE_CLI:...}}` placeholders (see [Secrets](../paradigms/secrets.md)). The exported files themselves are safe to commit as-is; **never** commit a populated `--secrets-file`, since that maps placeholders back to real values.

## 6. Restoring

`workforce hubs import --dir backup` restores an entire `hubs export` directory in one command, creating or updating entities by matching on label, in dependency order — use `--dry-run` first to preview the changes and a `--secrets-file` to supply the real secret values (see [Secrets](../paradigms/secrets.md)):

```sh
workforce hubs import --dir backup --log-file restore.log --dry-run
```

To restore only a subset (e.g. just flows and what they reference), import the matching `import` command instead (see [Import & export](../paradigms/import-export.md)). Because a `hubs export` directory is in the standard dependency layout, this also works:

```sh
workforce flows import --file backup/flows.jsonl --with-dependencies --dependencies-dir backup --log-file restore.log --dry-run
```
