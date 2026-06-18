# Workforce CLI

A CLI for [Amplience Workforce](https://github.com/amplience/workforce-cli), built with [oclif](https://oclif.io).

## Requirements

- Node.js >= 24.0.0
- [pnpm](https://pnpm.io) >= 11.0.0

## Installation

```sh
# Clone the repository
git clone https://github.com/amplience/workforce-cli.git
cd workforce-cli

# Install dependencies
pnpm install

# Build
pnpm build
```

## Usage

```sh
workforce <COMMAND>
```

## Commands

### `workforce help [COMMAND]`

Display help for `workforce` or a specific command.

```sh
workforce help [COMMAND]
```

---

### `workforce whoami`

Show the authenticated user and assigned hub for the default profile. The personal access token from the default profile is used to look up the user, and—if a hub has been assigned—the hub and its organization. Supports `--json` for machine-readable output.

```sh
workforce whoami
workforce whoami --json
```

---

### `workforce profiles`

Manage profiles that store credentials (a personal access token) for later CLI use.

Profiles are saved to `~/.amplience/workforce/credentials.json`, which is created with restrictive permissions (`0600`) because it holds a long-lived secret. Profile names must be kebab-case slugs — lowercase letters and numbers separated by single hyphens (e.g. `dev` or `staging-eu`).

### `workforce profiles add`

Add a profile. Provide the name and token as flags, or omit them to be prompted interactively (the token is masked).

```sh
# Interactive
workforce profiles add

# Non-interactive
workforce profiles add --name dev --token <personal-access-token>

# Assign a hub at creation time
workforce profiles add --name dev --token <personal-access-token> --hub <hub-id>
```

When the token is entered interactively (i.e. not passed via `--token`), you are prompted to select a hub to assign to the profile.

| Flag      | Alias | Description                            |
| --------- | ----- | -------------------------------------- |
| `--name`  | `-n`  | Name of the profile                    |
| `--token` | `-t`  | Personal access token                  |
| `--hub`   |       | ID of the hub to assign to the profile |

### `workforce profiles list`

List the names of all stored profiles. Supports `--json` for machine-readable output.

```sh
workforce profiles list
workforce profiles list --json
```

### `workforce profiles use`

Set the default profile used when commands are run. Omit `--name` to pick one from an interactive list.

```sh
# Interactive (select from list)
workforce profiles use

# Non-interactive
workforce profiles use --name dev
```

| Flag     | Alias | Description                               |
| -------- | ----- | ----------------------------------------- |
| `--name` | `-n`  | Name of the profile to use as the default |

### `workforce profiles remove`

Remove a profile. Omit `--name` to pick one from an interactive list, and pass `--force` to skip the confirmation prompt.

```sh
# Interactive (select and confirm)
workforce profiles remove

# Non-interactive
workforce profiles remove --name dev --force
```

| Flag      | Alias | Description                   |
| --------- | ----- | ----------------------------- |
| `--name`  | `-n`  | Name of the profile to remove |
| `--force` | `-f`  | Skip the confirmation prompt  |

### `workforce profiles set-hub`

Assign an Amplience hub to a profile. Omit `--name` to pick a profile from an interactive list, and omit `--hub` to fetch and select from the hubs available to that profile's token.

```sh
# Interactive (select profile, then select hub)
workforce profiles set-hub

# Select a hub interactively for a named profile
workforce profiles set-hub --name dev

# Non-interactive
workforce profiles set-hub --name dev --hub <hub-id>
```

| Flag     | Alias | Description                              |
| -------- | ----- | ---------------------------------------- |
| `--name` | `-n`  | Name of the profile to assign the hub to |
| `--hub`  |       | ID of the hub to assign to the profile   |

---

### `workforce plugins`

List installed plugins.

```sh
workforce plugins
```

## Development

```sh
# Run in development mode (uses ts-node, no build required)
./bin/dev.js <COMMAND>

# Lint
pnpm lint

# Run tests
pnpm test

# Build
pnpm build
```

### Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Commit messages are linted with [commitlint](https://commitlint.js.org/).
