# Secrets

Some entities hold values the Amplience API never returns — extension instance env vars marked `writeOnly` in their schema (API keys, tokens, etc.) and webhook HMAC secrets. Export commands can't include what the API doesn't give back, so they write a **placeholder** in place of the real value instead of omitting the field.

## Placeholder format

```
{{WORKFORCE_CLI:EXTENSIONS:<extension label>:<release label>:<instance label>:<field name>}}
{{WORKFORCE_CLI:WEBHOOKS:<webhook label>:SECRET}}
```

Each placeholder is scoped by every label segment it came from, not just the field name — two different instances that both have a `CLIENT_SECRET` field never produce the same placeholder, so each can be found and replaced with its own real value without ambiguity. Since labels are free-form text, any `:` they contain is escaped as `\:` so it's never mistaken for the delimiter between segments.

For example, an instance labelled "Production" of release `v1.0.0` of the "Amplience Dynamic Content" extension, with a write-only `CLIENT_SECRET` env var, exports as:

```json
{
  "env": {
    "CLIENT_ID": "my-client-id",
    "CLIENT_SECRET": "{{WORKFORCE_CLI:EXTENSIONS:Amplience Dynamic Content:v1.0.0:Production:CLIENT_SECRET}}"
  }
}
```

Fields that already have a value (not `writeOnly`, or `writeOnly` fields the API did return) are exported as-is and need no replacement.

## Finding placeholders

`workforce exports secrets list` scans an exported `--file` and/or `--dependencies` directory and reports every distinct placeholder found, as a table or `--json`:

```sh
workforce exports secrets list --file ./export.json --dependencies ./deps --json
```

`workforce exports secrets generate` does the same, but writes a stub secrets file (see below) with an empty `to` value for every placeholder found, ready to fill in:

```sh
workforce exports secrets generate --file ./export.json --dependencies ./deps > hubname.secrets.json
```

## Replacing placeholders before importing

Every import command accepts `--secrets-file <path>`, applied to the `--file` contents (and, with `--with-dependencies`, every file under `--dependencies-dir`) before parsing:

```json
{
  "secrets": [
    {
      "from": "{{WORKFORCE_CLI:EXTENSIONS:Amplience Dynamic Content:v1.0.0:Production:CLIENT_SECRET}}",
      "to": "my-real-secret"
    },
    {"from": "{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}", "to": "my-webhook-secret"}
  ]
}
```

This is a **literal, character-for-character find/replace on the raw file text**, before it's parsed as JSON — the same as a plain text find/replace, with no understanding of JSON structure. It's your responsibility to make sure every `from`/`to` pair is correct: a `from` that also happens to match inside a key name or unrelated value gets replaced too, and a `to` that isn't valid JSON-escaped text produces output that fails to parse, breaking the import. Write `from`/`to` in the same JSON-escaped form they take inside the imported file — when in doubt, generate them with `JSON.stringify()` rather than typing escapes by hand.

Anything left unreplaced afterwards is printed as a warning (naming the placeholder, never a secret) and imported as-is; a mapping that never matched anything is likewise warned about as unused. `--secrets-file` is optional — the warnings just give you a chance to catch a forgotten value before importing.
