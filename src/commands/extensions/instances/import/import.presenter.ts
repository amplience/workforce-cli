import type {
  DependencyImportOutcome,
  InstanceImportResult,
  InstanceImportSummary,
} from '../../../../types/extensions.js'
import type {ImportSummary} from '../../../../types/import.js'

import {countsLine, emptyCounts, tally} from '../../../../lib/import/counts.js'
import {renderImportSummary} from '../../../../lib/import/summary.js'

export function buildInstanceSummary(
  base: ImportSummary<InstanceImportResult>,
  options: {withDependencies: boolean},
): InstanceImportSummary {
  const extensions = emptyCounts()
  const releases = emptyCounts()

  const seenExtensions = new Set<DependencyImportOutcome>()
  const seenReleases = new Set<DependencyImportOutcome>()

  for (const result of base.results) {
    if (result.extension !== undefined && !seenExtensions.has(result.extension)) {
      seenExtensions.add(result.extension)
      tally(extensions, result.extension.action)
    }

    if (result.release !== undefined && !seenReleases.has(result.release)) {
      seenReleases.add(result.release)
      tally(releases, result.release.action)
    }
  }

  return {
    ...base,
    ...(options.withDependencies && {extensions, releases}),
    withDependencies: options.withDependencies,
  }
}

export function formatResultLines(result: InstanceImportResult): string[] {
  const lines: string[] = []

  if (result.extension !== undefined) {
    lines.push(describeDependency('extension', result.extension, result.extensionLabel, result.label))
  }

  if (result.release !== undefined) {
    lines.push(describeDependency('release', result.release, result.releaseLabel, result.label))
  }

  lines.push(describeInstance(result))

  return lines
}

function describeDependency(
  kind: string,
  outcome: DependencyImportOutcome,
  entityLabel: string | undefined,
  instanceLabel: string,
): string {
  let target: string
  if (entityLabel !== undefined) {
    target = outcome.id === undefined ? `"${entityLabel}"` : `"${entityLabel}" (${outcome.id})`
  } else if (outcome.id === undefined) {
    target = `for "${instanceLabel}"`
  } else {
    target = `"${outcome.id}"`
  }

  switch (outcome.action) {
    case 'created': {
      return `Created ${kind} ${target}`
    }

    case 'none': {
      return `Using existing ${kind} ${target}`
    }

    case 'skipped': {
      return `Skipped ${kind} ${target}${outcome.reason ? ` — ${outcome.reason}` : ''}`
    }

    case 'updated': {
      return `Updated ${kind} ${target}`
    }

    default: {
      return `Skipped ${kind} ${target}`
    }
  }
}

function describeInstance(result: InstanceImportResult): string {
  const target = `"${result.label}"`

  switch (result.action) {
    case 'created': {
      const suffix = result.id === undefined ? '' : ` (${result.id})`
      return `Created instance ${target}${suffix}`
    }

    case 'failed': {
      return `Failed to import instance ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped instance ${target}${result.reason ? ` — ${result.reason}` : ''}`
    }

    case 'updated': {
      const suffix = result.id === undefined ? '' : ` (${result.id})`
      return `Updated instance ${target}${suffix}`
    }

    default: {
      return `Skipped instance ${target}`
    }
  }
}

export function renderInstanceSummary(summary: InstanceImportSummary): string {
  const nounRows: Array<[string, string]> = [['Instances', countsLine(summary.counts)]]

  if (summary.extensions !== undefined) {
    nounRows.push(['Extensions', countsLine(summary.extensions)])
  }

  if (summary.releases !== undefined) {
    nounRows.push(['Releases', countsLine(summary.releases)])
  }

  return renderImportSummary(summary, nounRows)
}
