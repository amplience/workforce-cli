import type {
  DependencyImportOutcome,
  ImportActionCounts,
  InstanceImportResult,
  InstanceImportSummary,
} from '../../../../types/extensions.js'

import {renderKeyValueTable} from '../../../../lib/table.js'

const DRY_RUN_PREFIX = '[dry run] '

function emptyCounts(): ImportActionCounts {
  return {created: 0, failed: 0, skipped: 0, updated: 0}
}

function tally(counts: ImportActionCounts, action: InstanceImportResult['action']): void {
  if (action === 'none') {
    return
  }

  counts[action] += 1
}

export function buildImportSummary(
  results: InstanceImportResult[],
  options: {dryRun: boolean; withDependencies: boolean},
): InstanceImportSummary {
  const instances = emptyCounts()
  const extensions = emptyCounts()
  const releases = emptyCounts()

  const seenExtensions = new Set<DependencyImportOutcome>()
  const seenReleases = new Set<DependencyImportOutcome>()

  for (const result of results) {
    tally(instances, result.action)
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
    dryRun: options.dryRun,
    total: results.length,
    ...(options.withDependencies && {extensions, releases}),
    instances,
    results,
    withDependencies: options.withDependencies,
  }
}

export function formatResultLines(result: InstanceImportResult, dryRun: boolean): string[] {
  const prefix = dryRun ? DRY_RUN_PREFIX : ''
  const lines: string[] = []

  if (result.extension !== undefined) {
    lines.push(prefix + describeDependency('extension', result.extension, result.extensionLabel, result.label))
  }

  if (result.release !== undefined) {
    lines.push(prefix + describeDependency('release', result.release, result.releaseLabel, result.label))
  }

  lines.push(prefix + describeInstance(result))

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

function countsLine(counts: ImportActionCounts): string {
  return `${counts.created} created, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.failed} failed`
}

export function renderImportSummary(summary: InstanceImportSummary): string {
  const rows: Array<[string, string]> = [
    ['Total', String(summary.total)],
    ['Instances', countsLine(summary.instances)],
  ]

  if (summary.extensions !== undefined) {
    rows.push(['Extensions', countsLine(summary.extensions)])
  }

  if (summary.releases !== undefined) {
    rows.push(['Releases', countsLine(summary.releases)])
  }

  const table = renderKeyValueTable('Import summary', rows)

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
