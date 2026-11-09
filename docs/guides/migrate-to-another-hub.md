# Guide: migrate content to another hub

Move a flow — and everything it depends on — from one hub to another using two profiles, one for each hub.

## 1. Set up a profile for each hub

```sh
workforce profiles add --name source-hub --hub <source-hub-id>
workforce profiles add --name target-hub --hub <target-hub-id>
```

See [Profiles](../paradigms/profiles.md) for details.

## 2. Export from the source hub, with dependencies

```sh
mkdir -p export
workforce flows export --profile source-hub \
  --flow-id <flow-id> \
  --with-dependencies --dependencies-outdir ./export/deps > export/flows.jsonl
```

See [Import & export](../paradigms/import-export.md) for what ends up in `./export/deps`.

## 3. Find and prepare secrets

```sh
workforce exports secrets generate --dir ./export > secrets.json
# Fill in the "to" value for each placeholder in secrets.json with the real value for the target hub
```

See [Secrets](../paradigms/secrets.md).

## 4. Prepare substitutions, if anything else needs to change

If any values need to change between hubs beyond secrets (a hostname, an environment id), write a substitutions file — see [Substitutions](../paradigms/substitutions.md).

## 5. Dry run against the target hub

```sh
workforce flows import --profile target-hub \
  --file ./export/flows.jsonl --with-dependencies --dependencies-dir ./export/deps \
  --secrets-file ./secrets.json --dry-run --log-file ./import.log
```

Review the summary — anything left unresolved is called out as a warning and should be resolved. Re-run with `--substitutions-output` (requires `--dry-run`) first if you want to inspect the substituted file contents before secrets are applied.

## 6. Import for real

```sh
workforce flows import --profile target-hub \
  --file ./export/flows.jsonl --with-dependencies --dependencies-dir ./export/deps \
  --secrets-file ./secrets.json --log-file ./import.log
```

Existing entities this run overwrites on the target hub are backed up automatically first — see [Import & export](../paradigms/import-export.md#automatic-backups).
