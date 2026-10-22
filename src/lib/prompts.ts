import {
  checkbox as inquirerCheckbox,
  confirm as inquirerConfirm,
  input as inquirerInput,
  password as inquirerPassword,
  select as inquirerSelect,
} from '@inquirer/prompts'

/**
 * Context passed to every `@inquirer/prompts` call so the prompt UI is drawn to
 * stderr instead of stdout.
 *
 * Commands render their real output (tables or `--json`) to stdout, which the
 * user may redirect to a file or pipe elsewhere. If prompts also wrote to
 * stdout they would pollute that output — e.g. `workforce flows get --json >
 * flow.json` would write the "Id" prompt into `flow.json`. Drawing prompts to
 * stderr keeps them visible on the terminal while stdout receives only the
 * command result. Answers are still read from stdin (the terminal), so
 * interactive prompting keeps working even when stdout is redirected.
 */
const promptContext = {output: process.stderr}

/** `@inquirer/prompts` `checkbox` that renders to stderr. */
export const checkbox: typeof inquirerCheckbox = (config, context) =>
  inquirerCheckbox(config, {...promptContext, ...context})

/** `@inquirer/prompts` `confirm` that renders to stderr. */
export const confirm: typeof inquirerConfirm = (config, context) =>
  inquirerConfirm(config, {...promptContext, ...context})

/** `@inquirer/prompts` `input` that renders to stderr. */
export const input: typeof inquirerInput = (config, context) => inquirerInput(config, {...promptContext, ...context})

/** `@inquirer/prompts` `password` that renders to stderr. */
export const password: typeof inquirerPassword = (config, context) =>
  inquirerPassword(config, {...promptContext, ...context})

/** `@inquirer/prompts` `select` that renders to stderr. */
export const select: typeof inquirerSelect = (config, context) => inquirerSelect(config, {...promptContext, ...context})
