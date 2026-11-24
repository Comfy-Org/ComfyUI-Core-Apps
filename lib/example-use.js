export const EXAMPLE_USE = 'button[data-example-use], comfy-button[data-example-use]'

export function isExampleUse(target) {
  const button = target?.closest?.(EXAMPLE_USE)
  return !!button?.closest('.card')
}
