import type {ExtensionRelease} from '../../../../types/extensions.js'

import {fetchExtensionRelease} from '../get/get.service.js'
import {listReleases} from '../releases.service.js'

/**
 * Fetch every release of every given extension, re-fetching each by id so its
 * source files (needed to recreate the release on import) are included.
 */
export async function fetchAllExtensionReleasesForExport(
  token: string,
  extensions: ReadonlyArray<{id: string}>,
  onProgress?: (message: string) => void,
): Promise<ExtensionRelease[]> {
  const releases: ExtensionRelease[] = []

  for (const extension of extensions) {
    // eslint-disable-next-line no-await-in-loop
    const summaries = await listReleases(token, extension.id)
    for (const summary of summaries) {
      // eslint-disable-next-line no-await-in-loop
      const release = await fetchExtensionRelease(token, summary.id)
      if (release !== undefined) {
        releases.push(release)
      }
    }

    onProgress?.(`Fetching extension releases... ${releases.length} fetched`)
  }

  return releases
}
