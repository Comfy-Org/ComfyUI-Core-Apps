import { defaultNegativePrompt, installedFilename, models } from './workflows.js'
import { positiveInstructions, positivePrompt, preservedDetails, splitExclusions, tagInstructions, usesAnimaTags } from './prompt-style.js'

function shared(model, label, aliases = []) {
  const file = models[model].files.find(({ folder }) => folder === 'text_encoders')
  return { model, label, file, names: [file.name, ...(file.aliases ?? []), ...aliases] }
}

export const writers = [
  shared('qwen', 'Qwen3-VL 8B', ['qwen3vl_8b_fp8_scaled.safetensors']),
  shared('moss', 'Qwen3.5 9B'),
  shared('anima', 'Qwen3 0.6B', ['qwen_0.6b.safetensors']),
]

export function chooseWriter(names, preference = 'auto') {
  const candidates = writers.filter((w) =>
    preference === 'auto' ? w.model !== 'anima' : w.model === preference,
  )
  if (!candidates.length) throw new Error('Choose a listed prompt writer.')
  for (const writer of candidates) {
    const filename = installedFilename(names, writer.names)
    if (filename) return { writer, filename, installed: true }
  }
  const writer = candidates[0]
  return { writer, filename: writer.file.name, installed: false }
}

const examples = {
  tags: [
    [
      'A cat on a garden wall',
      'cat, calico, sitting, stone wall, garden, flowers, outdoors, dappled sunlight, green foliage, depth of field',
    ],
    [
      'Night train in the rain',
      'train, railroad tracks, night, rain, wet pavement, reflection, city lights, wide shot, scenery, overhead wires',
    ],
  ],
  create: [
    [
      'A garden gate',
      'Morning sunlight slips between apple blossoms and falls across a blue wooden gate. Its weathered hinges sit in mossy stone pillars beside a curved gravel path.',
    ],
    [
      'A pottery cup',
      'On a folded linen napkin rests a handmade cup. Soft afternoon light catches the fine crackle of the pale blue glaze in a close overhead view.',
    ],
  ],
  edit: [
    [
      'Make it dusk',
      'Shift the scene into blue hour with cooler highlights and longer shadows. Retain the subjects, textures, and framing while changing the light.',
    ],
    [
      'Change the table to oak',
      'Give the tabletop warm honey tones and the fine grain of natural oak. Preserve its shape, the objects resting on it, and the direction of the light.',
    ],
  ],
  compactTags: [
    [
      'calico cat, sitting, stone wall, garden, flowers, outdoors, dappled sunlight, green foliage',
      'calico cat, garden wall, flowers, sunlight',
    ],
  ],
  compress: [
    [
      'I would like a close-up photo of a shiny blue ceramic cup on a linen napkin in warm light from the window.',
      'Warm window light on glazed blue pottery and linen, photographed close up.',
    ],
    [
      'Please change the sky so it looks like dusk, but keep the same building and do not change where the camera is.',
      'Twilight sky; preserve the architecture and camera angle.',
    ],
  ],
}

export function textSamplingInputs(temperature) {
  // Keep 53 random bits so the seed reaches ComfyUI exactly through JSON.
  const [random] = crypto.getRandomValues(new BigUint64Array(1))
  return {
    sampling_mode: 'on',
    'sampling_mode.temperature': temperature,
    'sampling_mode.top_k': 40,
    'sampling_mode.top_p': 0.9,
    'sampling_mode.min_p': 0.05,
    'sampling_mode.repetition_penalty': 1.08,
    'sampling_mode.presence_penalty': 0,
    'sampling_mode.seed': Number(random >> 11n),
  }
}

export function writerWorkflow(writer, filename, options) {
  const { mode, prompt, action = 'expand', retry = false } = options
  const tags = options.mode === 'create' && usesAnimaTags(options.imageModel)
  const paired = defaultNegativePrompt(options.imageModel) !== undefined
  const edit = mode === 'edit',
    compress = action === 'compress',
    original = prompt.trim()
  const brief =
    original ||
    (edit
      ? 'Suggest one gentle change to the color or lighting while preserving the subject.'
      : 'Invent a family-friendly image of nature, a still life, or a handmade object.')
  const target = compress
    ? Math.max(1, Math.floor(original.length * 0.55))
    : Math.max(180, Math.ceil(original.length * 1.6))
  const context = edit
    ? 'Write an instruction for editing an existing image. Preserve elements outside the requested change.'
    : 'Write a visual prompt for generating an image.'
  const task = !original
    ? 'Invent a complete standalone prompt.'
    : compress
      ? 'Rewrite the entire draft from scratch, using concise language and a new sentence structure. Preserve the important details while eliminating filler.'
      : 'Rewrite the entire draft from scratch with a new opening and sentence structure. Weave new composition, lighting or material details throughout a longer standalone prompt.'
  const instruction = [
    context,
    paired
      ? 'In the positive field describe only the desired image. Preserve exact quoted lettering. Express edit-preservation instructions affirmatively.'
      : !edit ? positiveInstructions : '',
    tags
      ? tagInstructions +
        ' Keep the underscore in explicit score tags. Rewrite the whole list. ' +
        (compress
          ? 'Keep the essential visual tags in a shorter list.'
          : 'Add relevant visible details.')
      : task,
    tags && writer.model !== 'anima' ? 'Use this example only for formatting.\n' + examples.tags[1][1] : '',
    (tags
      ? 'Aim for about '
      : 'Keep the language, subject, constraints, and any exact lettering. Aim for about ') +
      target +
      (paired ? ' characters for the positive field.' : ' characters. Return only the complete new prompt.'),
    paired ? [
      'Return exactly two fields on separate lines. Positive prompt: the complete rewrite.',
      'Negative prompt: comma-separated things the user wants absent or removed, or none.',
      edit
        ? 'For a removal, describe how to fill the cleared area with the surroundings. Keep preserved objects and exact sign text in the positive field only.'
        : 'For “a pier without boats”, describe the pier in the positive field and write boats in the negative field.',
      'Use bare names for exclusions. Omit the existing negative field from your answer. Never invent extra exclusions.',
    ].join(' ') : '',
    typeof retry === 'string' ? 'Correct this problem with the previous response: ' + retry : '',
    retry
      ? 'Try a different phrasing. The replacement must be strictly ' +
        (compress ? 'shorter' : 'longer') +
        ' than the full draft.'
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  const baseModel = writer.model === 'anima'
  const sampleType = tags ? (compress ? 'compactTags' : 'tags') : compress ? 'compress' : mode
  const parsed = paired && splitExclusions(brief)
  const input = paired ? [
    // Separating a clear removal from the edit brief prevents the writer from negating preserved objects.
    edit && parsed.terms.length ? 'Fill any cleared areas naturally. ' + parsed.text : brief,
    parsed.terms.length && 'Things to exclude (negative field only): ' + parsed.terms.join(', '),
    options.negativePrompt?.trim() && 'Already in the negative field: ' + options.negativePrompt,
  ].filter(Boolean).join('\n') : brief
  const ask = baseModel
    ? [
        instruction,
        ...examples[sampleType].map(
          ([draft, rewrite]) => 'Draft: ' + draft + '\n' +
            (paired ? 'Positive prompt: ' + rewrite + '\nNegative prompt: none' : 'Rewrite: ' + rewrite) + ' [END]',
        ),
        ...(paired ? ['Draft: A quiet pier, without boats.\nPositive prompt: ' +
          (tags ? 'wooden pier, still water, reeds, dawn' : 'Dawn light falls across a wooden pier surrounded by still water.') +
          '\nNegative prompt: boats [END]'] : []),
        'Draft: ' + input + (paired ? '\nPositive prompt:' : '\nRewrite:'),
      ].join('\n\n')
    : input
  // Supply the whole draft and enough output space for a full rewrite, up to the native node's token limit.
  const exclusionBudget = paired ? Math.max(48, Math.ceil(original.length / 3)) : 0
  const maxLength = Math.min(32768, Math.max(96, Math.ceil(target * 1.15) + 32 + exclusionBudget))
  return {
    encoder: {
      class_type: 'CLIPLoader',
      inputs: { type: 'stable_diffusion', clip_name: filename },
    },
    write: {
      class_type: 'TextGenerateV2',
      inputs: {
        clip: ['encoder', 0],
        prompt: ask,
        system_prompt: baseModel ? '' : instruction,
        max_length: maxLength,
        thinking: false,
        use_default_template: !baseModel,
        ...textSamplingInputs(0.65),
      },
    },
    text: { class_type: 'PreviewAny', inputs: { source: ['write', 0] } },
  }
}

export function expandedText(output, writer, options = {}, constraints) {
  const { prompt = '', action = 'expand' } = options
  const tags = options.mode === 'create' && usesAnimaTags(options.imageModel)
  const raw = Array.isArray(output) ? output[0] : output
  let text = typeof raw === 'string' ? raw.trim().replace(/^(?:Prompt|Rewrite):\s*/i, '') : ''
  if (writer.model === 'anima') text = text.split(/\s*\[END\]|\n\s*(?:Draft|Idea|Rewrite|Prompt):/i)[0].trim()
  if (text && (options.mode === 'create' || constraints !== undefined)) {
    const brief = [prompt, ...(constraints ?? []).map((term) => 'no ' + term)].join('; ')
    text = positivePrompt(text, { tags, brief, compact: action === 'compress' })
  }
  const original = prompt.trim()
  let issue
  if (!text) issue = 'returned an empty prompt'
  else if (original) {
    const compact = action === 'compress'
    const clean = (value) => value.toLowerCase().replace(/\s+/g, ' ').trim()
    const old = clean(original),
      next = clean(text)
    if (compact ? next.length >= old.length : next.length <= old.length)
      issue = compact ? 'did not shorten the prompt' : 'did not lengthen the prompt'
    else if (
      compact
        ? old.includes(next)
        : old.split(' ').length >= 4 && (next.startsWith(old) || next.endsWith(old))
    )
      issue = 'copied the draft instead of rewriting it'
  }
  if (issue)
    throw Object.assign(new Error(writer.label + ' ' + issue + '. Try again or choose another writer.'), {
      retryRewrite: true,
    })
  return text
}

// Preserve the user's spelling, weighting and whitespace. Append only genuinely new exclusions.
function newExclusions(current, exclusions) {
  const key = (term) => term.trim().replace(/[_\s]+/g, ' ').toLowerCase()
  const present = new Set(current.split(/[,\n]/).map(key))
  const added = []
  for (const term of exclusions) {
    if (present.has(key(term))) continue
    present.add(key(term))
    added.push(term)
  }
  return added
}

export function mergeExclusions(current, exclusions) {
  const added = newExclusions(current, exclusions)
  if (!added.length) return current
  if (!current.trim()) return added.join(', ')
  return current.trimEnd() + (current.trimEnd().endsWith(',') ? ' ' : ', ') + added.join(', ')
}

export function rewrittenPrompts(output, writer, options) {
  if (defaultNegativePrompt(options.imageModel) === undefined)
    return { text: expandedText(output, writer, options) }

  const raw = Array.isArray(output) ? output[0] : output
  const completion = typeof raw === 'string' ? raw.split(/\s*\[END\]/i)[0].trim() : ''
  const boundary = /(?:^|\n)[ \t]*(?:\*\*)?Negative(?:[ _]+(?:prompt|tags))?(?:\*\*)?:(?:\*\*)?[ \t]*/im.exec(completion)
  const positive = (boundary ? completion.slice(0, boundary.index) : completion)
    .replace(/^(?:\*\*)?(?:Positive(?:[ _]+(?:prompt|tags))?|Rewrite)(?:\*\*)?:(?:\*\*)?\s*/i, '').trim()
  const negative = boundary ? completion.slice(boundary.index + boundary[0].length).trim() : ''
  const listed = negative.split(/[,;\n]+/).map((term) => term.trim()
    .replace(/^[-*]\s+/, '').replace(/^(?:no|without|avoid|exclude|omit)[ _]+(?:any[ _]+)?/i, '')
    .replace(/\.$/, '').trim()).filter((term) => term && !/^(?:none|n\/a|null|\[none\])$/i.test(term))
  const draft = splitExclusions(options.prompt)
  const rewrite = splitExclusions(positive)
  const current = options.negativePrompt ?? ''
  const kept = preservedDetails(options.prompt)
  const proposed = newExclusions(current, [...rewrite.terms, ...listed]).filter((term) =>
    !kept.some((phrase) => phrase.includes(' ' + term.toLowerCase() + ' ')),
  )
  const exclusions = newExclusions('', [...draft.terms, ...proposed])
  if (!boundary && !exclusions.length)
    throw Object.assign(new Error('The writer omitted the negative prompt field. Try another rewrite.'), { retryRewrite: true })
  const constraints = mergeExclusions(current, exclusions).split(/[,\n]+/).map((term) => term.trim()).filter(Boolean)
  return { text: expandedText(rewrite.text, writer, options, constraints), exclusions }
}
