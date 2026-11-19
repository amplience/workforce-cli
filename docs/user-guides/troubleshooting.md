# Troubleshoot common problems

**Goal:** find the next safe action when a command does not do what you expect.

Examples use Bash/zsh. Start with read-only checks; do not retry an import blindly, because some changes may already have been applied.

## The command is not found

Check Node (24 or later is required) and npm's global prefix:

```sh
node --version
npm prefix -g
```

Reopen your terminal after installation. Confirm your shell's `PATH` includes the `bin` directory under that prefix and follow [local installation](getting-started.md).

## No default profile or no hub is selected

```sh
workforce profiles list
workforce profiles use --name source-hub
workforce whoami
```

Use your actual profile name. If the profile has no hub or the wrong hub:

```sh
workforce profiles set-hub --name source-hub
workforce whoami
```

The first profile you add becomes the default automatically. Before importing into another hub, select its profile with `workforce profiles use --name target-hub` and check `workforce whoami`. See [Manage profiles](manage-profiles.md).

## Authentication failed or access is denied

Check that the selected profile, hub, and personal access token are correct. Ask your administrator about expired/revoked tokens or missing hub permissions. To replace a token, [remove and re-add the local profile](manage-profiles.md#remove-an-unused-profile), then choose the default again.

Do not send your token or credentials file with a support request.

## A flow or extension cannot be found

```sh
workforce flows list
workforce extensions list
```

These commands use the default profile checked above. Copy an ID from the appropriate hub's list rather than reusing a source ID on a different hub. An empty list can simply mean that hub has no matching entities.

## Export fails because a directory is not empty

Choose a fresh `--dependencies-outdir` (flow and release exports) or `--output` directory (`hubs export`). Do not delete existing exports just to make the command succeed. If stdout was redirected, a failed export may still leave an empty or partial data file; repeat the export with a new filename and directory.

## Import skips entities or warns about secrets

Read the dry-run summary and the skipped-item report:

- Check `--file` and `--dependencies-dir` refer to the same exported bundle.
- Even without `--with-dependencies`, a flow import requires its dependency directory.
- Without `--with-dependencies`, referenced entities must already resolve on the target.
- Check labels for duplicates and verify you selected the intended target hub.
- Follow [Supply secrets](supply-secrets.md) for unresolved placeholders.
- Follow [Change values on import](change-values-on-import.md) for unused or overly broad substitutions.

Resolve the cause and preview again. Do not add `--force` to hide warnings. Inspect logs and target state after a failed real import before deciding whether to rerun or recover from a [backup](backup-and-restore.md#automatic-import-backups).

## Network, rate-limit, or unexpected errors

For connection errors, check your network/VPN and API access. For rate limiting, wait before retrying. Do not change API endpoint configuration just to reproduce an error.

For more detail, add `--verbose` to a read-only command:

```sh
workforce flows list --verbose
```

Errors are recorded in `~/.amplience/workforce/logs/error.log`. Before sharing any report, inspect it for sensitive data even when the CLI redacts known secret arguments.

Include the CLI version (`workforce --version`), the command with secrets removed, and the error message when asking for help through your normal support channel or the [issue tracker](https://github.com/amplience/workforce-cli/issues).

Reference: [Detailed troubleshooting](../troubleshooting.md), [profiles commands](../commands/profiles.md), and [flows commands](../commands/flows.md).
