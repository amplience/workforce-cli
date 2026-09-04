# Substitutions

`--secrets-file` (see [Secrets](secrets.md)) replaces the placeholders an export writes for values the API never returns. `--substitutions-file` is the general-purpose equivalent for everything else that needs to change between hubs — a hostname, an environment id, and so on.

## Usage

Every import command accepts `--substitutions-file <path>`, applied to the `--file` contents (and, with `--with-dependencies`, every file under `--dependencies-dir`) before parsing, and before `--secrets-file`:

```json
{
  "substitutions": [{"from": "https://staging.example.com", "to": "https://production.example.com"}]
}
```

Like `--secrets-file`, this is a **literal, character-for-character find/replace on the raw file text**, before that text is parsed as JSON. The same rules apply: a `from` that also matches inside an unrelated value gets replaced too, and `from`/`to` must be written in the same JSON-escaped form they take inside the imported file, not the "logical" value after JSON decoding. For example, replacing a value containing a literal backslash such as `C:\path` means matching its escaped form `C:\\path` as it appears in the file — and because the substitutions file is itself JSON, each backslash you want to end up in `from`/`to` must be written twice there:

```json
{
  "substitutions": [{"from": "C:\\\\path\\\\old", "to": "C:\\\\path\\\\new"}]
}
```

When in doubt, generate `from`/`to` with `JSON.stringify()` (or an equivalent) rather than typing escapes by hand.

## Inspecting the result safely

Pass `--substitutions-output <dir>` (requires `--dry-run`) to write the substituted-but-not-secret-replaced contents to a directory instead of importing, so you can confirm the substitution step produced valid, expected output without ever writing a real secret value to disk:

```sh
workforce flows import --file ./export.jsonl --dry-run \
  --substitutions-file ./subs.json --substitutions-output ./preview
```

Anything left unreplaced afterwards is printed as a warning and imported as-is; a mapping that never matched anything is likewise warned about as unused.
