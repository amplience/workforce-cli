# Support

`workforce-cli` is built as open source, and you are free to use it as a basis for your own implementation. As such, it **does not come with a warranty or support**. We are not responsible for the outcome of using it over time.

Whilst fully functional, there are some considerations for production use:

## Installation and versions

Pin a specific version of `workforce-cli` in CI pipelines and scripts. Commands, flags and the export/import file format can change between releases, so review the release notes and test before upgrading.

For production use, we recommend forking the repository and building from your fork. You can pull or merge upstream updates into it and run them through your own testing procedures.

## Watch

Watch this repository on GitHub to be notified of new releases and updates.

## Credentials and data safety

- The CLI acts on the hub your profile points at. Test imports, deletes and bulk webhook triggers against a non-production hub first.
- Take a backup with `workforce hubs export` before running large imports or destructive commands such as `workforce hubs clean`. See [Backup to source control](docs/guides/backup-to-source-control.md).
- Never share profile tokens or exported secrets in issues. See [Secrets](docs/paradigms/secrets.md).

## Getting help

- Check [Troubleshooting](docs/troubleshooting.md) and the [command documentation](docs/commands/help.md).
- Search [existing issues](https://github.com/amplience/workforce-cli/issues) or open a new one for bugs and feature requests. Use `--verbose` and redact tokens and sensitive data from any output you include.
- For development setup and contributing changes, see [Development](docs/development.md).

## Additional Links

- [amplience](https://github.com/amplience)
- [workforce-cli](https://github.com/amplience/workforce-cli)
- [Issues](https://github.com/amplience/workforce-cli/issues)
- [Pull requests](https://github.com/amplience/workforce-cli/pulls)
- [Actions](https://github.com/amplience/workforce-cli/actions)
