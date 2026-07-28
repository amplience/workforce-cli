import type {ImportResult} from '../../../types/import.js'

export function formatResultLines(result: ImportResult): string[] {
  return [describeTemplate(result)]
}

function describeTemplate(result: ImportResult): string {
  const target = `"${result.label}"`

  switch (result.action) {
    case 'created': {
      return `Created template ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    case 'failed': {
      return `Failed to import template ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'updated': {
      return `Updated template ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    default: {
      return `Imported template ${target}`
    }
  }
}
