`workforce plugins`
===================

List installed plugins.

* [`workforce plugins`](#workforce-plugins)
* [`workforce plugins add PLUGIN`](#workforce-plugins-add-plugin)
* [`workforce plugins:inspect PLUGIN...`](#workforce-pluginsinspect-plugin)
* [`workforce plugins install PLUGIN`](#workforce-plugins-install-plugin)
* [`workforce plugins link PATH`](#workforce-plugins-link-path)
* [`workforce plugins remove [PLUGIN]`](#workforce-plugins-remove-plugin)
* [`workforce plugins reset`](#workforce-plugins-reset)
* [`workforce plugins uninstall [PLUGIN]`](#workforce-plugins-uninstall-plugin)
* [`workforce plugins unlink [PLUGIN]`](#workforce-plugins-unlink-plugin)
* [`workforce plugins update`](#workforce-plugins-update)

## `workforce plugins`

List installed plugins.

```
USAGE
  $ workforce plugins [--json] [--core]

FLAGS
  --core  Show core plugins.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List installed plugins.

EXAMPLES
  $ workforce plugins
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/index.ts)_

## `workforce plugins add PLUGIN`

Installs a plugin into workforce.

```
USAGE
  $ workforce plugins add PLUGIN... [--json] [-f] [-h] [-s | -v]

ARGUMENTS
  PLUGIN...  Plugin to install.

FLAGS
  -f, --force    Force npm to fetch remote resources even if a local copy exists on disk.
  -h, --help     Show CLI help.
  -s, --silent   Silences npm output.
  -v, --verbose  Show verbose npm output.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Installs a plugin into workforce.

  Uses npm to install plugins.

  Installation of a user-installed plugin will override a core plugin.

  Use the WORKFORCE_NPM_LOG_LEVEL environment variable to set the npm loglevel.
  Use the WORKFORCE_NPM_REGISTRY environment variable to set the npm registry.

ALIASES
  $ workforce plugins add

EXAMPLES
  Install a plugin from npm registry.

    $ workforce plugins add myplugin

  Install a plugin from a github url.

    $ workforce plugins add https://github.com/someuser/someplugin

  Install a plugin from a github slug.

    $ workforce plugins add someuser/someplugin
```

## `workforce plugins:inspect PLUGIN...`

Displays installation properties of a plugin.

```
USAGE
  $ workforce plugins inspect PLUGIN...

ARGUMENTS
  PLUGIN...  [default: .] Plugin to inspect.

FLAGS
  -h, --help     Show CLI help.
  -v, --verbose

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Displays installation properties of a plugin.

EXAMPLES
  $ workforce plugins inspect myplugin
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/inspect.ts)_

## `workforce plugins install PLUGIN`

Installs a plugin into workforce.

```
USAGE
  $ workforce plugins install PLUGIN... [--json] [-f] [-h] [-s | -v]

ARGUMENTS
  PLUGIN...  Plugin to install.

FLAGS
  -f, --force    Force npm to fetch remote resources even if a local copy exists on disk.
  -h, --help     Show CLI help.
  -s, --silent   Silences npm output.
  -v, --verbose  Show verbose npm output.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Installs a plugin into workforce.

  Uses npm to install plugins.

  Installation of a user-installed plugin will override a core plugin.

  Use the WORKFORCE_NPM_LOG_LEVEL environment variable to set the npm loglevel.
  Use the WORKFORCE_NPM_REGISTRY environment variable to set the npm registry.

ALIASES
  $ workforce plugins add

EXAMPLES
  Install a plugin from npm registry.

    $ workforce plugins install myplugin

  Install a plugin from a github url.

    $ workforce plugins install https://github.com/someuser/someplugin

  Install a plugin from a github slug.

    $ workforce plugins install someuser/someplugin
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/install.ts)_

## `workforce plugins link PATH`

Links a plugin into the CLI for development.

```
USAGE
  $ workforce plugins link PATH [-h] [--install] [-v]

ARGUMENTS
  PATH  [default: .] path to plugin

FLAGS
  -h, --help          Show CLI help.
  -v, --verbose
      --[no-]install  Install dependencies after linking the plugin.

DESCRIPTION
  Links a plugin into the CLI for development.

  Installation of a linked plugin will override a user-installed or core plugin.

  e.g. If you have a user-installed or core plugin that has a 'hello' command, installing a linked plugin with a 'hello'
  command will override the user-installed or core plugin implementation. This is useful for development work.


EXAMPLES
  $ workforce plugins link myplugin
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/link.ts)_

## `workforce plugins remove [PLUGIN]`

Removes a plugin from the CLI.

```
USAGE
  $ workforce plugins remove [PLUGIN...] [-h] [-v]

ARGUMENTS
  [PLUGIN...]  plugin to uninstall

FLAGS
  -h, --help     Show CLI help.
  -v, --verbose

DESCRIPTION
  Removes a plugin from the CLI.

ALIASES
  $ workforce plugins unlink
  $ workforce plugins remove

EXAMPLES
  $ workforce plugins remove myplugin
```

## `workforce plugins reset`

Remove all user-installed and linked plugins.

```
USAGE
  $ workforce plugins reset [--hard] [--reinstall]

FLAGS
  --hard       Delete node_modules and package manager related files in addition to uninstalling plugins.
  --reinstall  Reinstall all plugins after uninstalling.
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/reset.ts)_

## `workforce plugins uninstall [PLUGIN]`

Removes a plugin from the CLI.

```
USAGE
  $ workforce plugins uninstall [PLUGIN...] [-h] [-v]

ARGUMENTS
  [PLUGIN...]  plugin to uninstall

FLAGS
  -h, --help     Show CLI help.
  -v, --verbose

DESCRIPTION
  Removes a plugin from the CLI.

ALIASES
  $ workforce plugins unlink
  $ workforce plugins remove

EXAMPLES
  $ workforce plugins uninstall myplugin
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/uninstall.ts)_

## `workforce plugins unlink [PLUGIN]`

Removes a plugin from the CLI.

```
USAGE
  $ workforce plugins unlink [PLUGIN...] [-h] [-v]

ARGUMENTS
  [PLUGIN...]  plugin to uninstall

FLAGS
  -h, --help     Show CLI help.
  -v, --verbose

DESCRIPTION
  Removes a plugin from the CLI.

ALIASES
  $ workforce plugins unlink
  $ workforce plugins remove

EXAMPLES
  $ workforce plugins unlink myplugin
```

## `workforce plugins update`

Update installed plugins.

```
USAGE
  $ workforce plugins update [-h] [-v]

FLAGS
  -h, --help     Show CLI help.
  -v, --verbose

DESCRIPTION
  Update installed plugins.
```

_See code: [@oclif/plugin-plugins](https://github.com/oclif/plugin-plugins/blob/7.0.16/src/commands/plugins/update.ts)_
