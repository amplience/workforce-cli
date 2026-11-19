# Change values during an import

**Goal:** change a hostname or other non-secret text while importing, without editing the original export.

**Prerequisites:** Bash/zsh, verified `source-hub` and `target-hub` [profiles](manage-profiles.md), read/import permissions, and a fresh working directory. Use a test destination.

Substitutions replace ordinary text. [Secret mappings](supply-secrets.md) replace the placeholders used for values the API cannot return. Both can be used together.

## 1. Export the configuration

This example uses extensions:

```sh
workforce profiles use --name source-hub
workforce whoami
workforce extensions export > extensions.jsonl
```

Inspect the export and identify the exact non-secret text that needs replacing. If nothing needs changing, skip substitutions rather than introducing an unused mapping.

## 2. Create the substitution file

Create `substitutions.json` in an editor. For example, when the exported file contains `https://source.example.com`, this replaces it with the destination hostname:

```json
{
  "substitutions": [
    {
      "from": "https://source.example.com",
      "to": "https://target.example.com"
    }
  ]
}
```

Use your actual source/destination text, not the example hostnames. The replacement is literal text, not a JSON-field operation: it can change every occurrence, including an unrelated value or a key. Match specific text and use JSON escaping where needed; see [Substitutions](../paradigms/substitutions.md).

## 3. Inspect the changed files

Switch the default to the destination and check the hub before continuing:

```sh
workforce profiles use --name target-hub
workforce whoami
workforce extensions import \
  --file ./extensions.jsonl --substitutions-file ./substitutions.json \
  --substitutions-output ./preview --dry-run
```

Open the files written under `preview` and check that only the intended text changed. `--substitutions-output` writes these additional files after substitutions but before secret replacement, then continues through secret replacement and normal import-action planning. It requires `--dry-run`, so no hub changes are applied. Review the proposed actions in the terminal too.

## 4. Repeat the preview with a log (optional)

The previous command already previews import actions. To repeat that preview and save an action log without writing another set of intermediate files:

```sh
workforce extensions import \
  --file ./extensions.jsonl --substitutions-file ./substitutions.json \
  --dry-run --log-file ./preview.log
```

Omitting `--substitutions-output` only skips writing the additional files; it does not enable or change the action preview. Resolve replacement warnings and check that only intended target definitions will be created or updated.

## 5. Import and verify

```sh
workforce extensions import \
  --file ./extensions.jsonl --substitutions-file ./substitutions.json \
  --log-file ./import.log
workforce extensions list
```

Confirm only after reviewing the target and preview, then inspect the affected definitions and `import.log`. For flows with dependencies, pass the same mapping with the flow recipe's `--dependencies-dir` and `--with-dependencies` flags; mappings apply to those dependency files too.

Substitutions run before secret mappings. Keep the same mapping flags on your final import as on the preview.

Reference: [Substitution behavior](../paradigms/substitutions.md), [extensions commands](../commands/extensions.md), and [import/export](../paradigms/import-export.md).
