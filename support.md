# Support

`@amplience/workforce-cli` is built as open source, and you are free to use it as a basis for your own implementation. As such, it **does not come with a warranty or support**. We are not responsible for the outcome of using it over time.

## Installation and versions

Pin a specific version of `@amplience/workforce-cli` in CI (for example `npm install -g @amplience/workforce-cli@1.2.3`) pipelines and scripts. Commands, flags and the export/import file format can change between releases, so review the release notes and test before upgrading.

## Watch

Watch this repository on GitHub to be notified of new releases and updates.

## Credentials and data safety

- The CLI acts on the hub your profile points at.
- Any create, update, delete or import commands will mutate entities in Workforce.
- Take a backup with `workforce hubs export` before running large imports or destructive commands such as `workforce hubs clean`. See [Back up and restore hub configuration](docs/user-guides/backup-and-restore.md).
- Never share profile tokens or exported secrets in issues. See [Secrets](docs/paradigms/secrets.md).

## Getting help

- Check [Troubleshooting](docs/troubleshooting.md) and the [command documentation](docs/commands/help.md).
- Search [existing issues](https://github.com/amplience/workforce-cli/issues) or open a new one for bugs and feature requests. Use `--verbose` and redact tokens and sensitive data from any output you include.
- For development setup and contributing changes, see [Development](docs/development.md).

## Additional Links

- [Amplience GitHub](https://github.com/amplience)
- [workforce-cli](https://github.com/amplience/workforce-cli)
- [Issues](https://github.com/amplience/workforce-cli/issues)
- [Pull requests](https://github.com/amplience/workforce-cli/pulls)
- [Actions](https://github.com/amplience/workforce-cli/actions)
