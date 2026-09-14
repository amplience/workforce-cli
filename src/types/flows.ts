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

export type RunContentFlowInput = {
  attributes: string[]
  flowId: string
  tags: string[]
  trigger: {
    payload: string
    portName: string
  }
}
