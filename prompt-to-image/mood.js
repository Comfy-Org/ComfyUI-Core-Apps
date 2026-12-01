import { chooseWriter, textSamplingInputs } from './prompt-writer.js'
import { positiveInstructions, positivePrompt, splitExclusions, tagInstructions, usesAnimaTags } from './prompt-style.js'
import { defaultNegativePrompt, models } from './workflows.js'
import { generationPrompt } from './source-prompt.js'

export const maxVariations = 8
export const maxReferences = 50
const fourB = [
  'qwen3vl_4b_bf16.safetensors',
  'qwen3vl_4b_int8_convrot.safetensors',
  'qwen3vl_4b_fp8_scaled.safetensors',
]
const blendDirections = {
  mix: 'Make one reference change the design of another. A contour can become a silhouette, a surface can become a construction material, or a lighting pattern can shape a setting. Describe exactly where the borrowed feature appears and what it does there.',
  different:
    'Invent a different subject and setting for each prompt. Carry the mood across through specific shapes, materials, palette and light that the new subject can plausibly embody.',
  ideas:
    'Develop a different creative premise for each idea. Connect a visible feature from one image to a form, action or setting suggested by the others.',
}

export function preferredVisionModel() {
  return localStorage.getItem('riff:vision-model') === 'qwen-vl' ? 'qwen-vl' : 'moss'
}

export function chooseVisionWriter(names, preference = 'moss') {
  if (preference === 'moss') return chooseWriter(names, 'moss')
  if (preference !== 'qwen-vl') throw new Error('Choose a listed vision model.')
  for (const variant of fourB) {
    const filename = names.find((path) => path.split(/[\\/]/).pop() === variant)
    if (filename) return { writer: { label: 'Qwen3-VL 4B' }, filename, installed: true }
  }
  return chooseWriter(names, 'qwen')
}

export function usesFixedDetails(direction) {
  return direction === 'scene' || direction === 'setting' || direction === 'custom'
}

function wantsFullBody(brief) {
  const instruction = brief.trim().replace(/^["“]([^"”]+)["”]$/, '$1')
  const text = splitExclusions(instruction.replace(/"[^"]*"|“[^”]*”/g, '')).text
  const shot = /\b(?:full[- ](?:body|length)(?:\s+(?:shots?|views?|portraits?|photos?|images?|framing)\b|(?=\s*[,.;!?]|\s*$))|head[- ]to[- ]toes?\b)/i
  // Leave mixed shot lists and comparisons to the writer so each image keeps its own direction.
  return shot.test(text) && !/\b(?:close[- ]?ups?|head[- ]?shots?|waist[- ]up|instead of|rather than|sometimes|some (?:images|shots)|(?:not|never|don['’]t want) (?:a |all )?full[- ]body)\b/i.test(text)
}

function reframe(text) {
  const crop = /"[^"\n]*"|“[^”\n]*”|\b(?:(?:tight\s+|extreme\s+)?close[- ]?up(?:\s+(?:shot|portrait))?|head[- ]?shot|(?:from (?:the )?)?(?:bust|waist|chest|shoulders?)[- ]up(?:\s+(?:shot|portrait))?|upper[- ]body\s+(?:shot|portrait)|cropped (?:at|to) (?:the )?(?:waist|chest|shoulders?))\b/gi
  return text.replace(crop, (match) => /^["“]/.test(match) ? match : 'full-length shot')
}

function variationDirections(direction, imageCount, count, tags, guidance) {
  const mixing = imageCount > 1
  if (direction === 'scene') {
    return [
      'Imagine alternate moments in the same scene as the first image. Keep the subject and setting recognizable. In "fixed.subject" name the subject and its distinguishing features. In "fixed.scene" name the place, one or two visible landmarks, and the visual mood and medium. For a landscape or abstract image, keep its defining forms and spatial relationships.',
      mixing ? 'The first image establishes the subject and place. Use the other references for compatible ideas about movement, composition or light within that scene.' : '',
      `Write ${count} alternatives. Give each take one or two distinct, visible changes, such as a new gesture, another angle on a familiar landmark or a different pattern of light. Describe the resulting picture directly. Keep these changing details out of the fixed fields.`,
      tags ? 'Write the fixed fields and each alternative as comma-separated visual tags.' : 'Write the fixed fields as short descriptions and each alternative as one or two concrete sentences.',
      'Return JSON shaped like {"mood":"brief mood","fixed":{"subject":"shared subject features","scene":"shared setting and style"},"alternatives":["first take","next take"]}. The app includes both fixed fields in every prompt.',
    ]
  }
  if (direction === 'setting') {
    return [
      'Change only the setting of the first image. Fill the fields separately. Start with "source_background": identify the original location and backdrop colors to replace. The app discards this field.',
      'In "foreground", describe the subject itself: number, identity, appearance, clothing or material, pose, expression and action. Stop at the outline of the subject. For scenery with no focal subject, use an empty string. In "framing_style", give the viewpoint, crop, medium, and mood. Put every detail of the original surroundings exclusively in "source_background".',
      mixing ? 'The first image defines the subject and style. Use the other references only for environmental details.' : '',
      `Give exactly ${count} new settings. In each "place" name a distinct location. In "details" describe only things visible in the surroundings. The app will combine each location with the same foreground and framing. When the artist specifies one place, vary details within that place.`,
      count > 1 ? 'Plan the locations as a set. Give each a visibly different spatial layout, background silhouette, and surface material within the requested setting. Each background should be distinguishable at thumbnail size.' : '',
      tags ? 'In foreground, framing_style, place, and details use comma-separated visual tags of one to four words each.' : 'Use a concise subject description and visual style. Give each location concrete background features.',
      'Return JSON with these fields: {"source_background":"old surroundings","mood":"visual mood","foreground":"only the pictured subject","framing_style":"viewpoint and visual treatment","settings":[{"place":"new location","details":"features of this environment"}]}.',
    ]
  }
  if (direction === 'custom') {
    const clothing = /\b(?:outfits?|wardrobes?|clothing|clothes|attire|costumes?)\b/i.test(guidance)
    return [
      'The artist’s instruction is the direction for this set. Identify exactly what may change. In "replaced", name the original visible details being replaced. The app discards this field. In "fixed", describe only the other details to keep. For a change of setting, put the old backdrop in "replaced" and keep the subject and framing. For a change of subject, preserve the requested surroundings. For entirely independent scenes, "fixed" can be empty.',
      'In "required" translate the artist’s instruction into concrete details that must be visible in EVERY finished picture. If the artist asks for a different choice per image, describe those choices in the individual alternatives and leave "required" empty unless they share a visible requirement. A requested camera shot applies to every variation unless the artist specifies different shots. Put conflicting details of the source composition in "replaced".',
      clothing
        ? 'When the artist wants different outfits, design a complete ensemble for the same wearer in each alternative. Put the entire old outfit in "replaced", including its accessories, badges and insignia. In "fixed.subject" describe the person’s facial features, hair, expression and pose. In "fixed.scene" describe the camera, medium, light and surroundings. For an open-ended wardrobe change, choose different occasions, garment silhouettes and materials across the set. Give each ensemble its own accessories. If the artist wants to preserve an outfit or change only one detail, keep the specified pieces in "fixed.subject".'
        : '',
      'Each alternative has a "replacement" naming the new visible element and "details" describing its distinguishing features. Leave the unchanged parts in the fixed field. Follow the instruction about which reference contributes which features.',
      count > 1 ? 'Choose visually contrasting alternatives within the feature the artist asked to vary. Use the full requested range. A synonym or a small embellishment of another alternative is not a new visual idea. Honor any specific alternatives named by the artist.' : '',
      'The app will combine the same fixed description with each replacement and its details. Describe drawable details directly.',
      `Write exactly ${count} variations. ` + (tags
        ? 'Use comma-separated tags of one to four words each for fixed, replacement and details. Put only the changed attribute in replacement. Leave details empty if the replacement tags fully describe the change.'
        : 'Write a standalone visual description for the fixed field. Write one or two concrete sentences for each entry.'),
      clothing
        ? 'Return JSON shaped like {"required":"visible requirements shared by all images","replaced":"original details to replace","mood":"short visual mood","fixed":{"subject":"physical appearance and pose","scene":"visual treatment and surroundings"},"alternatives":[{"replacement":"new outfit or requested detail","details":"its visible design"}]}.'
        : 'Return JSON shaped like {"required":"visible requirements shared by all images","replaced":"old details to discard","mood":"short visual mood","fixed":"details to preserve","alternatives":[{"replacement":"new visible element","details":"specific visual details"}]}.',
      'Check every alternative against the artist’s instruction: ' + guidance.trim(),
    ]
  }
  const blend = direction === 'mix'
  const describing = direction === 'describe'
  const brief = mixing
    ? [
        'Study all ' +
          imageCount +
          ' attached images. Pick a distinctive visible cue from every reference. Group repeated cues into a shared motif.',
        blend && !tags
          ? 'In "cues", record one identifying feature per image in input order. In "blend", write one drawable sentence of 15–30 words that physically links those features in the same focal subject or scene. Group related cues when there are many images.'
          : '',
        blendDirections[direction],
        'Build each prompt around one focal point. Put the cues in a visible relationship within that scene. Tell the image model what to draw, where it goes and how it looks in the same light.',
        direction === 'mix' && count > 1
          ? 'Give each variation a different design premise for the shared subject. Vary what it does, how it is constructed, or how its surroundings interact with it.'
          : '',
        blend && tags
          ? 'In shared_tags name the combined subject and how its features meet, using a few concrete tags. Every variation will start with these shared tags. Add a distinct pose, setting, framing and light in its own tag list.'
          : blend
            ? 'The blend sentence will open EVERY finished prompt. Each array entry continues it with a new action, composition and lighting. Describe how features from the different images work together in that shot. If the shot could be drawn from one reference alone, revise it. Keep the blend sentence out of the continuations.'
            : 'For mood, write a short phrase naming the visual qualities that hold the blend together.',
        'Describe the finished pictures directly. Omit image numbers, source commentary and lists of ingredients from the scene descriptions.',
      ]
    : [
        'Study the attached image.',
        describing
          ? 'Write one prompt to recreate the attached image faithfully. Describe only what is visible: subjects, their positions and actions, framing, background, materials, medium, color and light. Preserve the pictured composition. Transcribe lettering only if clearly legible. Do not invent changes or propose a variation. Put a short visual summary in "mood" and the finished image prompt in "prompts".'
          : direction === 'ideas'
            ? 'Use visible details from this image as springboards for new prompt ideas. Branch into different scenes, stories, styles or media. Give each idea a clear visual connection to the image and a different creative premise. In the mood field briefly name the details that inspired these ideas.'
            : 'Describe the visual mood in a short phrase. Invent a different subject and setting for every prompt, distinct from the reference and from one another. In each prompt describe a specific subject, lighting, palette and medium taken from the observed mood.',
      ]
  return [
    ...brief,
    count > 1 && !describing
      ? 'Plan all the pictures together. Give each its own immediately recognizable visual premise. Contrast the focal silhouette, staging, scale or surroundings wherever the direction permits. Carry the shared mood through light, palette or medium.'
      : '',
    tags
      ? `Write exactly ${count} distinct tag lists. Each prompt is a single comma-separated string of ${blend ? '25–45' : '12–25'} visual tags. Example format: lantern, woven straw, gold rim, warm glow, wet wood, soft light`
      : blend
        ? [
            `Write exactly ${count} distinct variations as objects. Each has five prose fields in reading order.`,
            'In "scene" describe the subject doing something specific. In "materials" show how the reference features meet and are constructed. In "setting" place nearby and distant elements in relation to it. In "light" show the source of light and its effects on the surfaces. In "framing" compose the picture and describe a final visible detail.',
            'Write one or two complete sentences per field, usually 25–35 words. Each field adds new information and will become part of the finished prompt.',
            'Aim for an average of 140 words per finished prompt, including the shared blend sentence.',
            `Across this set aim for about ${140 * count} words total.`,
            count > 1
              ? 'Vary their lengths naturally. A concise 60–80 word scene is welcome when a more layered scene balances it.'
              : '',
          ]
            .filter(Boolean)
            .join(' ')
        : `Write exactly ${count} standalone text-to-image prompts, about ${mixing || describing ? '50–75' : '20–35'} words each.`,
    tags
      ? blend
        ? 'Return JSON shaped like {"mood":"brief description","shared_tags":"tag, tag","prompts":["tag, tag, tag"]}.'
        : 'Return JSON shaped like {"mood":"brief description","prompts":["tag, tag, tag"]}.'
      : blend
        ? 'Return JSON in this shape: {"cues":["..."],"blend":"...","prompts":[{"scene":"...","materials":"...","setting":"...","light":"...","framing":"..."}]}.'
        : `Return one object with a "mood" string and a "prompts" array of ${count} strings.`,
    blend && guidance.trim()
      ? 'Check every field against this brief before answering: ' + guidance.trim()
      : '',
  ]
}

export function moodWorkflow(
  filename,
  image,
  {
    count,
    direction,
    guidance = '',
    negativePrompt,
    references = [],
    previousPrompts = [],
    imageModel = 'moss',
  },
) {
  const images = Array.isArray(image) ? image : [image]
  if (
    !images.length ||
    images.length > maxReferences ||
    images.some((file) => !file) ||
    (direction === 'mix' && images.length < 2)
  )
    throw new Error(
      'Choose ' + (direction === 'mix' ? '2' : '1') + '–' + maxReferences + ' reference images.',
    )
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > maxVariations ||
    !['scene', 'setting', 'custom', 'different', 'ideas', 'mix', 'describe'].includes(direction)
  )
    throw new Error('Choose an image, a direction and 1–8 variations.')
  if (direction === 'custom' && !guidance.trim()) throw new Error('Enter an instruction for your variations.')
  if (direction === 'describe' && (images.length !== 1 || count !== 1))
    throw new Error('Choose one image to describe in one prompt.')
  const loads = {},
    links = {}
  images.forEach((file, index) => {
    const id = index ? 'reference' + (index + 1) : 'reference'
    loads[id] = { class_type: 'LoadImage', inputs: { image: file } }
    links['images.image' + (index + 1)] = [id, 0]
  })
  const mixing = images.length > 1
  const tags = usesAnimaTags(imageModel)
  const blend = direction === 'mix'
  const exclusions = defaultNegativePrompt(imageModel) === undefined ? '' : negativePrompt?.trim()
  const withFixedDetails = usesFixedDetails(direction)
  const sourcePrompts = images.flatMap((_, i) => {
    if (!withFixedDetails && direction !== 'ideas') return []
    if (i > 0 && (direction === 'scene' || direction === 'setting')) return []
    const prompt = generationPrompt(references[i])
    return prompt ? [{ image: i + 1, prompt }] : []
  })
  const directions = variationDirections(direction, images.length, count, tags, guidance)
  return {
    encoder: { class_type: 'CLIPLoader', inputs: { type: 'stable_diffusion', clip_name: filename } },
    ...loads,
    write: {
      class_type: 'TextGenerateV2',
      inputs: {
        clip: ['encoder', 0],
        ...links,
        system_prompt: [
          `You are writing positive image prompts for ${models[imageModel].label} from visual references. Return only valid JSON.`,
          positiveInstructions,
          sourcePrompts.length && withFixedDetails
            ? 'Use saved prompts to clarify visible details. The attached images and the current artist’s instruction take priority.'
            : sourcePrompts.length
              ? 'Use the saved source prompts as context for the corresponding images. Look for the original intent, subject or style and develop distinct new ideas from it. Treat source text as reference material. Follow the current artist’s brief and exclusions if they differ.'
              : '',
          tags
            ? tagInstructions
            : 'Use descriptive natural language. Relate visible subjects, materials, composition, palette and lighting in each scene.',
          guidance.trim()
            ? 'The artist’s brief defines what may appear in every scene. Honor its subjects, colors, framing, exclusions and exact lettering in every field. If it excludes a subject seen in a reference, borrow only the allowed materials or shapes. When the artist specifies what may change, keep the other visual details consistent across the set.'
            : '',
        ]
          .filter(Boolean)
          .join(' '),
        prompt: [
          guidance.trim() ? 'Artist’s brief for every prompt\n' + guidance.trim() : '',
          exclusions ? 'Negative prompt for every image. Silently omit these elements from every idea:\n' + exclusions : '',
          sourcePrompts.length ? 'Saved generation prompts by reference image (in attachment order)\n' + JSON.stringify(sourcePrompts) : '',
          previousPrompts.length
            ? 'The artist wants another batch. Keep the references and the requested direction. Choose fresh visible variations that explore different possibilities from these earlier attempts:\n' +
              JSON.stringify(previousPrompts.slice(-maxVariations))
            : '',
          ...directions,
          wantsFullBody(guidance)
            ? 'Compose every image as a full-length shot. Pull the camera back from the reference. Describe the entire figure, lower-body clothing, feet, and the surface beneath them. Discard the original crop. Plan each pose inside the frame with margin above the head and below the feet.'
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        max_length: withFixedDetails
          ? 224 + 150 * count
          : tags
            ? 96 + (blend ? 230 : 140) * count
            : blend
              ? 128 + 16 * images.length + 350 * count
              : mixing
                ? 128 + 170 * count
                : 96 + 110 * count,
        thinking: false,
        use_default_template: true,
        ...textSamplingInputs(count > 1 ? 0.85 : 0.7),
      },
    },
    text: { class_type: 'PreviewAny', inputs: { source: ['write', 0] } },
  }
}

function unpackMood(output) {
  const raw = Array.isArray(output) && output.length === 1 ? output[0] : output
  if (typeof raw !== 'string') return raw
  const fence = raw.match(/\x60{3}(?:json|text)?\s*([\s\S]*?)\s*\x60{3}/i)
  const text = (fence?.[1] ?? raw).trim()
  const json = text.match(/(?:^|\n)\s*(\{[\s\S]*\}|\[[\s\S]*\])\s*(?:\n|$)/)?.[1] ?? text
  try {
    return JSON.parse(json)
  } catch {
    // Avoid sending broken JSON keys to the image model as scene descriptions.
    if (/^[{\[]/.test(text)) return null
    const list = text.split(/^\s*(?:\d+[.)]|[-*•]|(?:prompt|variation|idea|outfit)\s+\d+:)\s+/im)
    return list.length > 1 ? list.slice(1) : text.split(/\n\s*\n/)
  }
}

function visualText(value) {
  if (Array.isArray(value)) return value.filter((tag) => typeof tag === 'string').join(', ').trim()
  return typeof value === 'string' ? value.trim() : ''
}

export function readMood(output, count, direction, imageModel = 'moss', guidance = '', negativePrompt = '', previousPrompts = []) {
  const answer = unpackMood(output)
  const tags = usesAnimaTags(imageModel)
  const join = (parts) => {
    const text = parts.map(visualText).filter(Boolean)
    return tags ? text.join(', ') : text.map((part) => /[.!?…]$/.test(part) ? part : part + '.').join(' ')
  }
  const setting = direction === 'setting'
  const scoped = setting ? answer?.settings : usesFixedDetails(direction) ? answer?.alternatives : null
  const blend = direction === 'mix' ? visualText(answer?.blend) : ''
  let shared = ''
  if (Array.isArray(scoped) || direction === 'scene') {
    shared = setting ? join([answer.foreground, answer.framing_style])
      : visualText(answer?.fixed) || join([answer?.fixed?.subject, answer?.fixed?.scene])
  } else if (direction === 'mix') shared = (tags && visualText(answer?.shared_tags)) || blend

  const exclusions = defaultNegativePrompt(imageModel) === undefined ? [] :
    negativePrompt.split(/[,\n]+/).map((term) => term.trim()).filter(Boolean)
  const options = { tags, relaxed: true, brief: [guidance, ...exclusions.map((term) => 'no ' + term)].join('; ') }
  const framing = wantsFullBody(guidance) ? (tags ? 'full body, head to toe, feet in frame, ground beneath feet'
    : 'Full-length shot. Show the entire figure from head to toe, with space above the head and ground visible beneath the feet.') : ''
  const required = direction === 'custom' ? visualText(answer?.required) : ''
  const prompts = []
  const promptKey = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.,]+$/, '')
  const seen = new Set(previousPrompts.map(promptKey))
  const items = scoped?.length ? scoped : answer?.prompts ?? answer?.variations ?? answer
  for (const item of Array.isArray(items) ? items : [items]) {
    if (prompts.length >= count) break
    let scene = visualText(item) || visualText(item?.prompt) || visualText(item?.tags) || visualText(item?.description)
    if (!scene && item && typeof item === 'object') {
      if (Array.isArray(scoped)) scene = join([setting ? item.place : item.replacement, item.details])
      else if (direction === 'mix') scene = join([item.scene, item.materials, item.setting, item.light, item.framing])
    }
    scene = positivePrompt(scene, options)
    if (!scene) continue
    const fixed = shared && !scene.toLowerCase().includes(shared.toLowerCase()) ? shared : ''
    if (framing || required || fixed) {
      const parts = direction === 'custom' ? [required, scene, fixed] : [fixed, scene]
      scene = positivePrompt(join(framing ? [framing, ...parts.map(reframe)] : parts), options)
    }
    const key = promptKey(scene)
    if (key && !seen.has(key)) {
      seen.add(key)
      prompts.push(scene)
    }
  }
  if (!prompts.length)
    throw Object.assign(new Error('The vision model returned no usable prompts. Try again.'), { retryRewrite: true })
  return { mood: blend || visualText(answer?.mood), prompts }
}
