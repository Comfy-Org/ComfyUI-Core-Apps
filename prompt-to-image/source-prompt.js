export function generationPrompt(entry) {
  return entry?.settings?.prompt?.trim() || entry?.importedPrompt
}

function nativePositivePrompt(graph) {
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) return
  const prompts = new Set()
  for (const node of Object.values(graph)) {
    const link = node?.inputs?.positive
    if (!Array.isArray(link) || link[1] !== 0) continue
    const encoder = graph[link[0]]
    let text
    if (encoder?.class_type === 'CLIPTextEncode') text = encoder.inputs?.text
    if (['TextEncodeQwenImage21', 'MiniMaxH3ImageConditioning'].includes(encoder?.class_type))
      text = encoder.inputs?.prompt
    if (typeof text === 'string' && text.trim()) prompts.add(text.trim())
  }
  if (prompts.size === 1) return prompts.values().next().value
}

// Native SaveImage writes an uncompressed "prompt" text chunk before the pixels.
// Read just the metadata so large imports never need a second full image buffer.
export async function embeddedGenerationPrompt(file) {
  if (file.type !== 'image/png') return
  const decoder = new TextDecoder()
  for (let offset = 8; offset + 12 <= file.size;) {
    const header = await file.slice(offset, offset + 15).arrayBuffer()
    const length = new DataView(header).getUint32(0)
    const next = offset + length + 12
    if (next > file.size) return
    const type = decoder.decode(new Uint8Array(header, 4, 4))
    if (type === 'IDAT' || type === 'IEND') return
    if (type === 'tEXt' && length > 7 && decoder.decode(new Uint8Array(header, 8)) === 'prompt\0') {
      const data = await file.slice(offset + 15, next - 4).text()
      let graph
      try {
        graph = JSON.parse(data)
      } catch {
        return
      }
      return nativePositivePrompt(graph)
    }
    offset = next
  }
}
