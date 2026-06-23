import {renderTable} from '../../../lib/table.js'

export function renderProfiles(profiles: string[], defaultProfile: string | undefined): string {
  return renderTable([{label: 'Profile Name'}, {align: 'center', label: 'Default'}], profiles, (name) => [
    name,
    name === defaultProfile ? '✔' : '',
  ])
}
