import type {Audience} from '../../../types/audiences.js'

import {fetchAllAudiences} from '../audiences.service.js'

/**
 * Fetch the audiences to export for the given hub. Audiences are always
 * hub-specific (the type has no global concept), so every audience on the hub
 * is exported.
 */
export async function fetchAudiencesForExport(token: string, hubId: string): Promise<Audience[]> {
  return fetchAllAudiences(token, hubId)
}
