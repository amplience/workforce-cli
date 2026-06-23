export type Hub = {
  id: string
  name: string
}

export type Organization = {
  id: string
  name: string
}

export type HubWithOrganization = Hub & {
  organization: Organization
}

export type Viewer = {
  email: string
  id: string
  name: string
}
