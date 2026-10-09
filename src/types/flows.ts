export type FlowRunAttribute = {
  key: string
  value: string
}

export type FlowRun = {
  attributes: FlowRunAttribute[]
  createdDate: string
  id: string
  label: string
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
