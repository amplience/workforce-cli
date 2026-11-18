# Save command output

**Goal:** save a flow or an export as a reusable file.

**Prerequisites:** Bash/zsh, a configured default [profile](manage-profiles.md), and an existing flow. Check the default hub with `workforce whoami`. Start in a fresh working directory.

## 1. Find the flow ID

```sh
workforce flows list
```

Copy an ID from the table. Replace `FLOW_ID` in the next commands with it.

## 2. Save a single JSON result

```sh
workforce flows get --id FLOW_ID --json > flow.json
```

Open `flow.json` in an editor. It should contain the selected flow as JSON rather than a terminal table. `>` sends the result to a file and replaces any previous contents of that file.

## 3. Save an export

```sh
workforce flows export --flow-id FLOW_ID > flows.jsonl
```

The default is NDJSON: one JSON entity per line, conventionally named `.jsonl`. For a JSON array, use:

```sh
workforce flows export --flow-id FLOW_ID --format json > flows.json
```

These files alone do not include dependency files. For an import-ready flow bundle, follow [Export and import flows](export-import-flows.md).

## 4. Keep data separate from messages

```sh
workforce flows export > all-flows.jsonl 2> export.log
```

Open the export and check `export.log` for errors or warnings. A failed command can leave an empty or partial output file: do not treat the file's existence as success.

`2>` saves stderr (messages); `>` saves stdout (data). Do not combine them in a file you intend to import.

If you have the optional [jq](https://jqlang.org/) tool installed, you can extract a field:

```sh
workforce flows get --id FLOW_ID --json | jq '.label'
```

Review exports and logs for confidential data before sharing them.

Reference: [Chaining commands, stdout and stdin](../paradigms/chaining-stdout-and-stdin.md) and [flows commands](../commands/flows.md).
