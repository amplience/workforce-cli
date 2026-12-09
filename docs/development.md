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

# Run end-to-end tests (builds first)
pnpm test:e2e
```

## End-to-end tests

End-to-end tests live in `e2e/*.e2e.ts` and are separate from `pnpm test`. They use [`@microsoft/tui-test`](https://github.com/microsoft/tui-test) to run the built CLI (`bin/run.js`) in a real pseudo-terminal and assert on what is visible on screen. Each test points `HOME` at a temporary directory containing a throwaway credentials file and sets `GRAPHQL_ENDPOINT` to a local fake API (see `e2e/support/fake-environment.ts`), so they never touch your real profiles or the Amplience API.

### QA scripts

Manual QA scripts are markdown files in `e2e/qa/`. An agent with the `qa-runner` skill (`.agents/skills/qa-runner/SKILL.md`) executes them with the `tui-test` CLI while you watch (`tui-test monitor --session qa-<name>`), records each scenario to `.tui-test/recordings/` (MP4, needs `ffmpeg`; git-ignored), and then generates the matching e2e test from exactly the steps it ran. `pnpm e2e:env` starts the same fake API for manual `tui-test` sessions and prints the `--env` values to use.

## Packaging

To try a production build the way it will be installed by end users, pack it into a tarball and install that globally instead of publishing:

```sh
pnpm install
pnpm build
pnpm pack
npm install -g ./amplience-workforce-cli-*.tgz
```

## Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Commit messages are linted with [commitlint](https://commitlint.js.org/). The commit type decides the next version when releasing, and pull requests are squash-merged so the pull request title must follow the convention too. See [releasing.md](development/releasing.md).

## Releasing

Releases are published to npm with semantic-release through a manually started, approval-gated workflow. See [releasing.md](development/releasing.md) for how to cut a release, preview the next version and roll back.

## Import/export architecture

See [import-export-architecture.md](development/import-export-architecture.md) for a deep dive into the base command classes, importer contracts, and dependency orchestration behind the `--with-dependencies` import/export commands.

## Trigger webhooks architecture

See [trigger-webhooks-architecture.md](development/trigger-webhooks-architecture.md) for how `flows trigger webhooks` sends payloads, tracks the runs they start, persists state so it can be resumed, and keeps within rate limits. The user-facing behaviour is documented in [trigger-flows-in-bulk.md](user-guides/trigger-flows-in-bulk.md).

## Writing user guides

[User guides and recipes](user-guides/README.md) explain tasks, not implementation details. When changing user-visible behavior, update affected guides alongside the code. Keep shared explanations in [paradigms](paradigms/) and link to them; command references in [commands](commands/) are generated with `pnpm build && pnpm docs:build`, not hand-edited. `docs:build` reads the compiled `dist/` output, so always build first; otherwise the references describe whatever was last built, which may be another branch.

Keep each guide small and self-contained:

- State the goal, prerequisites, shell, and expected result.
- Explain placeholders and required files before the commands that use them.
- Use numbered steps, copyable commands, consistent filenames, and fictitious data.
- Use the default profile in guide examples. For transfers, switch it with `workforce profiles use` and verify the hub with `workforce whoami` before exporting or importing. Show supported dry runs before writes and explain warnings, overwrite behavior, and recovery limits.
- Include a way to verify the result and links to the relevant concepts and command reference.
- Make videos optional: no required step should exist only in a recording.

Keep local tarball installation instructions available. Check examples against command definitions and existing tests, and check that rendered Markdown and links work in your pull request. Do not execute live writes solely to check documentation without explicit authorization.
