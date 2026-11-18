# Install the CLI and connect to a hub

**Goal:** run a read-only command against the correct Workforce hub.

## Before you begin

To install from a local tarball, obtain a packed CLI tarball (`.tgz`) from your team, or follow [local building and packaging](../development.md#packaging) to create one.

You need:

- Node.js 24 or later, with npm. The package declares `node >= 24.0.0`.
- A Bash/zsh terminal and access to a Workforce hub.
- Your own personal access token with permission to access that hub. Ask your administrator if you do not have one.

## 1. Install the local tarball

In the directory containing the tarball, check your tools:

```sh
node --version
npm --version
```

Replace `VERSION` below with the version in your tarball's filename:

```sh
npm install -g ./workforce-cli-VERSION.tgz
workforce --version
workforce --help
```

The version command should show the installed CLI version, and help should list commands. If `workforce` is not found, reopen your terminal and retry. If it is still not found, check that npm's global binary directory (`$(npm prefix -g)/bin`) is on your shell's `PATH`.

## 2. Add a profile

A profile saves a token and hub selection on your computer. This command asks for your token using a masked prompt and lets you select an available hub:

```sh
workforce profiles add --name source-hub
workforce whoami
```

The first profile you add becomes the default automatically. If you already have profiles and want to use this one as the default, run `workforce profiles use --name source-hub` before `workforce whoami`.

Check the user, profile, and hub in the output. Stop if the hub is not the one you intended. If no hub was assigned, run:

```sh
workforce profiles set-hub --name source-hub
workforce whoami
```

Tokens are stored locally in `~/.amplience/workforce/credentials.json`. Do not share or commit that file. There is no `--token` flag: for scripted setup, use `--token-file` with a path to a file containing the token (or `-` to read it from stdin) rather than typing the token into a command.

## 3. Read the hub's flows

```sh
workforce flows list
```

The command uses your default profile; `--profile` is an optional override for a single command. You should see a table of flows, or an empty result if this hub has none. This command does not create, change, or run flows. If it fails, follow [Troubleshoot common problems](troubleshooting.md).

## Next steps

- [Manage profiles and choose a hub](manage-profiles.md)
- [Export and import flows](export-import-flows.md)
- Reference: [profiles](../commands/profiles.md), [whoami](../commands/whoami.md), [flows](../commands/flows.md)
