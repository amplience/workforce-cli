# Releasing

Releases are published to npm as [`@amplience/workforce-cli`](https://www.npmjs.com/package/@amplience/workforce-cli) with [semantic-release](https://semantic-release.org). A release creates a git tag (`vX.Y.Z`), a [GitHub Release](https://github.com/amplience/workforce-cli/releases) with generated release notes, and an npm publish. Nothing is committed back to `main`.

## How the version is decided

The next version comes from the [Conventional Commits](https://www.conventionalcommits.org/) on `main` since the last release tag:

| Commit | Release |
| --- | --- |
| `feat:` | minor |
| `fix:`, `perf:`, `revert:` | patch |
| `!` after the type (`feat!:`) or a `BREAKING CHANGE:` footer | major |
| `chore:`, `docs:`, `ci:`, `test:`, `refactor:`, … | no release |

Pull requests are squash-merged, so **the pull request title is the commit message** and decides the release type. Write it as a conventional commit.

## Where versions live

The source of truth is the git tags, the GitHub Releases and the npm registry:

```sh
npm dist-tags ls @amplience/workforce-cli
```

`package.json` intentionally says `0.0.0-development` and `CHANGELOG.md` only links to the GitHub Releases. Don't edit either by hand to record a release.

### Version reported by the CLI

`workforce --version`, the `cliVersion` recorded in import/export/clean logs, and error reports use the version of the installed package:

- **Installed from npm** (`npm i -g`, `npx`): the real version, e.g. `@amplience/workforce-cli/1.2.3 darwin-arm64 node-v26.13.0`. semantic-release writes the version into the CI copy of `package.json` before packing, and `prepack` builds `oclif.manifest.json` at that version.
- **Local or development builds** (`./bin/dev.js`, `pnpm wf`, a locally packed tarball): `0.0.0-development`.

A bug report showing `0.0.0-development` came from a local or development build, not a published release.

## Previewing the next release

To see the next version and its release notes without releasing anything, run from an up-to-date `main`:

```sh
pnpm exec semantic-release --dry-run --no-ci \
  --plugins @semantic-release/commit-analyzer,@semantic-release/release-notes-generator
```

Limiting the plugins skips the npm and GitHub credential checks. Git push access to the repository is still probed, but nothing is pushed.

## Cutting a release

1. Check that the commits you want released are on `main` and that `Build` is green.
2. In GitHub, go to **Actions ▸ Release ▸ Run workflow** and select `main`.
3. The `verify` job runs lint, tests and the build on the full matrix.
4. The `release` job then waits for approval on the `npm-release` environment. A required reviewer approves the deployment.
5. semantic-release analyses the commits, publishes to npm with provenance, pushes the tag and creates the GitHub Release. The job log ends with `Published release x.y.z`.

## Verifying a release

- The [GitHub Release](https://github.com/amplience/workforce-cli/releases) exists with release notes.
- The npm package page shows the new version and its provenance badge.
- `npx @amplience/workforce-cli@x.y.z --version` prints the new version.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Job succeeds but nothing is published, log says the local branch is behind the remote | `main` moved after the workflow was started. Run the workflow again. semantic-release never releases a commit that `verify` didn't test |
| Job succeeds but nothing is published, log says there are no relevant changes | No commit since the last release is a `feat`, `fix`, `perf` or breaking change |
| `ENEEDAUTH` or an npm authentication error | The npm trusted publisher doesn't match this workflow. Check the repository, workflow filename (`release.yml`) and environment (`npm-release`), and that the job has `id-token: write` |
| `provenance` error while publishing | Provenance needs a public repository and a trusted-publisher (OIDC) publish |
| The deployment is never offered for approval | The `npm-release` environment doesn't exist or has no reviewers who can approve |

## Rolling back

Published versions can't be reused, so fix forward:

- Merge a fix, or `git revert` the offending commit using a conventional message, and release again.
- Deprecate the bad version so installs warn: `npm deprecate @amplience/workforce-cli@x.y.z "<reason>"`.
- If `latest` points at a bad version, move it: `npm dist-tag add @amplience/workforce-cli@<good-version> latest`.
- **Never delete the git tag** of a bad release. semantic-release would try to publish that version again.
