# Trigger flows in bulk

Start a flow run for every record in a file — hundreds or thousands of them — by sending each record to a webhook that triggers the flow. The command paces itself, keeps track of every record, and can pick up where it left off if it is interrupted.

**Prerequisites:** Bash/zsh, a verified default [profile](manage-profiles.md) (check it with `workforce whoami`), a flow that is started by a webhook on that hub, and permission to trigger it.

This guide uses the default profile. Most commands also accept `--profile <name>` to use another profile for one command (`whoami` and `profiles webhooks remove` do not; see [Profiles](../paradigms/profiles.md)).

> **Good to know:** this is not suitable for flows that wait for a human review, because the command waits for each run to finish before it considers the record done.

## 1. Set up the webhook in your profile

The flow needs a webhook on your hub that triggers it. If you don't have one yet, create it first (`workforce webhooks create`).

To see what's available on your hub:

```sh
workforce webhooks list
```

Then save the webhook in your profile under a short name of your choosing:

```sh
workforce profiles webhooks add --name orders --id <webhook-id>
```

- If the webhook is signed, you'll be asked for its signing secret. It's stored in your profile alongside your other credentials.
- `--limit-per-hour` sets the most requests the command will send to this webhook in an hour (default 100). Set it to match what your webhook allows.
- Run the command without flags to pick the webhook from a list.

The webhook must belong to the hub assigned to the profile. To remove a saved webhook, use `workforce profiles webhooks remove --name orders`.

## 2. Prepare your payloads

Each payload is a JSON object — the same body you'd send to the webhook if you were triggering it once. Provide them in one of two ways:

**A single `.jsonl` file** — one JSON object per line. Blank lines are ignored.

```jsonl
{"productId": "1001", "language": "en-GB"}
{"productId": "1002", "language": "en-GB"}
{"productId": "1003", "language": "fr-FR"}
```

**A folder of `.json` files** — one payload per file. Only files directly inside the folder are used, and they're sent in file name order.

A few things to know:

- A line or file that isn't a JSON object is counted as a failed payload; the rest carry on.
- Your own files are never changed, moved or deleted.
- Each payload is sent with an extra `amp:flow-cli:id` field. It's how the command tells which flow run belongs to which payload, so don't use that name for your own data.

### Create payloads from a CSV

If your data is in a spreadsheet, export it as a comma-separated CSV with a heading row, then use `workforce utils csv-to-json` to turn each row into a payload.

For example, save this as `products.csv`:

```csv
Product ID,Language
1001,en-GB
1002,en-GB
1003,fr-FR
```

Create a `mapping.json` file to map the CSV headings to the fields your webhook expects:

```json
{
  "productId": {"column": "Product ID"},
  "language": {"column": "Language"}
}
```

Generate the JSON Lines file used in the next steps:

```sh
workforce utils csv-to-json --csv ./products.csv --mapping ./mapping.json --output ./payloads.jsonl
```

This produces the three payloads shown above. JSON Lines is the default output format; values are strings unless the mapping specifies another type.

Alternatively, create a folder with one JSON file per row, named using the product ID:

```sh
workforce utils csv-to-json --csv ./products.csv --mapping ./mapping.json \
  --format json --output ./payloads --filename-column "Product ID"
```

Use an empty output folder (or a new folder), then pass `--payloads ./payloads` instead of `--payloads ./payloads.jsonl` in the following commands.

Mappings also support nested fields (such as `product.id`), numbers, booleans, arrays, constant values and defaults for empty cells. Empty cells are omitted unless a default is set. See the [CSV-to-JSON command reference](../commands/utils.md#workforce-utils-csv-to-json) for mapping examples and all options.

## 3. Try a dry run

```sh
workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --dry-run
```

This checks the webhook and your payloads and shows what would be sent, without sending anything or recording any progress. Fix anything it reports before going further.

## 4. Trigger the flows

```sh
workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --log-file ./trigger.log
```

Payloads are sent one at a time. The command:

- stays within the webhook's hourly limit, pausing when it's reached;
- backs off and tries again if the webhook says it's receiving too many requests;
- retries brief failures such as network errors a few times before giving up on a payload;
- holds off sending more while too many runs it started are still active (10 by default), so it doesn't flood the hub;
- waits for every run it started to finish before it ends.

When it's done you'll get a summary of how many were triggered, completed, failed and still running, plus where the state folder is. The command exits with an error if any payload failed, so it's safe to use in scripts.

Useful options:

| Option | What it does |
| --- | --- |
| `--max-concurrency <n>` | How many runs may be active at once (default 10). Lower it if the hub struggles; raise it if runs are quick and you want to go faster. |
| `--match-timeout <minutes>` | How long to wait for a sent webhook to show up as a flow run before counting it as failed (default 10). |
| `--log-file <path>` | Also appends a log of everything that happened to this file. Payloads and secrets are never written to it. |
| `--collect-output <name>` | Saves the output of each completed run — see [Collect the output](#7-collect-the-output-of-each-run). |
| `--collect-output-dir <path>` | Write collected output to this directory instead of the run directory. |
| `--state-dir <path>` | Keep progress somewhere other than the default location. |

Large batches can take a long time. Leave it running in a terminal you won't close, or on a machine that won't go to sleep. If you do have to stop (<kbd>Ctrl</kbd>+<kbd>C</kbd>, a lost connection, a restart), nothing is lost — see [Resume a previous run](#6-resume-a-previous-run).

## 5. Inspect the state folder

The command keeps a record of every payload so it knows what has been done. By default it lives under:

```
~/.amplience/workforce/trigger/<profile>/<webhook-name>-<hash>/
```

`<hash>` is derived from the payloads path. The summary prints the exact folder, and there is one per profile, webhook and payloads path. Inside:

| What | Contains |
| --- | --- |
| `completed` | Payloads whose flow run finished successfully. |
| `failed` | Payloads that could not be sent or whose run failed. |
| `in-progress` | Payloads that were sent but whose runs hadn't finished yet. |
| `state/` | One small file per payload with its history: when it was sent, the run it started, its status, and the error if it failed. |
| `manifest.json` | An overview of the whole run: totals, and each time the command worked on it with the settings it used. |
| `output.jsonl` or `output/` | Collected run outputs, if you asked for them. |

`completed`, `failed` and `in-progress` are `.jsonl` files for a `.jsonl` input, and folders of `.json` files for a folder input. Payloads that haven't been sent yet are not copied here; they're read from your original file when needed.

This is the quickest way to answer "what went wrong?": open `failed` to see which payloads failed, and the matching file in `state/` to see why.

## 6. Resume a previous run

Run exactly the same command again — same profile, webhook name and payloads path:

```sh
workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl
```

The command finds its earlier progress and asks whether to continue where you left off (the default answer is yes; answering no archives the earlier run and starts again). Pass `--resume` to continue without being asked, or `--restart` to start again without being asked. Then:

- payloads that already completed are never sent again;
- payloads that were still in progress are checked, and only re-sent if no run for them can be found;
- payloads that were never sent are sent.

When there's no terminal to ask (a script or scheduled job) and an earlier run is found, the command stops without sending anything: pass `--resume` to resume it, or `--restart` to start again. Neither is needed for a first run.

Good to know:

- **Failed payloads are not retried automatically.** To retry them, put the contents of `failed` into a new `.jsonl` file (or folder) and trigger that instead.
- **You can add more payloads** to a `.jsonl` file or folder and run the command again; only the new ones are sent.
- **To start over**, add `--restart`. The previous progress is archived next to the state folder (the name ends in `.archived-<timestamp>`) rather than deleted, and everything is sent again from the start.
- Moving or renaming the payloads file, or using a different profile or webhook name, counts as a new run.

## 7. Collect the output of each run

If you also want what each flow produced, pass the name of the flow action whose output you want:

```sh
workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl \
  --collect-output "Product description"
```

By default, for a `.jsonl` input the outputs are written to `output.jsonl` in the run folder inside the state folder; for a folder of `.json` files, to an `output` folder with one file per payload. Use `--collect-output-dir <path>` to write them elsewhere. Each output is tied back to the payload it came from by line number or file name, and the run it belongs to. Pass `--collect-output` more than once to collect several outputs. Only JSON output is collected; a completed run with nothing to collect is reported but isn't treated as a failure.

Outputs are kept up to date when you resume, without duplicating those already collected.

## Useful Utilities

Your source data may not be in JSON format.  This CLI provides helpers to automatically transform CSV to JSON, or JSON to CSV, with mapped properties. See [Utils commands](../commands/utils.md).

## Troubleshooting

- **"No webhooks saved in profile"** — do step 1 for the profile you're using, or pass `--profile`.
- **"Webhook … does not belong to the hub"** — the webhook is on a different hub from the profile's. Check with `workforce whoami` and `workforce webhooks list`.
- **A payload failed because no run appeared** — the hub didn't start a run within the match timeout. Check the webhook is connected to the right flow and is active, then retry those payloads, perhaps with a larger `--match-timeout`.
- **It keeps pausing** — you're reaching the hourly limit or the webhook is turning requests away. The summary shows how much time was spent paused. Check `--limit-per-hour` against what your hub allows.
- **Anything else** — see [Troubleshooting](../troubleshooting.md), and share the `--log-file` if you need to ask for help.
