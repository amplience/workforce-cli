# Manage profiles and choose a hub

**Goal:** select the right credentials and hub before running commands.

**Prerequisites:** [install the CLI](getting-started.md), obtain tokens for the hubs you need, and use Bash/zsh.

## 1. Create a profile for each hub

Skip any profile that already exists. Each command prompts for a masked token and a hub:

```sh
workforce profiles add --name source-hub
workforce profiles add --name target-hub
workforce profiles list
```

Choose different hubs when preparing a transfer. Names use lowercase letters, numbers, and single hyphens, such as `source-hub`.

The first profile you add becomes the default automatically. Adding another profile does not change it. Commands use the default unless you supply the optional `--profile` override.

## 2. Check both selections

`whoami` checks the **default** profile; it does not accept `--profile`. Select each profile and inspect the user and hub:

```sh
workforce profiles use --name source-hub
workforce whoami
workforce profiles use --name target-hub
workforce whoami
```

If a profile has the wrong hub, select the correct one and check again:

```sh
workforce profiles set-hub --name target-hub
workforce whoami
```

Switching the default changes which hub later commands use. Cross-hub recipes switch and verify the default before exporting or importing.

## 3. Run commands with the default profile

With the desired default selected, no profile flag is needed:

```sh
workforce flows list
```

The optional `--profile` flag overrides the default for one command, but these guides use the default throughout. To work with another hub, switch the default and verify it:

```sh
workforce profiles use --name source-hub
workforce whoami
workforce flows list
```

## Remove an unused profile

```sh
workforce profiles remove --name target-hub
```

Read and confirm the prompt only if you intend to remove the locally stored credentials. This does not delete the hub or revoke the token. If you need the profile again, add it again. To replace a token, remove and re-add the profile, then select its default explicitly if needed.

Do not share `~/.amplience/workforce/credentials.json`. See [Profiles](../paradigms/profiles.md) and the [profiles command reference](../commands/profiles.md).
