/**
 * Test layer: Vitest `globalSetup` for `pnpm test:e2e` (see vitest.e2e.config.js). Runs once before any spec.
 *
 * Fails fast with a readable message if `dist/` is missing, or if a stale `oclif.manifest.json` does not list a
 * built command. `bin/run.js` loads commands from that git-ignored manifest when it exists, so a manifest made
 * before a command was added would make the command "unknown" and look like a test bug. It never deletes the
 * manifest. The agent runner reuses it through e2e/agent-runner/check-build.ts.
 */
import {existsSync, readdirSync, readFileSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

function builtCommandIds(directory: string, prefix: string[] = []): string[] {
  const entries = readdirSync(directory, {withFileTypes: true})
  const ids = entries
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => builtCommandIds(path.join(directory, entry.name), [...prefix, entry.name]))

  return entries.some((entry) => entry.name === 'index.js') && prefix.length > 0 ? [prefix.join(':'), ...ids] : ids
}

export default function setup(): void {
  const commandsDirectory = path.join(repoRoot, 'dist', 'commands')
  if (!existsSync(commandsDirectory)) {
    throw new Error('dist/ is missing. Run "pnpm build" first, or use "pnpm test:e2e".')
  }

  const manifestPath = path.join(repoRoot, 'oclif.manifest.json')
  if (!existsSync(manifestPath)) return

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {commands: Record<string, unknown>}
  const missing = builtCommandIds(commandsDirectory).filter((id) => !(id in manifest.commands))

  if (missing.length > 0) {
    throw new Error(
      `oclif.manifest.json is stale: it does not list ${missing.join(', ')}. ` +
        'It is git-ignored and regenerated on pack, so delete or move it aside and re-run.',
    )
  }
}
