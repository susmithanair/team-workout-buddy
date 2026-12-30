const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/u
const EXERCISE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const ISSUE_TEMPLATE = 'youtube-link-suggestion.yml'
const CONFIRMATION =
  'I confirm the video is public and accurately demonstrates this exercise.'

export function normalizeYoutubeUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Enter a YouTube video URL.')
  }

  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Enter a valid YouTube video URL.')
  }

  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('Use an HTTPS YouTube video URL.')
  }

  let videoId
  if (url.hostname === 'youtube.com' || url.hostname === 'www.youtube.com') {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v')
    } else if (/^\/shorts\/[^/]+\/?$/u.test(url.pathname)) {
      videoId = url.pathname.split('/')[2]
    }
  } else if (url.hostname === 'youtu.be' && /^\/[^/]+\/?$/u.test(url.pathname)) {
    videoId = url.pathname.split('/')[1]
  }

  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) {
    throw new Error('The YouTube URL must contain a valid 11-character video ID.')
  }

  return `https://www.youtube.com/watch?v=${videoId}`
}

export function buildSuggestionIssueBody(suggestion) {
  const currentUrl = suggestion.currentPrimaryUrl
    ? normalizeYoutubeUrl(suggestion.currentPrimaryUrl)
    : 'Not provided'
  const suggestedUrl = normalizeYoutubeUrl(suggestion.suggestedUrl)
  const type = suggestion.type || 'Not specified'
  const notes = normalizeNotes(suggestion.notes) || 'Not provided'

  return [
    '### Exercise ID',
    `\`${suggestion.exerciseId}\``,
    '',
    '### Exercise Name',
    suggestion.exerciseName.trim(),
    '',
    '### Current Primary YouTube URL',
    currentUrl,
    '',
    '### Suggested YouTube URL',
    suggestedUrl,
    '',
    '### Link Type',
    type,
    '',
    '### Notes',
    notes,
    '',
    '### Confirmation',
    `- [ ] ${CONFIRMATION}`,
  ].join('\n')
}

export function buildSuggestionIssueUrl(repositoryUrl, suggestion) {
  const repository = new URL(repositoryUrl)
  if (
    repository.protocol !== 'https:'
    || repository.hostname !== 'github.com'
    || repository.search
    || repository.hash
    || repository.pathname.split('/').filter(Boolean).length !== 2
  ) {
    throw new Error('Use a GitHub repository URL such as https://github.com/owner/repo.')
  }

  const issueUrl = new URL(`${repository.href.replace(/\/$/u, '')}/issues/new`)
  issueUrl.searchParams.set('template', ISSUE_TEMPLATE)
  issueUrl.searchParams.set('labels', 'video-suggestion')
  issueUrl.searchParams.set('title', `[Video Suggestion] ${suggestion.exerciseName.trim()}`)
  issueUrl.searchParams.set('body', buildSuggestionIssueBody(suggestion))
  return issueUrl.toString()
}

export function buildSuggestionJsonPatch(suggestion) {
  const link = {
    title: `${suggestion.exerciseName.trim()} video suggestion`,
    url: normalizeYoutubeUrl(suggestion.suggestedUrl),
  }
  if (suggestion.type) link.type = suggestion.type
  if (normalizeNotes(suggestion.notes)) link.notes = normalizeNotes(suggestion.notes)

  return {
    exercise_id: suggestion.exerciseId,
    exercise_name: suggestion.exerciseName.trim(),
    current_primary_youtube_url: suggestion.currentPrimaryUrl
      ? normalizeYoutubeUrl(suggestion.currentPrimaryUrl)
      : null,
    youtube_link: link,
  }
}

export function parseSuggestionIssueBody(body) {
  const exerciseId = cleanField(readSection(body, 'Exercise ID'))
  const exerciseName = cleanField(readSection(body, 'Exercise Name'))
  const currentRaw = cleanField(readSection(body, 'Current Primary YouTube URL'))
  const suggestedRaw = cleanField(readSection(body, 'Suggested YouTube URL'))
  const typeRaw = cleanField(readSection(body, 'Link Type'))
  const notesRaw = cleanField(readSection(body, 'Notes'))
  const confirmation = readSection(body, 'Confirmation')

  if (!EXERCISE_ID_PATTERN.test(exerciseId)) {
    throw new Error('Exercise ID is missing or invalid.')
  }
  if (!exerciseName) throw new Error('Exercise Name is required.')
  if (!suggestedRaw) throw new Error('Suggested YouTube URL is required.')
  if (!new RegExp(`-\\s*\\[[xX]\\]\\s*${escapeRegExp(CONFIRMATION)}`, 'u').test(confirmation)) {
    throw new Error('Confirm that the video is public and accurately demonstrates the exercise.')
  }

  let type
  if (typeRaw && !['not specified', 'none', '_no response_'].includes(typeRaw.toLowerCase())) {
    if (typeRaw !== 'top_pick' && typeRaw !== 'alternative') {
      throw new Error('Link Type must be top_pick or alternative.')
    }
    type = typeRaw
  }

  const notes = normalizeNotes(notesRaw)
  return {
    exerciseId,
    exerciseName,
    currentPrimaryUrl: isEmptyField(currentRaw) ? null : normalizeYoutubeUrl(currentRaw),
    suggestedUrl: normalizeYoutubeUrl(suggestedRaw),
    ...(type ? { type } : {}),
    ...(notes ? { notes } : {}),
  }
}

export function mergeSuggestionIntoCatalog(catalog, suggestion, title, options = {}) {
  if (!Array.isArray(catalog)) throw new Error('Exercise catalog must be a JSON array.')
  const exerciseIndex = catalog.findIndex((exercise) => exercise.id === suggestion.exerciseId)
  if (exerciseIndex < 0) throw new Error(`Exercise "${suggestion.exerciseId}" was not found in the catalog.`)

  const exercise = catalog[exerciseIndex]
  if (exercise.name.trim().toLowerCase() !== suggestion.exerciseName.trim().toLowerCase()) {
    throw new Error(`Exercise name does not match catalog entry "${exercise.name}".`)
  }

  const currentPrimary = primaryYoutubeUrl(exercise)
  if (
    !options.allowStalePrimary
    && suggestion.currentPrimaryUrl
    && currentPrimary
    && normalizeYoutubeUrl(suggestion.currentPrimaryUrl) !== normalizeYoutubeUrl(currentPrimary)
  ) {
    throw new Error('The current primary video has changed. Refresh the suggestion and submit it again.')
  }

  const suggestedUrl = normalizeYoutubeUrl(suggestion.suggestedUrl)
  const requestedType = suggestion.type ?? (currentPrimary ? 'alternative' : 'top_pick')
  const links = [...(exercise.youtube_links ?? [])]

  if (currentPrimary && !links.some((link) => safelyNormalize(link.url) === safelyNormalize(currentPrimary))) {
    links.unshift({
      title: 'Current primary video',
      url: normalizeYoutubeUrl(currentPrimary),
      type: 'top_pick',
    })
  } else if (currentPrimary) {
    for (let index = 0; index < links.length; index += 1) {
      const link = links[index]
      if (link && safelyNormalize(link.url) === safelyNormalize(currentPrimary)) {
        links[index] = { ...link, type: 'top_pick' }
      }
    }
  }

  if (requestedType === 'top_pick') {
    for (let index = 0; index < links.length; index += 1) {
      const link = links[index]
      if (link?.type === 'top_pick' && safelyNormalize(link.url) !== suggestedUrl) {
        links[index] = { ...link, type: 'alternative' }
      }
    }
  }

  const existingIndex = links.findIndex((link) => safelyNormalize(link.url) === suggestedUrl)
  const existingLink = existingIndex < 0 ? undefined : links[existingIndex]
  const effectiveType = existingLink?.type === 'top_pick' && requestedType !== 'top_pick'
    ? 'top_pick'
    : requestedType
  const suggestedLink = {
    ...(existingLink ?? {}),
    title: existingLink?.title ?? title ?? `${exercise.name} video suggestion`,
    url: suggestedUrl,
    type: effectiveType,
    ...(normalizeNotes(suggestion.notes) || existingLink?.notes
      ? { notes: normalizeNotes(suggestion.notes) || existingLink.notes }
      : {}),
  }
  if (existingIndex < 0) links.push(suggestedLink)
  else links[existingIndex] = suggestedLink

  const updatedExercise = {
    ...exercise,
    youtubeUrl: effectiveType === 'top_pick'
      ? suggestedUrl
      : currentPrimary ?? suggestedUrl,
    youtube_links: links,
  }
  return catalog.map((entry, index) => index === exerciseIndex ? updatedExercise : entry)
}

export function mergeSuggestionIntoCatalogJson(jsonText, suggestion, title, options = {}) {
  const catalog = JSON.parse(jsonText)
  if (!Array.isArray(catalog)) throw new Error('Exercise catalog must be a JSON array.')
  const merged = mergeSuggestionIntoCatalog(catalog, suggestion, title, options)
  const updated = merged.find((exercise) => exercise.id === suggestion.exerciseId)
  if (!updated) throw new Error(`Exercise "${suggestion.exerciseId}" was not found in the catalog.`)

  const range = locateTopLevelExercise(jsonText, suggestion.exerciseId)
  if (!range) throw new Error(`Could not locate "${suggestion.exerciseId}" in the catalog JSON.`)
  const formatted = JSON.stringify(updated, null, 2)
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')
  return jsonText.slice(0, range.start) + formatted + jsonText.slice(range.end)
}

function primaryYoutubeUrl(exercise) {
  return exercise.youtubeUrl
    ?? exercise.youtube_links?.find((link) => link.type === 'top_pick')?.url
    ?? exercise.youtube_links?.[0]?.url
    ?? null
}

function locateTopLevelExercise(jsonText, targetId) {
  let index = jsonText.indexOf('[') + 1
  while (index > 0 && index < jsonText.length) {
    while (/\s|,/u.test(jsonText[index] ?? '')) index += 1
    if (jsonText[index] !== '{') return null
    const start = index
    let depth = 0
    let inString = false
    let escaped = false

    for (; index < jsonText.length; index += 1) {
      const character = jsonText[index]
      if (inString) {
        if (escaped) escaped = false
        else if (character === '\\') escaped = true
        else if (character === '"') inString = false
        continue
      }
      if (character === '"') inString = true
      else if (character === '{') depth += 1
      else if (character === '}') {
        depth -= 1
        if (depth === 0) {
          const end = index + 1
          if (JSON.parse(jsonText.slice(start, end)).id === targetId) return { start, end }
          index = end
          break
        }
      }
    }
    if (depth !== 0) return null
  }
  return null
}

function readSection(body, heading) {
  if (typeof body !== 'string') return ''
  const escapedHeading = escapeRegExp(heading)
  const match = body.match(new RegExp(`^###\\s+${escapedHeading}\\s*\\r?\\n([\\s\\S]*?)(?=\\r?\\n###\\s|$)`, 'mi'))
  return match?.[1]?.trim() ?? ''
}

function cleanField(value) {
  return value.trim().replace(/^`([^`]*)`$/u, '$1').trim()
}

function normalizeNotes(value) {
  if (typeof value !== 'string') return ''
  const notes = value.trim()
  if (!notes || isEmptyField(notes)) return ''
  if (notes.length > 500) throw new Error('Notes must be 500 characters or fewer.')
  return notes
}

function isEmptyField(value) {
  return ['not provided', 'none', '_no response_'].includes(value.trim().toLowerCase())
}

function safelyNormalize(value) {
  try {
    return normalizeYoutubeUrl(value)
  } catch {
    return null
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}
