import {renderTable} from '../../../../lib/table.js'

export function renderSecretsList(secrets: string[]): string {
  if (secrets.length === 0) return 'No secret placeholders found.'

  return renderTable([{autoWidth: true, label: 'Placeholder', neverDrop: true}], secrets, (secret) => [secret])
}
