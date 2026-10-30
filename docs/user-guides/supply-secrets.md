# Supply secrets during an import

**Goal:** replace exported secret placeholders with values appropriate for the destination.

**Prerequisites:** Bash/zsh, a verified default [profile](manage-profiles.md) for the destination, an exported `flows.jsonl` and `deps` directory from the [flow recipe](export-import-flows.md), and access to the destination's secret values through your approved process.

Check the destination with `workforce whoami`. If needed, use `workforce profiles use --name target-hub` to select the destination, then check again. Keep that default selected for the preview, import, and verification below.

The API does not return some values, such as write-only extension-instance fields and webhook HMAC secrets. Their exports use placeholders, not recoverable secret values.

## 1. Find placeholders

```sh
workforce exports secrets list --file ./flows.jsonl --dependencies ./deps
```

The table lists the placeholders found in the flow and dependency files. If there are none, a secrets file is not needed for this bundle.

## 2. Generate a mapping file

```sh
workforce exports secrets generate \
  --file ./flows.jsonl --dependencies ./deps > secrets.json
```

Open `secrets.json` in an editor. The generated structure has a `secrets` array with `from` and `to` for each placeholder. Keep every generated `from` unchanged and fill each `to` with the correct destination value.

Treat the populated file as confidential. Do not commit it, paste it into chat, or put real values in command arguments. Keep JSON valid: quotes, backslashes, and newlines in values require JSON escaping. See [Secrets](../paradigms/secrets.md) for the literal replacement rules and more advanced secret-manager workflows.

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

Check the destination before confirming. Review all counts and warnings and check the imported configuration in Workforce. A remaining placeholder may be imported as text rather than blocking the import, so do not ignore the warning.

After use, remove the populated mapping file according to your organization's handling policy. Keep the placeholder-based export only if its other data is safe to retain. Backups cannot recover the original write-only secret values.

For a standalone webhook export, use the same list/generate approach with its exported file (omit `--dependencies` if there is no directory), then supply the mapping to `workforce webhooks import`. See the [webhooks reference](../commands/webhooks.md) for its flags.

Reference: [Secrets commands](../commands/exports.md), [secret behavior](../paradigms/secrets.md), and [cross-hub migration](migrate-to-another-hub.md).
