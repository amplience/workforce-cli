# Development

```sh
# Install
pnpm install

# Run in development mode (uses ts-node, no build required)
./bin/dev.js <COMMAND>

# Lint
pnpm lint

# Run tests
pnpm test

# Build
pnpm build
```

## Packaging

To try a production build the way it will be installed by end users, pack it into a tarball and install that globally instead of publishing:

```sh
pnpm install
pnpm build
pnpm pack
npm install -g ./workforce-cli-*.tgz
```

## Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Commit messages are linted with [commitlint](https://commitlint.js.org/).

## Import/export architecture

See [import-export-architecture.md](development/import-export-architecture.md) for a deep dive into the base command classes, importer contracts, and dependency orchestration behind the `--with-dependencies` import/export commands.

## Trigger webhooks architecture

See [trigger-webhooks-architecture.md](development/trigger-webhooks-architecture.md) for how `flows trigger webhooks` sends payloads, tracks the runs they start, persists state so it can be resumed, and keeps within rate limits. The user-facing behaviour is documented in [trigger-flows-in-bulk.md](guides/trigger-flows-in-bulk.md).
