const SEEK_PAST = 0.25
const HALF_FRAME = 1 / 48
const MAX_NUDGE = 0.1
const HAVE_FUTURE_DATA = 3
const LEAD_STALL_MS = 120

export function stretchOf(leadDuration, followerDuration) {
  const stretch = followerDuration / leadDuration
  return Number.isFinite(stretch) && stretch > 0.5 && stretch < 2 ? stretch : 1
}

export function followerRate(leadRate, stretch, drift) {
  const nudge = Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, drift * 2))
  return leadRate * stretch * (1 - nudge)
}

export function pairVideos(lead, follower, { retimed = true, offset = 0 } = {}) {
  follower.loop = false
  follower.autoplay = false
  const align = () => {
    const stretch = retimed ? stretchOf(lead.duration, follower.duration) : 1
    const want = lead.currentTime * stretch + offset
    const drift = follower.currentTime - want
    const still = lead.paused || lead.readyState < HAVE_FUTURE_DATA
    if (follower.seeking) {
      follower.playbackRate = lead.playbackRate * stretch
    } else if (still || Math.abs(drift) > SEEK_PAST) {
      if (Math.abs(drift) > HALF_FRAME) follower.currentTime = want
      follower.playbackRate = lead.playbackRate * stretch
    } else {
      follower.playbackRate = followerRate(lead.playbackRate, stretch, drift)
    }
    if (still && !follower.paused) follower.pause()
    if (!still && follower.paused && !follower.ended) follower.play().catch(() => {})
  }
  for (const event of ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'ratechange', 'loadedmetadata'])
    lead.addEventListener(event, align)
  for (const event of ['loadedmetadata', 'play']) follower.addEventListener(event, align)
  if (typeof lead.requestVideoFrameCallback === 'function') {
    let leadShownAt = 0
    const everyLeadFrame = () => {
      leadShownAt = performance.now()
      align()
      lead.requestVideoFrameCallback(everyLeadFrame)
    }
    const everyFollowerFrame = () => {
      if (performance.now() - leadShownAt > LEAD_STALL_MS) follower.pause()
      follower.requestVideoFrameCallback(everyFollowerFrame)
    }
    lead.requestVideoFrameCallback(everyLeadFrame)
    follower.requestVideoFrameCallback(everyFollowerFrame)
  } else {
    lead.addEventListener('timeupdate', align)
  }
}
