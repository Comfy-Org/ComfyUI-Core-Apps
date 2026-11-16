function outputFor(mb, format) {
  if (format === mb.QTFF) return new mb.MovOutputFormat({ fastStart: 'in-memory' })
  if (format === mb.WEBM) return new mb.WebMOutputFormat()
  if (format === mb.MATROSKA) return new mb.MkvOutputFormat()
  return new mb.Mp4OutputFormat({ fastStart: 'in-memory' })
}

async function copyPackets(sink, first, out, decoderConfig, zero, past) {
  let meta = { decoderConfig }
  for await (const packet of sink.packets(first)) {
    if (past(packet)) break
    if (packet.timestamp < zero) continue
    await out.add(packet.clone({ timestamp: packet.timestamp - zero }), meta)
    meta = undefined
  }
}

/**
 * The part of a clip from `from` to `to` seconds as its own smaller file, copied without re-encoding:
 * `{ blob, ext, offset }`, where `offset` is the time in the new file that matches `from`.
 * Null when this browser can't read or write the clip's format, so the caller can send the whole clip.
 */
export async function cutPart(blob, from, to) {
  const mb = await import('../vendor/mediabunny.min.mjs')
  const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS })
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) return null
    const audio = await input.getPrimaryAudioTrack()
    const format = outputFor(mb, await input.getFormat())
    const codecs = format.getSupportedCodecs()
    if ([video, audio].some((track) => track && !codecs.includes(track.codec))) return null
    const frames = new mb.EncodedPacketSink(video)
    const key = await frames.getKeyPacket(from, { verifyKeyPackets: true })
    if (!key) return null
    const zero = key.timestamp
    const sounds = audio ? new mb.EncodedPacketSink(audio) : null
    const firstSound = sounds ? ((await sounds.getPacket(zero)) ?? (await sounds.getFirstPacket())) : null
    const output = new mb.Output({ format, target: new mb.BufferTarget() })
    const videoOut = new mb.EncodedVideoPacketSource(video.codec)
    output.addVideoTrack(videoOut, { rotation: await video.getRotation() })
    const audioOut = firstSound ? new mb.EncodedAudioPacketSource(audio.codec) : null
    if (audioOut) output.addAudioTrack(audioOut)
    await output.start()
    const copies = [copyPackets(frames, key, videoOut, await video.getDecoderConfig(), zero, (p) => p.type === 'key' && p.timestamp >= to)]
    if (audioOut) copies.push(copyPackets(sounds, firstSound, audioOut, await audio.getDecoderConfig(), zero, (p) => p.timestamp >= to))
    await Promise.all(copies)
    await output.finalize()
    return { blob: new Blob([output.target.buffer], { type: await output.getMimeType() }), ext: format.fileExtension.replace(/^\./, ''), offset: Math.max(0, from - zero) }
  } catch {
    return null
  } finally {
    input.dispose()
  }
}
