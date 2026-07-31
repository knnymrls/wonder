export type PreviewGenerationState =
  | 'idle'
  | 'reading_interests'
  | 'finding_angle'
  | 'connecting_topics'
  | 'building_article'
  | 'saving_profile'
  | 'completed'
  | 'failed'

export type PreviewSession = {
  id: string
  anonymousId: string
  originalPrompt: string
  selectedInterests: string[]
  generatedArticleId?: string
  convertedUserId?: string
}
