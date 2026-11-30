If you feel that any customisations are useful to the Amplience ecosystem, we
welcome contribution. These can range from new commands and capabilities to
typos and bug fixes.

By taking part in this project you agree to follow our
[Code of Conduct](CODE_OF_CONDUCT.md). To report a security vulnerability, follow
the [Security policy](SECURITY.md) instead of opening a public issue.

## Instructions

These steps will guide you through contributing to this project:

### Forking

- Fork the repo
- Clone it and install dependencies (requires Node >= 24 and [pnpm](https://pnpm.io)):

```sh
pnpm install
```

See
[docs/development.md](docs/development.md) for more detail, including packaging
and architecture notes.

### Committing

Make and commit your changes. Make sure the commands `pnpm lint`, `pnpm test`
and `pnpm build` are all working.

When adding or changing commands, follow the conventions in
[.github/copilot-instructions.md](.github/copilot-instructions.md): extend one of
the base commands in `src/base-commands/`, keep commands thin by putting
data-fetching in a co-located service, and add co-located `*.spec.ts` tests.

Commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/)
(`<type>(<scope>): <description>`, e.g. `feat(flows): add run listing`). They are
checked by [commitlint](https://commitlint.js.org/) through a Husky git hook.

### Documentation

Please do not forget to add documentation for other users in markdown format as
part of your pull request. Command reference docs in `docs/commands` are
generated from the command definitions (`pnpm docs:build`), so keep command
descriptions, examples and flag descriptions accurate. Guides and concepts live
in `docs/user-guides` and `docs/paradigms`.

### Pull Requests

Finally send a [GitHub Pull Request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests)
with a clear list of what you've done.

Make sure all of your commits are atomic (one feature per commit).

## Process

If Amplience can understand, review the changes and feel they are stable and add
value to all, we will merge the pull request into this project.

> Note: There are no SLAs for PRs.

## Additional Links

- [Repository](https://github.com/amplience/workforce-cli)
- [Issues](https://github.com/amplience/workforce-cli/issues)
- [Pull requests](https://github.com/amplience/workforce-cli/pulls)
- [oclif documentation](https://oclif.io/docs/introduction)
