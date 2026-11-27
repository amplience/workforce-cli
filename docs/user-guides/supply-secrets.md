# Supply secrets during an import

**Goal:** replace exported secret placeholders with values appropriate for the destination.

**Prerequisites:** Bash/zsh, a verified default [profile](manage-profiles.md) for the destination, an exported `flows.jsonl` and `deps` directory from the [flow recipe](export-import-flows.md), and access to the destination's secret values through your approved process.

Check the destination with `workforce whoami`. If needed, use `workforce profiles use --name target-hub` to select the destination, then check again. Keep that default selected for the preview, import, and verification below.

The API does not return some values, such as write-only extension-instance fields and webhook HMAC secrets. Their exports use placeholders, not recoverable secret values.

## Webhook secret files

The webhook `--secret-file` flag is different from the import `--secrets-file` flag: it reads the signing secret directly from a **plain-text file**, not a JSON mapping file. Put only the secret value in the file. One final newline (LF or CRLF) is removed; other characters, including spaces, are preserved.

For example, write a secret provided by your environment to `secret.txt`, then use it when creating a webhook:

```sh
printf '%s' "$WEBHOOK_SECRET" > ./secret.txt
workforce webhooks create --file ./webhook.json --secret-file ./secret.txt
```

Treat `secret.txt` as confidential: do not commit it or put the secret in command arguments or shell history. Protect and remove the file according to your organization's handling policy.

## 1. Find placeholders

```sh
workforce utils secrets list --dir ./deps
```

`--dir` scans every `.json`/`.jsonl` file in the directory, recursively. Placeholders are only written for extension instances and webhooks, which a flow export places in the dependency directory, so scanning `./deps` is enough. The table lists the placeholders found. If there are none, a secrets file is not needed for this bundle.

## 2. Generate a mapping file

```sh
workforce utils secrets generate --dir ./deps > secrets.json
```

Open `secrets.json` in an editor. The generated structure has a `secrets` array with `from` and `to` for each placeholder. Keep every generated `from` unchanged and fill each `to` with the correct destination value.

Treat the populated file as confidential. Do not commit it, paste it into chat, or put real values in command arguments.

Replacement happens on the **raw export text before JSON parsing**, so there are two escaping layers:

1. Encode the secret as JSON string contents, without the surrounding quotes. A quote becomes `\"`, a backslash becomes `\\`, and a newline becomes `\n`.
2. Encode that replacement text again as the `to` string in `secrets.json`. Its backslashes must be escaped for the mapping file's own JSON.

For example, this fictitious secret contains a quote, a backslash, and a newline:

```text
demo"key\path
end
```

Its replacement text is `demo\"key\\path\nend`. The mapping file must therefore contain:

```json
{
  "secrets": [
    {
      "from": "{{WORKFORCE_CLI:WEBHOOKS:Example webhook:SECRET}}",
      "to": "demo\\\"key\\\\path\\nend"
    }
  ]
}
```

Use your generated `from`, not this example placeholder. Merely making the mapping file valid JSON is not enough: missing the first escaping layer can break the exported JSON or change the secret's value. When generating mappings programmatically, use `JSON.stringify(secret).slice(1, -1)` as the replacement text, then serialize the mapping object with `JSON.stringify()` for the second layer. See [Secrets](../paradigms/secrets.md) for the literal replacement rules and more advanced secret-manager workflows.

## 3. Preview with the mapping

```sh
workforce flows import \
  --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps \
  --secrets-file ./secrets.json --dry-run --log-file ./preview.log
```

Resolve any unresolved-placeholder or unused-mapping warnings. Empty or incorrect secret values are not proof of working credentials; the preview does not validate the secret with the external system.

## 4. Apply and verify

```sh
workforce flows import \
  --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps \
  --secrets-file ./secrets.json --log-file ./import.log
workforce flows list
```

Check the destination before confirming. Review all counts and warnings and check the imported configuration in Workforce. Do not ignore unresolved-placeholder warnings: an extension instance or webhook that still contains a placeholder is skipped, along with anything that depends on it (such as the flow), and a placeholder anywhere else is imported as literal text.

After use, remove the populated mapping file according to your organization's handling policy. Keep the placeholder-based export only if its other data is safe to retain. Backups cannot recover the original write-only secret values.

For a standalone webhook export, write the export into its own directory (for example `mkdir webhooks-export && workforce webhooks export > webhooks-export/webhooks.jsonl`), run the same list/generate commands with `--dir ./webhooks-export`, then supply the mapping to `workforce webhooks import`. See the [webhooks reference](../commands/webhooks.md) for its flags.

Reference: [Secrets commands](../commands/utils.md), [secret behavior](../paradigms/secrets.md), and [cross-hub migration](migrate-to-another-hub.md).
