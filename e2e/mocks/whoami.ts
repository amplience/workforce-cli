/**
 * Mocks layer: handlers for the two queries `workforce whoami` makes (`GetViewer` and `listOrgHubs`). The defaults
 * match the baseline profile (`e2e` on `hub-1`).
 */
import {HttpResponse} from 'msw'

import {api} from './api.js'

export type WhoamiViewer = {email: string; id: string; name: string}
export type WhoamiHub = {id: string; name: string}
export type WhoamiOrganization = {id: string; name: string}

export type WhoamiOptions = {
  /** Hubs returned for the viewer's organization. Defaults to a single hub matching the baseline profile. */
  hubs?: WhoamiHub[]
  organization?: WhoamiOrganization
  viewer?: WhoamiViewer
}

/** Handlers for the two queries `workforce whoami` makes. */
export function whoamiMocks(options: WhoamiOptions = {}) {
  const {
    hubs = [{id: 'hub-1', name: 'Demo Hub'}],
    organization = {id: 'org-1', name: 'Acme Org'},
    viewer = {email: 'jane@example.com', id: 'user-1', name: 'Jane Doe'},
  } = options

  return [
    api.query('GetViewer', () => HttpResponse.json({data: {viewer}})),
    api.query('listOrgHubs', () =>
      HttpResponse.json({data: {viewer: {organizations: {edges: [{node: {cmsHubs: hubs, ...organization}}]}}}}),
    ),
  ]
}
