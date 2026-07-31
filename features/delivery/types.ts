export type DeliveryChannel = 'email' | 'sms'

export type DeliveryStatus = 'queued' | 'sent' | 'opened' | 'clicked' | 'failed'

export type DeliveryRecord = {
  id: string
  userId: string
  articleId: string
  channel: DeliveryChannel
  status: DeliveryStatus
  sentAt?: number
  openedAt?: number
  clickedAt?: number
  error?: string
}
