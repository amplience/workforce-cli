export type ProfileWebhook = {
  id: string
  limitPerHour: number
  maxConcurrency: number
  secret?: string
}
