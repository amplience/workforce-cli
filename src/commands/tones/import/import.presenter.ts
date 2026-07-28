import type {ImportResult} from '../../../types/import.js'

export function formatResultLines(result: ImportResult): string[] {
  return [describeTone(result)]
}

function describeTone(result: ImportResult): string {
  const target = `"${result.label}"`

  switch (result.action) {
    case 'created': {
      return `Created tone ${target}`
    }

    case 'failed': {
      return `Failed to import tone ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped tone ${target} (use --replace to overwrite)`
    }

    case 'updated': {
      return `Updated tone ${target}`
    }

    default: {
      return `Imported tone ${target}`
    }
  }
}
