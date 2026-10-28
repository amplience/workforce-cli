import type {ReplacementTracker} from './content-transform.js'
import type {ImportReporter} from './reporter.js'
import type {Mapping} from './substitution-files.js'

import {findUnusedMappings} from './substitution-files.js'

/** What one mapping file replaced, left unreplaced, matched more than once, and never matched. */
export type ReplacementReport = {
  multiple: Set<string>
  replaced: Set<string>
  unresolved: Set<string>
  unused: Set<string>
}

/** The per-mapping-file reports for a single import run. */
export type ReplacementReports = {
  secrets: ReplacementReport
  substitutions: ReplacementReport
}

/** A condition the user must accept before continuing, when it applies to at least one value. */
export type ReplacementIssue = {count: number; message: string}

const SECRET_NOUN = 'secret placeholder'
const SUBSTITUTION_NOUN = 'substitution value'

/** Derive final `unused` mappings now that every source (main file + dependencies) has run. */
export function buildReplacementReports(
  tracker: ReplacementTracker,
  secrets: Mapping[],
  substitutions: Mapping[],
): ReplacementReports {
  return {
    secrets: {...tracker.secrets, unused: findUnusedMappings(tracker.secrets.replaced, secrets)},
    substitutions: {
      ...tracker.substitutions,
      unused: findUnusedMappings(tracker.substitutions.replaced, substitutions),
    },
  }
}

const unresolvedIssue = (count: number, noun: string): ReplacementIssue => ({
  count,
  message: `${count} ${noun}(s) could not be replaced. Continue anyway?`,
})

const unusedIssue = (count: number, noun: string): ReplacementIssue => ({
  count,
  message: `${count} ${noun}(s) were not used. Continue anyway?`,
})

const multipleIssue = (count: number, noun: string): ReplacementIssue => ({
  count,
  message: `${count} ${noun}(s) matched more than once in the import data and will all be replaced. Continue anyway?`,
})

/** Everything worth confirming about a run's mapping files: unreplaced, unused, then multiply-matched values. */
export function replacementIssues(reports: ReplacementReports): ReplacementIssue[] {
  return [
    unresolvedIssue(reports.secrets.unresolved.size, SECRET_NOUN),
    unresolvedIssue(reports.substitutions.unresolved.size, SUBSTITUTION_NOUN),
    unusedIssue(reports.secrets.unused.size, SECRET_NOUN),
    unusedIssue(reports.substitutions.unused.size, SUBSTITUTION_NOUN),
    multipleIssue(reports.secrets.multiple.size, SECRET_NOUN),
    multipleIssue(reports.substitutions.multiple.size, SUBSTITUTION_NOUN),
  ].filter((issue) => issue.count > 0)
}

/** Only the values matched more than once, for imports that do not check their mapping files' other issues. */
export function multipleMatchIssues(tracker: ReplacementTracker): ReplacementIssue[] {
  return [
    multipleIssue(tracker.substitutions.multiple.size, SUBSTITUTION_NOUN),
    multipleIssue(tracker.secrets.multiple.size, SECRET_NOUN),
  ].filter((issue) => issue.count > 0)
}

/** Warn about anything one mapping file left unreplaced, unused or matched more than once. */
function logReplacements(
  reporter: ImportReporter,
  options: {source: string; type: 'secrets' | 'substitutions'},
  report: ReplacementReport,
): void {
  const {multiple, replaced, unresolved, unused} = report
  const {source, type} = options
  const noun = type === 'secrets' ? 'Secret' : 'Substitution'

  for (const placeholder of unresolved) {
    reporter.toTerminalAndLog(`${noun} ${placeholder} in ${source} was not replaced by --${type}-file`)
  }

  for (const from of unused) {
    reporter.toTerminalAndLog(`${noun} "${from}" in ${source} did not match anything`)
  }

  for (const from of multiple) {
    reporter.toTerminalAndLog(`${noun} "${from}" in ${source} matched more than once`)
  }

  reporter.toLog([...replaced].map((from) => `Replaced ${noun} "${from}" in ${source}`))
}

export function logAllReplacements(reporter: ImportReporter, source: string, reports: ReplacementReports): void {
  logReplacements(reporter, {source, type: 'secrets'}, reports.secrets)
  logReplacements(reporter, {source, type: 'substitutions'}, reports.substitutions)
}
