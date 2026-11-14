/** The choices ComfyUI's `/object_info` lists for a COMBO input, in its older `[[...choices], {}]` shape or its newer `['COMBO', { options }]` shape. */
export const comboOptions = (spec) =>
  Array.isArray(spec?.[0]) ? spec[0] : (spec?.[1]?.options ?? [])
