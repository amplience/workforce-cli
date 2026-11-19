# Use interactive prompts

**Goal:** let the CLI ask for values rather than supplying every flag.

**Prerequisites:** an installed CLI, a token, and an interactive Bash/zsh terminal. For hub commands, first [set up a default profile](manage-profiles.md) and check the hub with `workforce whoami`.

## 1. Try a guided setup

```sh
workforce profiles add
```

Enter an unused profile name, paste your token into the masked prompt, and select a hub. Do not type secrets directly in command arguments. Verify the result:

```sh
workforce profiles list
```

If you already have the profiles you need, skip creating another one.

Your first profile becomes the default automatically; adding another leaves the default unchanged. The following commands use that default. Use `workforce profiles use` to change it, or add `--profile` to override it for one command.

## 2. Select an existing flow without changing it

List the flows and copy an ID first:

```sh
workforce flows list
```

```sh
workforce flows get
```

Paste the copied ID at the prompt. The result should describe that flow. If the hub has no flows, there is nothing to inspect; use a hub with an existing flow.

## 3. Understand prompts before editing

Commands such as `workforce flows update` can ask which flow and fields to change. In prompted updates, a blank answer leaves that field unchanged. Supplying update flags limits the update to those fields.

Create, update, and delete commands can change hub configuration. Read the final confirmation and answer **no** unless you intend to apply the change. Use Ctrl+C to cancel a prompt.

`--force` only skips confirmation prompts; in a terminal, missing values are still prompted for. `--no-input` stops all prompting, so missing required values (or an unconfirmed action) cause an error instead. Leave both out while learning; scripts must supply the required inputs explicitly and usually need `--force` to proceed without a confirmation.

Reference: [Interactive prompts](../paradigms/interactive-prompts.md), [profiles commands](../commands/profiles.md), and [flows commands](../commands/flows.md).
