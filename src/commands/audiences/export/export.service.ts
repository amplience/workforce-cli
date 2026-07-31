import type {Audience} from '../../../types/audiences.js'

import {fetchAllAudiences} from '../audiences.service.js'

export async function fetchAudiencesForExport(token: string, hubId: string): Promise<Audience[]> {
  return fetchAllAudiences(token, hubId)
}
