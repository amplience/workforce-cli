# Import & export

Most entity topics (`flows`, `extensions`, `custom-templates`, `tones`, `brands`, `ai-models`, `audiences`, `webhooks`, and extension `instances`/`releases`) support exporting to a file and importing it back, on the same hub or a different one.

## Exporting

### Output formats

`export` commands write **newline-delimited JSON** (NDJSON, one entity per line) to stdout by default — convenient for streaming, `grep`/`jq`-ing, and processing large exports line by line. Pass `--output json` to write a single JSON array instead:

```sh
# NDJSON (default) — one line per flow
workforce flows export > export.jsonl

# A single JSON array
workforce flows export --output json > export.json
```

`import` commands accept either format transparently — they detect whether `--file` contains a JSON array or NDJSON.

### Exporting with dependencies

Some entities reference others by id — a flow can reference extensions and their instances/releases, custom templates, brands, tones, audiences, AI models and webhooks; a brand can reference tones; a custom template can reference AI models. Since those ids are hub-specific, moving an entity between hubs means also moving what it depends on.

Pass `--with-dependencies` on an export command to write the full dependency graph of the exported entities into a directory, alongside the entities themselves (which are still written to stdout as usual):

```sh
workforce flows export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

The dependencies directory holds one file per entity type, in the same format as `--output` (`.jsonl` by default, `.json` with `--output json`):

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

Pass `--with-dependencies` together with `--dependencies-dir <dir>` on the matching import command to import a dependency folder alongside the main entities:

```sh
workforce flows import --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log
```

Each dependency type is imported first (matched by label, as above), then every hub-specific id inside the main entities is rewritten from the source hub's id to the target hub's id before they're imported. Dependencies are de-duplicated so each unique entity is imported once even when referenced by several main entities. A referenced dependency missing from the folder is left unresolved with a warning, and the main entity is still imported.

See [Secrets](secrets.md)/[Substitutions](substitutions.md) for preparing an export before importing it elsewhere.

### Dry runs

Import commands accept `--dry-run` to preview every planned action (per dependency, then per main entity) without making any changes. The summary reports what **would** be created, updated, reused or skipped, exactly as a real run would report what it did. You are never asked to confirm under `--dry-run` — previewing is itself the confirmation.

When importing `--with-dependencies` under `--dry-run`, entities that would be created are assigned synthetic placeholder ids so that later stages can still preview references to them — the full dependency graph is previewed, not just the first stage.

### Unresolved reference reporting

> To avoid importing broken entities, run with `--dry-run` first and resolve any warnings about unresolved dependencies, secrets, or substitutions before importing for real.

Anything an import can't resolve — a missing dependency, an unreplaced [secret](secrets.md) or [substitution](substitutions.md) placeholder — is never a silent failure. It's printed as a warning and the entity is still imported/created with the unresolved value left as-is, so you can find and fix it afterwards rather than have the whole run abort partway through. When importing `--with-dependencies`, you're additionally asked to confirm before continuing if anything was left unresolved or unused (skipped automatically under `--dry-run`, and skippable with `--force`).

### Automatic backups

Every import command backs up, by default, the existing entities it's about to overwrite — before making any changes — so a bad import can be undone. The backup is written to `~/.amplience/workforce/backups/<profile>/<timestamp>-<command>/`, in the same per-kind layout `--dependencies-outdir` produces, plus:

- `journal.jsonl` — one line per entity created, updated, skipped or failed, in the order it happened.
- `manifest.json` — a summary of the run (profile, hub, counts, and how many entities of each kind were backed up).

Only entities that are actually **updated** are backed up (a create has nothing to restore to), plus any existing entities **reused** unchanged as dependencies. If nothing existing was overwritten, only the journal and manifest are written. After the import summary, the command prints where the backup was written:

```
Overwritten entities have been backed up to: ~/.amplience/workforce/backups/dev/2026-08-27T10-15-30-000Z-flows-import.
```

Extension-instance and webhook secrets are backed up as placeholders, never real secret values. There is no built-in restore command — reverting a run is left to you, using the per-kind snapshot files as reference.

```sh
# Skip the backup entirely
workforce flows import --file ./export.jsonl --no-backup --log-file ./import.log

# Write the backup somewhere other than the default location
workforce flows import --file ./export.jsonl --backup-dir ./my-backup --log-file ./import.log
```

A failure while preparing the backup (e.g. a non-empty `--backup-dir`) aborts the import before anything is changed.
