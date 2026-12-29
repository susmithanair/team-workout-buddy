export type SuggestedLinkType = 'top_pick' | 'alternative'

export interface VideoSuggestion {
  exerciseId: string
  exerciseName: string
  currentPrimaryUrl?: string | null
  suggestedUrl: string
  type?: SuggestedLinkType
  notes?: string
}

export function normalizeYoutubeUrl(value: string): string
export function buildSuggestionIssueBody(suggestion: VideoSuggestion): string
export function buildSuggestionIssueUrl(repositoryUrl: string, suggestion: VideoSuggestion): string
export function buildSuggestionJsonPatch(suggestion: VideoSuggestion): {
  exercise_id: string
  exercise_name: string
  current_primary_youtube_url: string | null
  youtube_link: {
    title: string
    url: string
    type?: SuggestedLinkType
    notes?: string
  }
}
export function parseSuggestionIssueBody(body: string): VideoSuggestion
export function mergeSuggestionIntoCatalog(
  catalog: Record<string, unknown>[],
  suggestion: VideoSuggestion,
  title?: string,
  options?: { allowStalePrimary?: boolean },
): Record<string, unknown>[]
export function mergeSuggestionIntoCatalogJson(
  jsonText: string,
  suggestion: VideoSuggestion,
  title?: string,
  options?: { allowStalePrimary?: boolean },
): string
