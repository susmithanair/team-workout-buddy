import { useState } from 'react'
import { youtubeEmbedUrl, youtubeVideoId } from '../lib/youtube.ts'

export function InlineYoutubePreview({ url, exerciseName }: { url: string; exerciseName: string }) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false)
  const videoId = youtubeVideoId(url)
  const embedUrl = youtubeEmbedUrl(url)

  if (!embedUrl) return null

  return (
    <details className="youtube-preview">
      <summary aria-label={`Toggle inline video for ${exerciseName}`}>
        {videoId && !thumbnailFailed ? (
          <img
            src={`https://img.youtube.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            onError={() => setThumbnailFailed(true)}
          />
        ) : (
          <span className="youtube-preview-fallback">
            <span className="play-mark" aria-hidden="true">▶</span>
            <span><strong>Video preview</strong><small>Thumbnail unavailable · video requires internet</small></span>
          </span>
        )}
        {videoId && !thumbnailFailed && (
          <span className="youtube-preview-play-mark" aria-hidden="true">▶</span>
        )}
        <span className="youtube-preview-close">Close video</span>
      </summary>
      <iframe
        className="youtube-player-frame"
        src={embedUrl}
        title={`${exerciseName} video`}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <a className="youtube-external-link" href={url} target="_blank" rel="noopener noreferrer">
        Open on YouTube ↗
      </a>
    </details>
  )
}
