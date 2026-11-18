# Profiles

Almost every command needs a hub and a personal access token to talk to the Amplience API. Rather than passing these on every invocation, the CLI stores named **profiles** and resolves one automatically.

The token's user determines what the CLI is allowed to do — see [Permissions](permissions.md).

## Storage

Profiles are saved to `~/.amplience/workforce/credentials.json`. Profile names must be kebab-case slugs — lowercase letters and numbers separated by single hyphens (e.g. `dev` or `staging-eu`).

## The default profile

One profile is marked as the default. The first profile you add becomes the default automatically; change it with `workforce profiles use`. Commands that need credentials resolve, in order:

1. The profile named by an explicit `--profile <name>` flag, if given.
2. Otherwise, the default profile.

If neither is set, the command errors and tells you to run `workforce profiles add` or `workforce profiles use`. If the resolved profile has no hub assigned, the command errors and tells you to run `workforce profiles set-hub`.

## Managing profiles

```sh
# List stored profiles
workforce profiles list

# Change the default profile
workforce profiles use --name dev

# Reassign the hub for a profile
workforce profiles set-hub --name dev --hub <hub-id>

# Remove a profile
workforce profiles remove --name dev --force
```

Every flag can be omitted to be prompted for interactively — the token is masked as you type, and `set-hub` fetches the hubs available to the profile's token so you can pick one from a list instead of typing an id.

See [Interactive prompts](interactive-prompts.md) for the prompt types, confirmation behavior and guidance for automation.

## Overriding per-command

Every command that resolves a profile accepts `--profile <name>` to use a different one for a single invocation, without changing the default:

```sh
workforce flows list --profile staging-eu
```

This is the standard way to script the same command against several hubs (e.g. in a loop) or to run one-off commands against a hub other than your usual default.

Commands that change an existing entity by its id only change entities that belong to the profile's hub — see [Hub ownership](hub-ownership.md).
