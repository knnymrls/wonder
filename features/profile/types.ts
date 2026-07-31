export type DepthPreference = 'light' | 'balanced' | 'deep'

export type CuriosityMode = 'comfort_zone' | 'adjacent' | 'wild'

export type LearningProfile = {
  userId: string
  interests: string[]
  avoidTopics: string[]
  depthPreference: DepthPreference
  curiosityMode: CuriosityMode
  deliveryTime: string
  emailEnabled: boolean
  smsEnabled: boolean
}
