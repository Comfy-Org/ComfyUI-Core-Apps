/** The `cause` of a ComfyUI error that ran out of the GPU's memory or of the computer's, else nothing. */
export function memoryCause({ exception_type: type, exception_message: text }) {
  if (/OutOfMemoryError$/.test(type) || /\bout of memory\b/i.test(text))
    return { cause: 'memory' }
  return /MemoryError$/.test(type) || /DefaultCPUAllocator/.test(text)
    ? { cause: 'ram' }
    : {}
}
