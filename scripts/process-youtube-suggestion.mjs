import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import {
  mergeSuggestionIntoCatalog,
  mergeSuggestionIntoCatalogJson,
  parseSuggestionIssueBody,
} from './youtube-suggestion.mjs'

const catalogPath = 'src/data/exercises.json'
const repo = process.env.GITHUB_REPOSITORY ?? ''
const issueNumber = process.env.ISSUE_NUMBER ?? ''
const baseBranch = process.env.BASE_BRANCH ?? ''
const issueCommentMarker = `<!-- youtube-link-suggestion:${issueNumber} -->`

function run(command, args, options = {}) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    }).trim()
  } catch (error) {
    const details = error.stderr?.toString().trim() || error.message
    throw new Error(`${command} ${args[0] ?? ''} failed: ${details}`)
  }
}

function githubApi(path, args = []) {
  return run('gh', ['api', path, ...args])
}

async function tryYoutubeTitle(url) {
  const endpoint = new URL('https://www.youtube.com/oembed')
  endpoint.searchParams.set('url', url)
  endpoint.searchParams.set('format', 'json')
  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error(`oEmbed returned HTTP ${response.status}`)
    const data = await response.json()
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null
  } catch (error) {
    console.warn(`YouTube title lookup was unavailable; continuing with a fallback title: ${error.message}`)
    return null
  }
}

function postOrUpdateIssueComment(body) {
  const comments = JSON.parse(githubApi(`repos/${repo}/issues/${issueNumber}/comments?per_page=100`))
  const existing = comments.find((comment) => comment.body?.includes(issueCommentMarker))
  const method = existing ? 'PATCH' : 'POST'
  const endpoint = existing
    ? `repos/${repo}/issues/comments/${existing.id}`
    : `repos/${repo}/issues/${issueNumber}/comments`
  githubApi(endpoint, ['--method', method, '-f', `body=${issueCommentMarker}\n${body}`])
}

function closeIssueAfterPullRequest(pullRequestUrl) {
  postOrUpdateIssueComment(`Created or updated [a pull request](${pullRequestUrl}); this suggestion issue is now closed.`)
  githubApi(`repos/${repo}/issues/${issueNumber}`, [
    '--method',
    'PATCH',
    '-f',
    'state=closed',
    '-f',
    'state_reason=completed',
  ])
}

function getIssueBody() {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (eventPath) {
    const event = JSON.parse(readFileSync(eventPath, 'utf8'))
    if (typeof event.issue?.body === 'string') return event.issue.body
  }
  const issue = JSON.parse(githubApi(`repos/${repo}/issues/${issueNumber}`))
  if (typeof issue.body !== 'string') throw new Error('The selected GitHub issue has no body.')
  return issue.body
}

function findOpenPullRequest(branch) {
  const result = JSON.parse(run('gh', [
    'pr',
    'list',
    '--state',
    'open',
    '--head',
    branch,
    '--json',
    'number,url',
  ]))
  return result[0] ?? null
}

function prepareBranch(branch) {
  run('git', ['fetch', 'origin', baseBranch])
  const remoteBranch = run('git', ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`])
  if (remoteBranch) {
    run('git', ['fetch', 'origin', `refs/heads/${branch}`])
    run('git', ['checkout', '-B', branch, 'FETCH_HEAD'])
    run('git', ['merge', '--no-edit', `origin/${baseBranch}`])
  } else {
    run('git', ['checkout', '-b', branch, `origin/${baseBranch}`])
  }
}

async function main() {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repo)) {
    throw new Error('GITHUB_REPOSITORY must have the owner/repository format.')
  }
  if (!/^\d+$/u.test(issueNumber)) throw new Error('ISSUE_NUMBER must be a positive issue number.')
  if (!/^[A-Za-z0-9._/-]+$/u.test(baseBranch)) throw new Error('BASE_BRANCH is invalid.')

  let suggestion
  try {
    suggestion = parseSuggestionIssueBody(getIssueBody())
  } catch (error) {
    postOrUpdateIssueComment(`Suggestion validation failed: ${error.message}`)
    return
  }

  run('git', ['fetch', 'origin', baseBranch])
  const baseCatalog = JSON.parse(run('git', ['show', `origin/${baseBranch}:${catalogPath}`]))
  try {
    mergeSuggestionIntoCatalog(baseCatalog, suggestion)
  } catch (error) {
    postOrUpdateIssueComment(`Suggestion validation failed: ${error.message}`)
    return
  }

  const title = await tryYoutubeTitle(suggestion.suggestedUrl)
    ?? `${suggestion.exerciseName} video suggestion`
  const branch = `automation/video-suggestion-${suggestion.exerciseId}`
  prepareBranch(branch)

  const currentCatalog = readFileSync(catalogPath, 'utf8')
  const updatedCatalog = mergeSuggestionIntoCatalogJson(
    currentCatalog,
    suggestion,
    title,
    { allowStalePrimary: true },
  )
  writeFileSync(catalogPath, updatedCatalog)

  if (!run('git', ['status', '--porcelain', '--', catalogPath])) {
    const existingPullRequest = findOpenPullRequest(branch)
    if (existingPullRequest) {
      closeIssueAfterPullRequest(existingPullRequest.url)
    } else {
      postOrUpdateIssueComment('This video link is already present in the catalog; no pull request was needed.')
    }
    return
  }

  run('git', ['config', 'user.name', 'github-actions[bot]'])
  run('git', ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'])
  run('git', ['add', catalogPath])
  run('git', ['commit', '-m', `Update YouTube link for ${suggestion.exerciseId}`])
  run('git', ['push', '--set-upstream', 'origin', branch])

  const pullRequestBody = [
    `Automated video suggestion from [issue #${issueNumber}](https://github.com/${repo}/issues/${issueNumber}).`,
    '',
    `Closes #${issueNumber}.`,
    '',
    `- Exercise: ${suggestion.exerciseName} (\`${suggestion.exerciseId}\`)`,
    `- Suggested link: ${suggestion.suggestedUrl}`,
    `- Type: ${suggestion.type ?? 'alternative (default)'}`,
    '',
    'Please review the video and metadata before merging. Merging updates the static catalog; it does not change anyone’s local preview before deployment.',
  ].join('\n')
  const existingPullRequest = findOpenPullRequest(branch)
  let pullRequestUrl
  if (existingPullRequest) {
    run('gh', [
      'pr',
      'edit',
      String(existingPullRequest.number),
      '--title',
      `Update YouTube links for ${suggestion.exerciseName}`,
      '--body',
      pullRequestBody,
    ])
    pullRequestUrl = existingPullRequest.url
  } else {
    pullRequestUrl = run('gh', [
      'pr',
      'create',
      '--base',
      baseBranch,
      '--head',
      branch,
      '--title',
      `Update YouTube links for ${suggestion.exerciseName}`,
      '--body',
      pullRequestBody,
    ])
  }

  closeIssueAfterPullRequest(pullRequestUrl)
}

main().catch((error) => {
  console.error(error)
  try {
    postOrUpdateIssueComment(`Automation could not complete this suggestion: ${error.message}`)
  } catch (commentError) {
    console.error(`Could not post the issue summary comment: ${commentError.message}`)
  }
  process.exitCode = 1
})
