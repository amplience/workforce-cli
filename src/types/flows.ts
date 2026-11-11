export type FlowRunAttribute = {
  key: string
  value: string
}

export type FlowRunInvoker = {
  __typename: 'User' | 'WebhookListener'
  id: string
}

type FlowRunEntityRef = {id: string}

export type FlowRun = {
  attributes: FlowRunAttribute[]
  cmsHub?: FlowRunEntityRef
  createdDate: string
  flow?: FlowRunEntityRef
  id: string
  invoker?: FlowRunInvoker | null
  label: string
  organization?: FlowRunEntityRef
  status: string
  tags: string[]
  updatedDate: string
}

export type PageInfo = {
  endCursor: null | string
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: null | string
}

export type FlowRunsPage = {
  pageInfo: PageInfo
  runs: FlowRun[]
}

export const FLOW_RUN_STATUSES = ['QUEUED', 'RUNNING', 'PAUSED', 'COMPLETE', 'ABORTED', 'EXPIRED', 'FAILED'] as const

export type FlowRunStatus = (typeof FLOW_RUN_STATUSES)[number]

export type FlowRunsFilter = {
  flowId?: string
  statuses?: FlowRunStatus[]
}

export type FlowRunsPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}

/** An event of a flow run; which message fields are present depends on the event's `__typename`. */
export type FlowRunEvent = {
  __typename: string
  createdDate: string
  eventId: string
  inMessages?: string
  messages?: string
  outMessages?: string
  sequence: number
}

export type FlowStatus = 'DISABLED' | 'ENABLED' | 'QUARANTINED'

export type Flow = {
  cmsHub?: null | {id: string}
  createdDate: string
  description: string
  flow: string
  id: string
  label: string
  lastRunDate: null | string
  status: string
  updatedDate: string
}

export type FlowsPage = {
  flows: Flow[]
  pageInfo: PageInfo
}
