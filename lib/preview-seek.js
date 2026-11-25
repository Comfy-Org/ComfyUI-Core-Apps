const waiting = new WeakMap()
const watched = new WeakSet()

function watch(video) {
  watched.add(video)
  video.addEventListener('seeking', () => {
    const next = waiting.get(video)
    if (next && video.seeking && video.currentTime !== next.over) waiting.delete(video)
  })
  video.addEventListener('seeked', () => {
    const next = waiting.get(video)
    if (!next) return
    waiting.delete(video)
    if (video.currentTime !== next.time) video.currentTime = next.time
  })
  video.addEventListener('emptied', () => waiting.delete(video))
}

/**
 * Moves a clip preview to `time` with one seek at a time. While the video is still seeking, only the newest time is
 * kept, and the video goes there when the current seek ends, unless something else has moved the video since.
 */
export function seekPreview(video, time) {
  if (!video) return
  if (!watched.has(video)) watch(video)
  if (video.seeking) {
    waiting.set(video, { time, over: video.currentTime })
    return
  }
  waiting.delete(video)
  video.currentTime = time
}
