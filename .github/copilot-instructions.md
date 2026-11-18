# Copilot Instructions — workforce-cli

`workforce-cli` is an [oclif](https://oclif.io)-based CLI for Amplience Workforce. TypeScript, ES modules, pnpm (never npm/yarn), Vitest, Node >= 24.

## Structure

- `src/commands/<topic>/<command>/<command>.command.ts` — implementation (default export). `index.ts` re-exports it (oclif only discovers `index.ts`; `*.command.*` is excluded from discovery, so `.presenter.ts`/`.service.ts` can safely co-locate).
- `<command>.service.ts` (or topic-level `<topic>.service.ts` when shared) — data-fetching/business logic. Keep commands thin.
- `src/types/` — shared types grouped by domain, imported with `import type {...}`.
- `src/base-commands/` — shared base classes (see below). `src/lib/` — cross-cutting helpers only, not per-command fetch logic.
- Never edit `dist/`. Entry points: `bin/run.js` (prod), `bin/dev.js` (dev).
- Do not regenerate the oclif manifest after adding commands — dev mode auto-discovers them.

## Base commands — always extend one of these, never `Command` from `@oclif/core` directly

- **`BaseCommand`** (`src/base-commands/base-command.ts`): centralised `catch()` error handling, `--verbose` flag, spinner helper. Deliberate `this.error()` calls render as-is; `ApiError` (from `src/lib/api-error.ts`) renders a friendly message; anything else gets a generic message + issue-tracker link. Always throw/re-throw `ApiError` from services rather than a plain `Error` so it classifies correctly. Don't wrap whole `run()` bodies in try/catch just to render errors — let them propagate.
- **`BaseCommandWithProfile`**: extends `BaseCommand`, resolves `this.profile` (`{token, hubId}`) from `--profile`/default profile during `init()`, erroring before `run()` if unresolved. Use for any command operating on the default hub. Don't call `this.parse()` yourself — read `this.flags`/`this.args`.
- **`ExportBaseCommand`** / **`ImportBaseCommand`**: add `--with-dependencies` support for entities that reference other entities (extensions, brands, webhooks, etc.). See [docs/development/import-export-architecture.md](../docs/development/import-export-architecture.md) for the full dependency-stage/id-remapping design before implementing a new export/import pair.
- **`PaginatedListCommand`**: cursor-based `list` commands (`--first/--last/--after/--before`). Implement `fetch()`/`render()` only.

## Flags, prompts, output

- Use `resolveFlagValue`/`resolveFlagFile` (not raw `this.flags.foo`) — they handle prompting (only when interactive), `required`, and file/stdin resolution consistently. `--force` only skips confirmations.
- Import prompts from `src/lib/prompts.ts` (never `@inquirer/prompts` directly) — they write to stderr so stdout stays pipeable.
- Use `this.confirm(message)` before destructive actions; always pair with a `--force` flag.
- Short flags are reserved: `-f` = `--force`, `-p` = `--profile`. Other `char`s should be avoided unless absolutely necessary.
- Commands returning data: render with `tty-table` (`createTable`), never raw `this.log` lines. Set `static enableJsonFlag = true` and `return` the data — oclif serializes it and suppresses `this.log` automatically under `--json`.
- Bulk exports: NDJSON by default, `--output json` for a single array.
- Long-running commands: use `this.spinner()` (`start`/`update`/`stop`), auto-suppressed on non-TTY.

## Testing

- Co-located `*.spec.ts`. Call `<ClassName>.run([...args])` directly (no `Config`, no `runCommand` from `@oclif/test`) — wrap in `captureOutput`.
- Prefer `expect(stdout).toMatchInlineSnapshot()` (empty parens, let Vitest fill it in) over `.to.contain(...)` for output; `.to.contain` is fine for narrow error-message checks.
- Run with `pnpm test`.

## Code conventions

- ES module imports only, `node:` prefix for built-ins, strict TypeScript.
- No `console.log` in commands — use `this.log()`/`this.warn()`/`this.error()`.
- Comments: only explain _why_, not what (e.g. non-obvious invariants, deliberate edge-case policy). Don't restate the function/type name in prose. Prefer renaming or extracting a function over adding an explanatory comment.
- Run `pnpm lint` after changes and fix any errors before finishing.

## CLI design

Follow [clig.dev](https://clig.dev): flags over positional args, human-readable output by default with `--json` for machine-readable, prompt only on TTY, never prompt under `--force`, confirm before destructive actions, output to stdout / messages to stderr, non-zero exit on failure, never read secrets from flags/env.

## Documentation

When changing user-visible CLI behavior, update affected [user guides](../docs/user-guides/README.md) and technical documentation in the same change. Check the guide index for affected workflows, follow the [guide-writing guidance](../docs/development.md#writing-user-guides), and keep examples consistent with the implementation. Regenerate command references with `pnpm build && pnpm docs:build` when needed (`docs:build` reads the compiled `dist/`, so build first); never hand-edit `docs/commands/`.

## Commits

Conventional Commits: `<type>(<scope>): <description>` (`feat`, `fix`, `chore`, `docs`, `test`, `refactor`, `ci`).

## Releases

semantic-release publishes `@amplience/workforce-cli` through the manually started `Release` workflow (approval-gated `npm-release` environment). Nothing is committed back to `main`: don't change the `0.0.0-development` version in `package.json` or edit `CHANGELOG.md`. The commit type (the PR title, as PRs are squash-merged) decides the next version. See [docs/development/releasing.md](../docs/development/releasing.md).

## Scripts

| Command        | Description                |
| -------------- | -------------------------- |
| `pnpm build`   | Clean + compile to `dist/` |
| `pnpm test`    | Run tests                  |
| `pnpm lint`    | Lint                       |
| `./bin/dev.js` | Run CLI without building   |

## Links

- Repo: https://github.com/amplience/workforce-cli · Issues: https://github.com/amplience/workforce-cli/issues
- oclif docs: https://oclif.io/docs/introduction
