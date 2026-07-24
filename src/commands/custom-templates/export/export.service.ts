import type {CustomTemplate} from '../../../types/custom-templates.js'

import {fetchCustomTemplates, isHubSpecificTemplate} from '../custom-templates.service.js'

/**
 * Fetch the custom templates to export for the given hub: every hub-specific
 * template, excluding globally installed templates (which have a `null` cmsHub
 * and belong to no single hub). Globally installed templates are available to
 * every hub already, so they are never exported.
 */
export async function fetchCustomTemplatesForExport(token: string, hubId: string): Promise<CustomTemplate[]> {
  const templates = await fetchCustomTemplates(token, hubId)

  return templates.filter((template) => isHubSpecificTemplate(template, hubId))
}
