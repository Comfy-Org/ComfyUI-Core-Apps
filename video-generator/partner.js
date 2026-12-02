const PREFIX = 'apps/video-generator/video'
const SAVE_AUTO = { format: 'auto', codec: 'auto', 'format.codec': 'auto' }
const ICONS = '/icons/ai-models'

const WIDE = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
const PLAIN = ['16:9', '9:16', '1:1', '4:3', '3:4']
const THREE = ['16:9', '9:16', '1:1']
const TWO = ['16:9', '9:16']
const sized = (side, wide = 2.5) => ({ side, wide })

const seedance = (id, name, sizes, most, refs) => ({
  id,
  name,
  maker: 'ByteDance',
  logo: `${ICONS}/bytedance.svg`,
  family: 'seedance',
  key: name,
  ratios: WIDE,
  sizes,
  size: sizes.includes('720p') ? '720p' : sizes[0],
  seconds: [4, most],
  sound: 'switch',
  end: 'with-start',
  refs,
  frame: sized(300)
})
const hosted = (id, name, sizes, least) => ({
  id,
  name,
  maker: 'MiniMax',
  logo: `${ICONS}/minimax.svg`,
  family: 'h3-hosted',
  key: name,
  ratios: WIDE,
  sizes,
  size: '768P',
  seconds: [least, 15],
  sound: 'always',
  end: 'with-start',
  refs: 9,
  frame: sized(256),
  ref: sized(256),
  promptMost: 50000
})
const kling4 = (id, name, key, sizes, most, end) => ({
  id,
  name,
  maker: 'Kling',
  logo: `${ICONS}/kling.svg`,
  family: 'kling4',
  key,
  ratios: WIDE,
  sizes,
  size: '720p',
  seconds: [3, most],
  sound: 'always',
  end,
  refs: 10,
  frame: sized(300),
  ref: sized(300),
  promptMost: 26000
})
const kling3 = (id, name, key, sizes, sound, end) => ({
  id,
  name,
  maker: 'Kling',
  logo: `${ICONS}/kling.svg`,
  family: 'kling3',
  key,
  ratios: THREE,
  sizes,
  size: '720p',
  seconds: [3, 15],
  sound,
  end,
  refs: 0,
  frame: { ...sized(300), strict: true },
  promptMost: 2500
})
const veo = (id, name, key, sizes) => ({
  id,
  name,
  maker: 'Google',
  logo: `${ICONS}/gemini.svg`,
  family: 'veo',
  key,
  ratios: TWO,
  sizes,
  size: '720p',
  lengths: [4, 6, 8],
  length: 8,
  sound: 'switch',
  end: 'with-start',
  refs: 0,
  keepsRatio: true
})
const wan3 = (id, name, key) => ({
  id,
  name,
  maker: 'Wan',
  logo: `${ICONS}/wan.svg`,
  family: 'wan3',
  key,
  ratios: PLAIN,
  sizes: ['480P', '720P', '1080P'],
  size: '720P',
  seconds: [2, 30],
  sound: 'switch',
  end: 'with-start',
  refs: 10,
  promptMost: 20000
})
const grok = (id, name, key) => ({
  id,
  name,
  maker: 'xAI',
  logo: `${ICONS}/grok.svg`,
  family: 'grok-video',
  key,
  ratios: [...PLAIN, '3:2', '2:3'],
  sizes: ['480p', '720p', '1080p'],
  size: '720p',
  seconds: [1, 15],
  sound: 'always',
  end: 'no',
  refs: 0
})

const LIST = [
  seedance(
    'seedance-2.5',
    'Seedance 2.5',
    ['480p', '720p', '1080p', '4k'],
    30,
    30
  ),
  seedance('seedance-2.5-flash', 'Seedance 2.5 Flash', ['480p', '720p'], 30, 10),
  seedance('seedance-2.5-draft', 'Seedance 2.5 Draft', ['480p'], 30, 30),
  kling4(
    'kling-4',
    'Kling 4.0',
    'kling-4.0',
    ['720p', '1080p', '4k'],
    30,
    'with-start'
  ),
  kling4(
    'kling-4-flash',
    'Kling 4.0 Flash',
    'kling-4.0-flash',
    ['720p'],
    20,
    'no'
  ),
  {
    id: 'gemini-omni-flash-1.2',
    name: 'Gemini Omni Flash 1.2',
    maker: 'Google',
    logo: `${ICONS}/gemini.svg`,
    family: 'omni',
    key: 'Omni Flash 1.2',
    ratios: TWO,
    sizes: ['360p', '720p', '1080p', '4k'],
    size: '720p',
    seconds: [3, 15],
    length: 8,
    sound: 'always',
    end: 'with-start',
    refs: 14,
    keepsRatio: true
  },
  wan3('wan-3-prime', 'Wan 3.0 Prime', 'wan3.0-video-prime'),
  seedance(
    'seedance-2.0',
    'Seedance 2.0',
    ['480p', '720p', '1080p', '4k'],
    15,
    9
  ),
  hosted('minimax-h3', 'MiniMax H3', ['768P', '2K'], 4),
  hosted('minimax-h3-max', 'MiniMax H3 Max', ['480P', '768P'], 5),
  {
    id: 'flux-3-video',
    name: 'FLUX.3 Video',
    maker: 'Black Forest Labs',
    logo: `${ICONS}/bfl.svg`,
    family: 'flux3-video',
    ratios: [...WIDE, '2:1'],
    sizes: ['720p', '1080p', '1440p', '2160p'],
    size: '720p',
    seconds: [5, 20],
    sound: 'switch',
    end: 'with-start',
    refs: 0,
    frame: { side: 256 }
  },
  grok(
    'grok-imagine-1.5-lite',
    'Grok Imagine 1.5 Lite',
    'grok-imagine-video-1.5-lite'
  ),
  grok('grok-imagine-1.5', 'Grok Imagine 1.5', 'grok-imagine-video-1.5'),
  kling3(
    'kling-3',
    'Kling 3.0',
    'kling-v3',
    ['720p', '1080p', '4k'],
    'switch',
    'with-start'
  ),
  kling3(
    'kling-3-turbo',
    'Kling 3.0 Turbo',
    'kling-3.0-turbo',
    ['720p', '1080p'],
    'always',
    'no'
  ),
  veo('veo-3.1-lite', 'Veo 3.1 Lite', 'veo-3.1-lite', ['720p', '1080p']),
  veo('veo-3.1-fast', 'Veo 3.1 Fast', 'veo-3.1-fast-generate', [
    '720p',
    '1080p',
    '4k'
  ]),
  veo('veo-3.1', 'Veo 3.1', 'veo-3.1-generate', ['720p', '1080p', '4k']),
  wan3('wan-3', 'Wan 3.0', 'wan3.0-video'),
  {
    id: 'wan-2.7',
    name: 'Wan 2.7',
    maker: 'Wan',
    logo: `${ICONS}/wan.svg`,
    family: 'wan27',
    ratios: PLAIN,
    sizes: ['720P', '1080P'],
    size: '720P',
    seconds: [2, 15],
    sound: 'always',
    end: 'with-start',
    refs: 0
  },
  seedance('seedance-2.0-fast', 'Seedance 2.0 Fast', ['480p', '720p'], 15, 9),
  {
    id: 'happyhorse-1.1',
    name: 'HappyHorse 1.1',
    maker: 'HappyHorse',
    logo: `${ICONS}/wan.svg`,
    family: 'happyhorse',
    ratios: [...WIDE, '9:21', '5:4', '4:5'],
    sizes: ['720P', '1080P'],
    size: '720P',
    seconds: [3, 15],
    sound: 'always',
    end: 'no',
    refs: 0,
    frame: sized(300)
  }
]
const NEW = ['kling-4-flash', 'gemini-omni-flash-1.2']

/** The partner video models, in menu order, with `tag: 'new'` on the newest. Each one's `ratios`, `sizes` (the node's own values), whole-second `seconds` range or fixed `lengths`, `sound` (`'switch'` or `'always'`), `end` frame rule and reference image count `refs` are Comfy Cloud's node inputs. `keepsRatio` marks a model that keeps the picked ratio when it gets a first frame. `frame` and `ref` are what the node asks of a frame or a reference image: `side`, the least pixels each way, and `wide`, how many times longer one side may be than the other (`strict` when the node refuses exactly that shape). `promptMost` is the longest prompt the node takes. */
export const PARTNER_VIDEOS = LIST.map((m) =>
  NEW.includes(m.id) ? { ...m, tag: 'new' } : m
)

const byId = (id) => LIST.find((m) => m.id === id)
const loaded = (g, names, key) =>
  names.map((name, i) => {
    g[`${key}${i + 1}`] = { class_type: 'LoadImage', inputs: { image: name } }
    return [`${key}${i + 1}`, 0]
  })
const named = (prompt) => prompt.replace(/@image(\d+)/gi, '@Image$1')
const slots = (links, nameOf) =>
  Object.fromEntries(links.map((link, i) => [nameOf(i + 1), link]))

const NODES = {
  seedance(m, { prompt, ratio, size, seconds, sound, seed }, pics) {
    const newer = m.key.startsWith('Seedance 2.5')
    const format = newer ? { 'model.output_format': 'mp4' } : {}
    const base = {
      model: m.key,
      'model.prompt': prompt,
      'model.resolution': size,
      'model.duration': seconds,
      'model.generate_audio': sound,
      seed,
      watermark: false
    }
    if (pics.first)
      return {
        class_type: 'ByteDance2FirstLastFrameNode',
        inputs: {
          ...base,
          ...(newer ? format : { 'model.ratio': 'adaptive' }),
          first_frame: pics.first,
          ...(pics.last ? { last_frame: pics.last } : {})
        }
      }
    if (pics.refs.length)
      return {
        class_type: 'ByteDance2ReferenceNodeV2',
        inputs: {
          ...base,
          'model.ratio': ratio,
          ...(newer ? { 'model.task_type': 'reference', ...format } : {}),
          ...slots(pics.refs, (k) => `model.reference_images.image_${k}`)
        }
      }
    return {
      class_type: 'ByteDance2TextToVideoNode',
      inputs: { ...base, 'model.ratio': ratio, ...format }
    }
  },
  'h3-hosted'(m, { prompt, ratio, size, seconds, seed }, pics) {
    const max = m.key === 'MiniMax H3 Max'
    const base = {
      model: m.key,
      'model.prompt': named(prompt),
      'model.resolution': size,
      'model.duration': seconds,
      ...(max ? { 'model.prompt_expansion_mode': 'balanced' } : {}),
      seed,
      watermark: false
    }
    if (pics.first)
      return {
        class_type: 'MinimaxHailuo03FirstLastFrameNode',
        inputs: {
          ...base,
          first_frame: pics.first,
          ...(pics.last ? { last_frame: pics.last } : {})
        }
      }
    if (pics.refs.length)
      return {
        class_type: 'MinimaxHailuo03ReferenceNode',
        inputs: {
          ...base,
          'model.ratio': ratio,
          ...(max ? { 'model.reference_detail': 'standard' } : {}),
          ...slots(pics.refs, (k) => `model.reference_images.image_${k}`)
        }
      }
    return {
      class_type: 'MinimaxHailuo03TextToVideoNode',
      inputs: { ...base, 'model.ratio': ratio }
    }
  },
  kling4(m, { prompt, ratio, size, seconds, seed }, pics) {
    const base = {
      model: m.key,
      'model.prompt': named(prompt),
      'model.resolution': size,
      'model.duration': seconds,
      'model.seed': seed
    }
    if (pics.first)
      return {
        class_type: 'Kling4ImageToVideoNode',
        inputs: {
          ...base,
          'model.first_frame': pics.first,
          ...(pics.last ? { 'model.last_frame': pics.last } : {})
        }
      }
    if (pics.refs.length)
      return {
        class_type: 'Kling4ReferenceToVideoNode',
        inputs: {
          ...base,
          'model.aspect_ratio': ratio,
          ...slots(pics.refs, (k) => `model.reference_images.image_${k}`)
        }
      }
    return {
      class_type: 'Kling4TextToVideoNode',
      inputs: { ...base, 'model.aspect_ratio': ratio }
    }
  },
  kling3(m, { prompt, ratio, size, seconds, sound, seed }, pics) {
    if (pics.last)
      return {
        class_type: 'KlingFirstLastFrameNode',
        inputs: {
          prompt,
          duration: seconds,
          first_frame: pics.first,
          end_frame: pics.last,
          generate_audio: sound,
          model: m.key,
          'model.resolution': size,
          seed
        }
      }
    return {
      class_type: 'KlingVideoNode',
      inputs: {
        multi_shot: 'disabled',
        'multi_shot.prompt': prompt,
        'multi_shot.negative_prompt': '',
        'multi_shot.duration': seconds,
        generate_audio: sound,
        model: m.key,
        'model.resolution': size,
        'model.aspect_ratio': ratio,
        seed,
        ...(pics.first ? { start_frame: pics.first } : {})
      }
    }
  },
  veo(m, { prompt, ratio, size, seconds, sound, seed }, pics) {
    if (pics.last)
      return {
        class_type: 'Veo3FirstLastFrameNode',
        inputs: {
          prompt,
          negative_prompt: '',
          resolution: size,
          aspect_ratio: ratio,
          duration: seconds,
          seed,
          first_frame: pics.first,
          last_frame: pics.last,
          model: m.key,
          generate_audio: sound
        }
      }
    return {
      class_type: 'Veo3VideoGenerationNode',
      inputs: {
        prompt,
        aspect_ratio: ratio,
        resolution: size,
        negative_prompt: '',
        duration_seconds: seconds,
        enhance_prompt: true,
        person_generation: 'ALLOW',
        seed,
        model: m.key,
        generate_audio: sound,
        ...(pics.first ? { image: pics.first } : {})
      }
    }
  },
  omni(m, { prompt, ratio, size, seconds, seed }, pics) {
    const shown = pics.first ? [pics.first, pics.last].filter(Boolean) : pics.refs
    const task = pics.first
      ? 'image_to_video'
      : pics.refs.length
        ? 'reference_to_video'
        : 'text_to_video'
    return {
      class_type: 'GeminiVideoOmniV2',
      inputs: {
        model: m.key,
        'model.prompt': `${prompt}\n\nMake the clip ${seconds} seconds long.`,
        'model.resolution': size,
        'model.aspect_ratio': ratio,
        'model.task_type': task,
        ...slots(shown, (k) => `model.images.image_${k}`),
        'model.seed': seed
      }
    }
  },
  wan3(m, { prompt, ratio, size, seconds, sound, seed }, pics) {
    const base = {
      model: m.key,
      'model.prompt': named(prompt),
      'model.resolution': size,
      'model.duration': String(seconds),
      'model.audio': sound,
      'model.prompt_extend': true,
      seed,
      watermark: false
    }
    if (pics.first)
      return {
        class_type: 'Wan3ImageToVideoApi',
        inputs: {
          ...base,
          'model.ratio': 'adaptive',
          first_frame: pics.first,
          ...(pics.last ? { last_frame: pics.last } : {})
        }
      }
    return {
      class_type: 'Wan3ReferenceToVideoApi',
      inputs: {
        ...base,
        'model.ratio': ratio,
        ...slots(pics.refs, (k) => `model.reference_images.image${k}`)
      }
    }
  },
  wan27(m, { prompt, ratio, size, seconds, seed }, pics) {
    const base = {
      'model.prompt': prompt,
      'model.negative_prompt': '',
      'model.resolution': size,
      'model.duration': seconds,
      seed,
      prompt_extend: true,
      watermark: false
    }
    if (pics.first)
      return {
        class_type: 'Wan2ImageToVideoApi',
        inputs: {
          model: 'wan2.7-i2v',
          ...base,
          first_frame: pics.first,
          ...(pics.last ? { last_frame: pics.last } : {})
        }
      }
    return {
      class_type: 'Wan2TextToVideoApi',
      inputs: { model: 'wan2.7-t2v', ...base, 'model.ratio': ratio }
    }
  },
  'flux3-video'(m, { prompt, ratio, size, seconds, sound, seed }, pics) {
    const base = {
      prompt,
      duration: String(seconds),
      resolution: size,
      generate_audio: sound,
      safety_tolerance: 2,
      seed
    }
    if (pics.first)
      return {
        class_type: 'Flux3ImageToVideoNode',
        inputs: {
          ...base,
          ...slots(
            [pics.first, pics.last].filter(Boolean),
            (k) => `keyframes.image_${k - 1}`
          ),
          placement: 'spread across the clip',
          aspect_ratio: 'auto'
        }
      }
    return {
      class_type: 'Flux3TextToVideoNode',
      inputs: { ...base, aspect_ratio: ratio }
    }
  },
  'grok-video'(m, { prompt, ratio, size, seconds, seed }, pics) {
    return {
      class_type: 'GrokVideoNode',
      inputs: {
        model: m.key,
        prompt,
        resolution: size,
        aspect_ratio: pics.first ? 'auto' : ratio,
        duration: seconds,
        seed,
        ...(pics.first ? { image: pics.first } : {})
      }
    }
  },
  happyhorse(m, { prompt, ratio, size, seconds, seed }, pics) {
    const base = {
      'model.prompt': prompt,
      'model.resolution': size,
      'model.duration': seconds,
      seed,
      watermark: false
    }
    if (pics.first)
      return {
        class_type: 'HappyHorseImageToVideoApi',
        inputs: { model: 'happyhorse-1.1-i2v', ...base, first_frame: pics.first }
      }
    return {
      class_type: 'HappyHorseTextToVideoApi',
      inputs: { model: 'happyhorse-1.1-t2v', ...base, 'model.ratio': ratio }
    }
  }
}

/** The Comfy Cloud workflow for one partner video model: from a prompt alone, from a first frame with a last frame when the model takes one, or from reference images (uploaded file names). One paid node, `gen`, and one saved video, `save`. */
export function partnerVideoGraph({
  model,
  prompt,
  ratio,
  size,
  seconds,
  sound,
  seed,
  start = null,
  end = null,
  refs = []
}) {
  const m = byId(model)
  const g = {}
  const frames = [start, start && m.end !== 'no' ? end : null].filter(Boolean)
  const [first = null, last = null] = loaded(g, frames, 'frame')
  const pics = {
    first,
    last,
    refs: first ? [] : loaded(g, refs.slice(0, m.refs), 'ref')
  }
  g.gen = NODES[m.family](
    m,
    { prompt, ratio, size, seconds, sound, seed },
    pics
  )
  g.save = {
    class_type: 'SaveVideo',
    inputs: { video: ['gen', 0], filename_prefix: PREFIX, ...SAVE_AUTO }
  }
  return g
}
