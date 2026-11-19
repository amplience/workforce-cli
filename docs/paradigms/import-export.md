# Import & export

Most entity topics (`flows`, `extensions`, `custom-templates`, `tones`, `brands`, `ai-models`, `audiences`, `webhooks`, and extension `instances`/`releases`) support exporting to a file and importing it back, on the same hub or a different one.

## Exporting

### Output formats

`export` commands write **newline-delimited JSON** (NDJSON, one entity per line) to stdout by default — convenient for streaming, `grep`/`jq`-ing, and processing large exports line by line. Pass `--format json` to write a single JSON array instead:

```sh
# NDJSON (default) — one line per flow
workforce flows export > export.jsonl

# A single JSON array
workforce flows export --format json > export.json
```

`import` commands accept either format transparently — they detect whether `--file` contains a JSON array or NDJSON.

### Exporting with dependencies

Some entities reference others by id — a flow can reference extensions and their instances/releases, custom templates, brands, tones, audiences, AI models and webhooks; a brand can reference tones; a custom template can reference AI models. Since those ids are hub-specific, moving an entity between hubs means also moving what it depends on.

Pass `--with-dependencies` on an export command to write the full dependency graph of the exported entities into a directory, alongside the entities themselves (which are still written to stdout as usual):

```sh
workforce flows export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

The dependencies directory holds one file per entity type, in the same format as `--format` (`.jsonl` by default, `.json` with `--format json`):

```
<dependencies-outdir>/
  extensions.jsonl
  extension-instances.jsonl
  extension-releases.jsonl
  custom-templates.jsonl
  brands.jsonl
  tones.jsonl
  ai-models.jsonl
  audiences.jsonl
  webhooks.jsonl
```

Only entity types actually referenced produce a file; unused types are omitted, and each entity is written once even when referenced by several exported entities. The output directory must be empty or not yet exist, so an export never overwrites unrelated files. If a referenced dependency can't be found it's skipped with a warning and the export continues with what resolves.

Secret values inside dependencies are never exported as-is — see [Secrets](secrets.md).

## Importing

### Matching on import

Entities don't carry stable ids across hubs, so imports match against existing entities on the target hub by **label** (or, for AI models, by their global id — models aren't created or removed, only enabled/disabled per hub). When a match is found the entity is updated; otherwise it's created. An entity whose label appears more than once in the import file is skipped, since there's no single match to act on.

### Importing with dependencies

`flows import`, `brands import`, `custom-templates import`, `extensions instances import` and `extensions releases import` always require `--dependencies-dir <dir>`, even without `--with-dependencies` — the directory is used to look up the **label** of each dependency an entity references, so that reference can be resolved against the target hub.

Without `--with-dependencies`, dependencies are only _resolved_, never created or updated: each reference is looked up by label against the target hub's existing entities (by global id for AI models) and rewritten to the matching entity's id.

```sh
workforce flows import --file ./flows.jsonl --dependencies-dir ./deps --log-file ./import.log
```

Pass `--with-dependencies` as well to also create or update each dependency on the target hub (matched by label, or by global id for AI models) before the main entities are imported:

```sh
workforce flows import --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log
```

Either way, every hub-specific id inside the main entities is rewritten from the source hub's id to the target hub's id before they're imported. Dependencies are de-duplicated so each unique entity is resolved/imported once even when referenced by several main entities.

See [Secrets](secrets.md)/[Substitutions](substitutions.md) for preparing an export before importing it elsewhere.

### Dry runs

Import commands accept `--dry-run` to preview every planned action (per dependency, then per main entity) without making any changes. The summary reports what **would** be created, updated, reused or skipped, exactly as a real run would report what it did. You are never asked to confirm under `--dry-run` — previewing is itself the confirmation.

When importing `--with-dependencies` under `--dry-run`, entities that would be created are assigned synthetic placeholder ids so that later stages can still preview references to them — the full dependency graph is previewed, not just the first stage.

### Unresolved reference reporting

> To avoid importing broken entities, run with `--dry-run` first and resolve any warnings about unresolved dependencies, secrets, or substitutions before importing for real.

A dependency reference that can't be resolved — missing from `--dependencies-dir` entirely, or present there but with no match on the target hub (and not created, because `--with-dependencies` wasn't passed) — is never left as the source hub's raw id, since node ids are global but only valid on their own hub. Instead, the entity holding the reference is **skipped** and never created or updated, along with anything that in turn depends on it. The rest of the import carries on and the command still finishes successfully; once it's done, every entity that was skipped, in the imported file as well as in its dependencies, is listed in a table after the summary table, with the reason it was skipped. This applies to every import that resolves dependencies, including `hubs import`, where a reference is resolved against the entities imported earlier in the same run.

Each skipped entity is also reported on the terminal as it is reached, and written to the log file (`--log-file`). Its reason names each unresolved dependency (kind and id) and why it couldn't be resolved. Entities that were created, updated or matched are only written to the log file. Under `--dry-run` the same entities are reported, with the heading prefixed `[dry-run]`.

#### Checked before anything is imported

Unresolved dependencies are gathered **before any entity is created or updated**, so you can decide whether to continue:

1. Every id in the import data (`--dir`, or `--dependencies-dir` plus the imported file) is collected. A reference to an id outside that set is unresolved immediately, and so is a reference to an entity that is itself unresolved, however deep the chain. An entity that is itself skipped by its importer counts as unresolved too: a deprecated AI model (which can't be enabled or disabled), a webhook whose HMAC secret is still a placeholder, an extension instance whose `env` still contains a secret placeholder, or a flow whose `flow` property is not valid JSON. Anything that depends on one is skipped, with or without `--with-dependencies`.
2. You're told how many entities will be skipped, e.g. _"5 entities will be skipped."_, and choose one of:
   - **Display skipped entities** - shows the table of skipped entities (the same table shown after the summary), then asks again with the remaining two options.
   - **Import the remaining entities only** - continues, skipping those entities.
   - **Cancel import** - exits without importing anything (exit code 130).
3. Under `--dry-run` and `--force` there is no prompt and no table beforehand (the one after the summary lists the same entities); `--force` continues as if the second option was chosen.

Without `--with-dependencies`, dependencies are matched by label against the target hub. That matching is read-only, so it runs first and a dependency with no match there is reported in the same prompt, before the imported entities are created or updated.

A few cases can only be seen while importing, such as a dependency whose own create/update fails or whose label is ambiguous. Those entities are still skipped and are reported as they're discovered, and in the table after the summary.

An unreplaced [secret](secrets.md) or [substitution](substitutions.md) placeholder is handled differently: it's printed as a warning and the entity is still imported/created with the placeholder left as-is (except a webhook with an HMAC secret placeholder or an extension instance with a secret placeholder in its `env`, which is skipped, along with anything that depends on it), and you're asked to confirm before continuing if anything was left unresolved or unused (skipped automatically under `--dry-run`, and skippable with `--force`).

### Automatic backups

Every import command backs up, by default, the existing entities it's about to overwrite — before making any changes — so you have a record to recover from if an import goes wrong. Dry runs (`--dry-run`) and `--no-backup` skip the backup. The backup is written to `~/.amplience/workforce/backups/<profile>/<timestamp>-<command>/`, in the same per-kind layout `--dependencies-outdir` produces, plus:

- `journal.jsonl` — one line per entity created, updated, skipped or failed, in the order it happened.
- `manifest.json` — a summary of the run (profile, hub, counts, and how many entities of each kind were backed up).

Only entities that are actually **updated** are backed up (a create has nothing to restore to), plus any existing entities **reused** unchanged as dependencies. If nothing existing was overwritten, only the journal and manifest are written. After the import summary, the command prints where the backup was written:

```
Overwritten entities have been backed up to: ~/.amplience/workforce/backups/dev/2026-08-27T10-15-30-000Z-flows-import.
```

Extension-instance and webhook secrets are backed up as placeholders, never real secret values. There is no built-in restore command — reverting a run is left to you, using the per-kind snapshot files as reference. If you import a backup directory with `hubs import --dir`, the hub recorded in its `manifest.json` must match the profile's hub.

```sh
# Skip the backup entirely
workforce flows import --file ./export.jsonl --dependencies-dir ./deps --no-backup --log-file ./import.log

# Write the backup somewhere other than the default location
workforce flows import --file ./export.jsonl --dependencies-dir ./deps --backup-dir ./my-backup --log-file ./import.log
```

A failure while preparing the backup (e.g. a non-empty `--backup-dir`) aborts the import before anything is changed.
