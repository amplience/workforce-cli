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

`workforce exports secrets list` scans every `.json`/`.jsonl` file (recursively) in a `--dir` of export files and reports every distinct placeholder found, as a table or `--json`:

```sh
workforce exports secrets list --dir ./export --json
```

`workforce exports secrets generate` does the same, but writes a stub secrets file (see below) with an empty `to` value for every placeholder found, ready to fill in:

```sh
workforce exports secrets generate --dir ./export > hubname.secrets.json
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

Anything left unreplaced afterwards is printed as a warning (naming the placeholder, never a secret) and imported as-is, except a webhook whose HMAC secret is still a placeholder or an extension instance whose `env` still contains one, which is skipped (along with anything that depends on it, such as a flow); a mapping that never matched anything is likewise warned about as unused. `--secrets-file` is optional — the warnings just give you a chance to catch a forgotten value before importing.

## Injecting secrets without saving them

The exported JSON can keep its placeholders while the real values are supplied at import time. To avoid writing a populated secrets file to disk, generate the mapping from environment variables or a secret manager using shell process substitution. The CLI receives a temporary file path, reads it, and applies the mappings before importing:

```sh
# WORKFORCE_WEBHOOK_SECRET was supplied by your environment or secret manager
workforce webhooks import \
  --file ./export.jsonl \
  --secrets-file <(jq -n \
    --arg placeholder '{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}' \
    --arg value "$WORKFORCE_WEBHOOK_SECRET" \
    '{secrets: [{from: $placeholder, to: $value}]}') \
  --log-file ./import.log \
  --force
```

Use one `--arg` pair for each secret mapping. `jq --arg` is important here because it JSON-escapes values safely, including quotes, backslashes and newlines:

```sh
workforce extensions instances import \
  --file ./instances.jsonl \
  --secrets-file <(jq -n \
    --arg extensionSecret "$EXTENSION_CLIENT_SECRET" \
    --arg webhookSecret "$WORKFORCE_WEBHOOK_SECRET" \
    '{secrets: [
      {from: "{{WORKFORCE_CLI:EXTENSIONS:My Extension:v1.0.0:Production:CLIENT_SECRET}}", to: $extensionSecret},
      {from: "{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}", to: $webhookSecret}
    ]}') \
  --log-file ./import.log \
  --force
```

Process substitution is supported by shells such as `zsh` and `bash`. In other environments, have the CI or secret-management system create a short-lived, access-restricted secrets file and remove it after the import. Do not put real secret values directly in the exported JSON, shell history, command arguments or source control.
