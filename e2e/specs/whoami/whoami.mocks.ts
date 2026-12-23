/**
 * Mocks for `workforce whoami`: the two queries it makes (`GetViewer` and `listOrgHubs`), answered from the JSON
 * files in ./mocks, which match the baseline profile (`e2e` on `hub-1`).
 */
import {mockQuery} from '../../mocks/api.js'
import getViewer from './mocks/get-viewer.json' with {type: 'json'}
import listOrgHubs from './mocks/list-org-hubs.json' with {type: 'json'}

export const whoamiMocks = () => [mockQuery('GetViewer', getViewer), mockQuery('listOrgHubs', listOrgHubs)]
