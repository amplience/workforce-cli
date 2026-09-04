# Guide: back up a hub to source control

Export every entity type on a hub and commit the result, so you have a versioned, restorable snapshot of the hub's configuration.

## 1. Export each entity type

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

## 2. Export flows with their full dependency graph

Flows reference most other entity types, so exporting them `--with-dependencies` captures everything a flow needs in one place — useful as the primary backup even if you also export other entities individually for direct access:

```sh
workforce flows export --with-dependencies --dependencies-outdir backup/flows-deps > backup/flows.jsonl
```

## 3. Recommended repo layout

```
backup/
  flows.jsonl
  flows-deps/
    extensions.jsonl
    extension-instances.jsonl
    extension-releases.jsonl
    custom-templates.jsonl
    brands.jsonl
    tones.jsonl
    ai-models.jsonl
    audiences.jsonl
    webhooks.jsonl
  ai-models.jsonl
  audiences.jsonl
  ...
```

## 4. What's safe to commit

Exported files never contain real secret values — write-only extension-instance env vars and webhook HMAC secrets are replaced with `{{WORKFORCE_CLI:...}}` placeholders (see [Secrets](../paradigms/secrets.md)). The exported files themselves are safe to commit as-is; **never** commit a populated `--secrets-file`, since that maps placeholders back to real values.

## 5. Restoring

There's no single "restore" command — import the files back with the matching `import` command (see [Import & export](../paradigms/import-export.md)), using `--dry-run` first to preview the changes and a `--secrets-file` to supply the real secret values (see [Secrets](../paradigms/secrets.md)).
