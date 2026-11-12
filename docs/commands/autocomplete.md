`workforce autocomplete`
========================

Display autocomplete installation instructions.

* [`workforce autocomplete [SHELL]`](#workforce-autocomplete-shell)

## `workforce autocomplete [SHELL]`

Display autocomplete installation instructions.

```
USAGE
  $ workforce autocomplete [SHELL] [-r]

ARGUMENTS
  [SHELL]  (zsh|bash|powershell) Shell type

FLAGS
  -r, --refresh-cache  Refresh cache (ignores displaying instructions)

DESCRIPTION
  Display autocomplete installation instructions.

EXAMPLES
  $ workforce autocomplete

  $ workforce autocomplete bash

  $ workforce autocomplete zsh

  $ workforce autocomplete powershell

  $ workforce autocomplete --refresh-cache
```

_See code: [@oclif/plugin-autocomplete](https://github.com/oclif/plugin-autocomplete/blob/v4.0.6/src/commands/autocomplete/index.ts)_
