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
