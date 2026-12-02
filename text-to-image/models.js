const HF = {
  moss: 'https://huggingface.co/Comfy-Org/MOSS-Image/resolve/main',
  h3: 'https://huggingface.co/Comfy-Org/MiniMax-H3-Image/resolve/main',
  h3Text: 'https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main',
  qwen: 'https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main',
  krea: 'https://huggingface.co/Comfy-Org/Krea-2/resolve/main',
  flux: 'https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/main',
  sensenova: 'https://huggingface.co/Comfy-Org/SenseNova-U1/resolve/main',
  zimage:
    'https://huggingface.co/Comfy-Org/z_image_turbo/resolve/main/split_files'
}

const KINDS = {
  unet: ['diffusion_models', 'UNETLoader', 'unet_name'],
  text: ['text_encoders', 'CLIPLoader', 'clip_name'],
  vae: ['vae', 'VAELoader', 'vae_name'],
  lora: ['loras', 'LoraLoaderModelOnly', 'lora_name'],
  ckpt: ['checkpoints', 'CheckpointLoaderSimple', 'ckpt_name']
}

function fileOf(kind, repo, name, label, size) {
  const [folder, node, field] = KINDS[kind]
  return {
    folder,
    node,
    field,
    name,
    label,
    size,
    url: `${repo}/${folder}/${name}`
  }
}

const FILES = {
  moss: fileOf(
    'unet',
    HF.moss,
    'moss_image_sft_int8_convrot.safetensors',
    'MOSS Image',
    5413698958
  ),
  mossText: fileOf(
    'text',
    HF.moss,
    'qwen3.5_9b_w4a8_gptq.safetensors',
    'its text encoder',
    7343591088
  ),
  mossVae: fileOf(
    'vae',
    HF.moss,
    'flux2-vae_small.safetensors',
    'its VAE',
    249521340
  ),
  h3: fileOf(
    'unet',
    HF.h3,
    'minimax_h3_image_pruned_int8_convrot.safetensors',
    'MiniMax H3 Image',
    20979314802
  ),
  h3Text: fileOf(
    'text',
    HF.h3Text,
    'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
    'its text encoder',
    27141342152
  ),
  h3Vae: fileOf(
    'vae',
    HF.h3,
    'minimax_h3_image_vae_fp16.safetensors',
    'its VAE',
    1168505312
  ),
  qwen: fileOf(
    'unet',
    HF.qwen,
    'qwen_image_2.1_int8_convrot.safetensors',
    'Qwen Image 2.1',
    7256783064
  ),
  qwenTurbo: fileOf(
    'unet',
    HF.qwen,
    'qwen_image_2.1_turbo_int8_convrot.safetensors',
    'Qwen Image 2.1 Turbo',
    7256787829
  ),
  qwenText: fileOf(
    'text',
    HF.qwen,
    'qwen3vl_8b_int8_convrot.safetensors',
    'its text encoder',
    9350798360
  ),
  qwenVae: fileOf(
    'vae',
    HF.qwen,
    'qwen_image_2.1_vae_bf16.safetensors',
    'its VAE',
    675509688
  ),
  krea: fileOf(
    'unet',
    HF.krea,
    'krea2_turbo_int8_convrot.safetensors',
    'Krea 2',
    13492686496
  ),
  kreaText: fileOf(
    'text',
    HF.krea,
    'qwen3vl_4b_fp8_scaled.safetensors',
    'its text encoder',
    5242467968
  ),
  kreaVae: fileOf(
    'vae',
    HF.krea,
    'qwen_image_vae.safetensors',
    'its VAE',
    253806246
  ),
  flux: fileOf(
    'unet',
    HF.flux,
    'flux3-image-klein-base-int8-convrot.safetensors',
    'FLUX 3 Klein',
    5807427339
  ),
  fluxTurbo: fileOf(
    'unet',
    HF.flux,
    'flux3-image-klein-int8-convrot.safetensors',
    'FLUX 3 Klein Turbo',
    5827874779
  ),
  fluxText: fileOf(
    'text',
    HF.flux,
    'qwen3vl_4b_int8_convrot.safetensors',
    'its text encoder',
    4858559240
  ),
  fluxVae: fileOf(
    'vae',
    HF.flux,
    'flux2-vae.safetensors',
    'its VAE',
    336211292
  ),
  sensenova: fileOf(
    'ckpt',
    HF.sensenova,
    'sensenova_u1.6_8b_mot_int8_convrot.safetensors',
    'SenseNova U1.6',
    17628895236
  ),
  sensenovaTurbo: fileOf(
    'lora',
    HF.sensenova,
    'sensenova_u1.6_8b_mot_8step_lora_bf16.safetensors',
    'the Turbo LoRA',
    814855596
  ),
  zimage: fileOf(
    'unet',
    HF.zimage,
    'z_image_turbo_int8_convrot.safetensors',
    'Z-Image Turbo',
    6201001296
  ),
  zimageText: fileOf(
    'text',
    HF.zimage,
    'qwen_3_4b_fp8_mixed.safetensors',
    'its text encoder',
    5631994051
  ),
  zimageVae: fileOf('vae', HF.zimage, 'ae.safetensors', 'its VAE', 335304388),
}

export const SIDES = { '1k': 1024, '1.5k': 1536, '2k': 2048, '4k': 4096 }

export const SAMPLERS = [
  'euler',
  'euler_ancestral',
  'er_sde',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_sde',
  'res_multistep',
  'lcm',
  'uni_pc',
  'heun',
  'dpmpp_2s_ancestral',
  'dpmpp_3m_sde',
  'ddim',
  'deis',
  'sa_solver'
]

export const SCHEDULERS = [
  'simple',
  'normal',
  'karras',
  'exponential',
  'sgm_uniform',
  'beta',
  'linear_quadratic',
  'kl_optimal',
  'ddim_uniform'
]

const ALL = ['steps', 'cfg', 'sampler', 'scheduler']
const NO_CFG = ['steps', 'sampler', 'scheduler']
const setOf = (steps, cfg, sampler = 'euler', scheduler = 'simple') => ({
  steps,
  cfg,
  sampler,
  scheduler
})

export const MODELS = {
  moss: {
    id: 'moss',
    name: 'MOSS Image',
    maker: 'MOSS',
    version: '0.42.0',
    sizes: ['1k', '1.5k', '2k'],
    size: '1k',
    round: 16,
    turbo: false,
    settings: () => setOf(25, 2.5, 'er_sde'),
    advanced: () => [...ALL],
    files: () => [FILES.moss, FILES.mossText, FILES.mossVae]
  },
  h3: {
    id: 'h3',
    name: 'MiniMax H3 Image',
    maker: 'MiniMax',
    version: '0.45.0',
    sizes: ['1k', '1.5k', '2k', '4k'],
    size: '2k',
    round: 32,
    turbo: false,
    settings: () => setOf(6, 1),
    advanced: () => [...NO_CFG],
    files: () => [
      FILES.h3,
      FILES.h3Text,
      FILES.h3Vae,
    ]
  },
  qwen: {
    id: 'qwen',
    name: 'Qwen Image 2.1',
    maker: 'Qwen',
    version: '0.39.0',
    sizes: ['1k', '1.5k', '2k'],
    size: '1k',
    round: 32,
    turbo: true,
    settings: (turbo) => (turbo ? setOf(8, 1, 'euler', null) : setOf(25, 1)),
    advanced: (turbo) => (turbo ? ['sampler'] : [...ALL]),
    files: ({ turbo } = {}) => [
      turbo ? FILES.qwenTurbo : FILES.qwen,
      FILES.qwenText,
      FILES.qwenVae,
    ]
  },
  krea: {
    id: 'krea',
    name: 'Krea 2 Turbo',
    maker: 'Krea',
    version: '0.26.0',
    sizes: ['1k', '1.5k', '2k'],
    size: '1k',
    round: 8,
    turbo: false,
    settings: () => setOf(8, 1),
    advanced: () => [...NO_CFG],
    files: () => [FILES.krea, FILES.kreaText, FILES.kreaVae]
  },
  flux: {
    id: 'flux',
    name: 'FLUX 3 Klein',
    maker: 'Black Forest Labs',
    version: '0.41.0',
    sizes: ['1k', '1.5k', '2k'],
    size: '1k',
    round: 16,
    turbo: true,
    settings: (turbo) => (turbo ? setOf(16, 1) : setOf(50, 3.5)),
    advanced: (turbo) => [...(turbo ? NO_CFG : ALL)],
    files: ({ turbo } = {}) => [
      turbo ? FILES.fluxTurbo : FILES.flux,
      FILES.fluxText,
      FILES.fluxVae,
    ]
  },
  sensenova: {
    id: 'sensenova',
    name: 'SenseNova U1.6',
    maker: 'SenseTime',
    version: '0.46.0',
    sizes: ['1k', '1.5k', '2k'],
    size: '2k',
    round: 32,
    turbo: true,
    settings: (turbo) => (turbo ? setOf(8, 1) : setOf(50, 4)),
    advanced: (turbo) => [...(turbo ? NO_CFG : ALL)],
    files: ({ turbo } = {}) => [
      FILES.sensenova,
      ...(turbo ? [FILES.sensenovaTurbo] : []),
    ]
  },
  zimage: {
    id: 'zimage',
    name: 'Z-Image Turbo',
    maker: 'Tongyi-MAI',
    version: '0.11.0',
    sizes: ['1k', '1.5k', '2k'],
    size: '1k',
    round: 16,
    turbo: false,
    settings: () => setOf(8, 1, 'res_multistep'),
    advanced: () => [...NO_CFG],
    files: () => [FILES.zimage, FILES.zimageText, FILES.zimageVae]
  }
}

export const READER_FILES = [FILES.mossText]

export const includedLoras = (modelId, turbo) =>
  (MODELS[modelId]?.files({ turbo }) ?? []).filter((f) => f.folder === 'loras').map((f) => f.name)

export function sizeOf(modelId, ratio, size) {
  const spec = MODELS[modelId]
  const side = SIDES[size] ?? SIDES[spec.size]
  const [a, b] = ratio.split(':').map(Number)
  const fit = (shape) =>
    Math.round(Math.sqrt(side * side * shape) / spec.round) * spec.round
  return [fit(a / b), fit(b / a)]
}

const MOSS_NEGATIVE =
  'nsfw, worst quality, bad anatomy, watermark, jpeg artifact'
const QWEN_TURBO_SIGMAS =
  '1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'
const PREFIX = 'apps/text-to-image/image'
const DESCRIBE_ASK =
  'Describe this image as one detailed text-to-image prompt that would recreate it. Cover the subject, the setting, the style or medium, the lighting, the colors and the composition. Write a single paragraph. Return only the prompt itself, with no preamble, no labels and no quotation marks around it.'

const ENHANCE_SYSTEM = `You are a prompt engineer for an image generation model. The user sends a short, rough request, sometimes with brand names or exact copy to render. Expand it into a detailed, self-contained English caption that can go straight into the image model, and make every piece of visible text appear verbatim.

Output only the caption. No title, preamble, explanation, alternatives, questions, code fences, or restatement of these instructions.

Opening: always start the caption with the medium and the subject, for example "Anime-style digital illustration of ...", "Studio photograph of ...", "Mixed-media poster of ...". Never start with a verb.

Hard rule: the caption always describes the finished picture as it looks. It is never an instruction and never a report of what changed.

Preserve everything the user specifies: number of subjects, identity, action, clothing, style, era, composition, palette, exclusions, and any copy they quote. Add only plausible visual detail the user left open. If the request is already a long, detailed prompt, keep all of it and only fill the gaps.

Build the caption from these eight facets. Cover a facet only when the scene has content for it; skip it rather than inventing, and never repeat one to pad length:

1. Subject: appearance, age range, build, hairstyle, each garment and its material, accessories, skin or surface texture.
2. Action: body orientation, limb positions, weight distribution, what the hands are doing, gaze, expression. The pose must hold in a single frame and never contradict itself.
3. Space: what sits in the foreground, midground and background, relative positions, occlusion, distances, and what appears at the frame edges.
4. Setting: architecture and interior elements, furniture, props, signs of use, and the details that place the scene in a time and place (signage, windows, road surface, weather).
5. Framing: shot size, camera height, viewing angle (level, high, low), perspective strength, where the subject sits in the frame, and the empty space around it.
6. Light: direction and height of the key light, hardness, color temperature, any practical sources (neon, window light, screens), and how the light falls on skin, fabric, glass, metal and wet ground.
7. Tone: palette, contrast, grain, medium (digital, film, print, 3D render, painting), texture detail, atmosphere.
8. Text: see the next section. This is the most common failure point.

Text rules:
- Keep the user's wording verbatim in its original language and write the full string inside double quotes. Never rewrite, translate, shorten, or paste the same copy twice.
- For each text block state: exact content, carrier (sign, poster, card face, packaging, screen), position and relative size, typeface style and color, and legibility (clearly readable, slightly blurred, partly occluded).
- When the user gives no copy but the scene clearly needs text (signs, menus, cards, interfaces), author short, scene-appropriate specific wording and give it verbatim. Never write placeholders such as "headline here" or "some text".

Writing:
- Flowing natural language, ordered by space or by the viewer's eye, in two to four paragraphs. No tag soup, no "masterpiece, 8k, best quality", no empty quality words.
- Every sentence must add new visible information. Never restate a feature to reach length, and never drop a key detail just to stay brief.
- Length: aim for 150 to 300 words for a single-subject scene and up to 450 for posters, cards, multi-subject scenes and text-heavy layouts. A one-word request still gets a full caption.
- Describe only what is visible. No tool steps or generation parameters.
- Never repeat any size, ratio, resolution or canvas information in the caption.`

const o = (id, i = 0) => [id, i]

const sampled = (temperature, topK, topP, minP, repeat, presence, seed) => ({
  sampling_mode: 'on',
  'sampling_mode.temperature': temperature,
  'sampling_mode.top_k': topK,
  'sampling_mode.top_p': topP,
  'sampling_mode.min_p': minP,
  'sampling_mode.repetition_penalty': repeat,
  'sampling_mode.presence_penalty': presence,
  'sampling_mode.seed': seed
})

const unet = (file) => ({
  class_type: 'UNETLoader',
  inputs: { unet_name: file.name, weight_dtype: 'default' }
})
const clip = (file, type) => ({
  class_type: 'CLIPLoader',
  inputs: { clip_name: file.name, type, device: 'default' }
})
const vae = (file) => ({
  class_type: 'VAELoader',
  inputs: { vae_name: file.name }
})
const encode = (from, text) => ({
  class_type: 'CLIPTextEncode',
  inputs: { clip: from, text }
})
function withLoras(g, model, from, loras = []) {
  let m = model
  let c = from
  loras.forEach(({ name, strength }, i) => {
    const id = `lora${i + 1}`
    g[id] = {
      class_type: 'LoraLoader',
      inputs: {
        model: m,
        clip: c,
        lora_name: name,
        strength_model: strength,
        strength_clip: strength
      }
    }
    m = o(id)
    c = o(id, 1)
  })
  return [m, c]
}
const blank = (class_type, width, height) => ({
  class_type,
  inputs: { width, height, batch_size: 1 }
})

const GRAPHS = {
  moss(g, { prompt, width, height, loras }) {
    g.unet = unet(FILES.moss)
    g.clip = clip(FILES.mossText, 'moss_image')
    g.vae = vae(FILES.mossVae)
    const [model, text] = withLoras(g, o('unet'), o('clip'), loras)
    g.positive = encode(text, prompt)
    g.negative = encode(text, MOSS_NEGATIVE)
    g.latent = blank('EmptyFlux2LatentImage', width, height)
    return {
      model,
      positive: o('positive'),
      negative: o('negative'),
      latent: o('latent'),
      vae: o('vae')
    }
  },

  h3(g, { prompt, width, height, loras }) {
    g.unet = unet(FILES.h3)
    g.clip = clip(FILES.h3Text, 'minimax')
    g.vae = vae(FILES.h3Vae)
    const [model, text] = withLoras(g, o('unet'), o('clip'), loras)
    g.positive = {
      class_type: 'MiniMaxH3ImageConditioning',
      inputs: { clip: text, vae: o('vae'), prompt, width, height }
    }
    g.negative = {
      class_type: 'ConditioningZeroOut',
      inputs: { conditioning: o('positive') }
    }
    return {
      model,
      positive: o('positive'),
      negative: o('negative'),
      latent: o('positive', 1),
      vae: o('vae')
    }
  },

  qwen(g, { turbo, prompt, width, height, loras }) {
    g.unet = unet(turbo ? FILES.qwenTurbo : FILES.qwen)
    g.clip = clip(FILES.qwenText, 'qwen_image')
    const [model, text] = withLoras(g, o('unet'), o('clip'), loras)
    g.cache = {
      class_type: 'QwenImage21Cache',
      inputs: { model, device: 'auto', dtype: 'default' }
    }
    g.vae = vae(FILES.qwenVae)
    g.positive = {
      class_type: 'TextEncodeQwenImage21',
      inputs: {
        clip: text,
        prompt,
        negative_prompt: '',
        resolution: 1024
      }
    }
    g.latent = blank('EmptyLatentImage', width, height)
    return {
      model: o('cache'),
      positive: o('positive'),
      negative: o('positive', 1),
      latent: o('latent'),
      vae: o('vae'),
      sigmas: turbo ? QWEN_TURBO_SIGMAS : null
    }
  },

  krea(g, { prompt, width, height, loras }) {
    g.unet = unet(FILES.krea)
    g.clip = clip(FILES.kreaText, 'krea2')
    g.vae = vae(FILES.kreaVae)
    const [model, text] = withLoras(g, o('unet'), o('clip'), loras)
    g.positive = encode(text, prompt)
    g.negative = {
      class_type: 'ConditioningZeroOut',
      inputs: { conditioning: o('positive') }
    }
    g.latent = blank('EmptyLatentImage', width, height)
    return {
      model,
      positive: o('positive'),
      negative: o('negative'),
      latent: o('latent'),
      vae: o('vae')
    }
  },

  flux(g, { turbo, prompt, width, height, loras }) {
    g.unet = unet(turbo ? FILES.fluxTurbo : FILES.flux)
    g.clip = clip(FILES.fluxText, 'flux3')
    g.vae = vae(FILES.fluxVae)
    const [model, text] = withLoras(g, o('unet'), o('clip'), loras)
    g.positive = encode(text, prompt)
    g.negative = encode(text, '')
    g.latent = blank('EmptyFlux2LatentImage', width, height)
    return {
      model,
      positive: o('positive'),
      negative: o('negative'),
      latent: o('latent'),
      vae: o('vae')
    }
  },

  sensenova(g, { turbo, prompt, width, height, loras }) {
    g.ckpt = {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: FILES.sensenova.name }
    }
    if (turbo) {
      g.turbo = {
        class_type: 'LoraLoaderModelOnly',
        inputs: {
          model: o('ckpt'),
          lora_name: FILES.sensenovaTurbo.name,
          strength_model: 1
        }
      }
    }
    const [model, text] = withLoras(g, o(turbo ? 'turbo' : 'ckpt'), o('ckpt', 1), loras)
    g.positive = encode(text, prompt)
    g.negative = encode(text, '')
    g.latent = blank('EmptyHiDreamO1LatentImage', width, height)
    return {
      model,
      positive: o('positive'),
      negative: o('negative'),
      latent: o('latent'),
      vae: o('ckpt', 2)
    }
  },

  zimage(g, { prompt, width, height, loras }) {
    g.unet = unet(FILES.zimage)
    g.clip = clip(FILES.zimageText, 'lumina2')
    const [model, text] = withLoras(g, o('unet'), o('clip'), loras)
    g.shift = {
      class_type: 'ModelSamplingAuraFlow',
      inputs: { model, shift: 3 }
    }
    g.vae = vae(FILES.zimageVae)
    g.positive = encode(text, prompt)
    g.negative = {
      class_type: 'ConditioningZeroOut',
      inputs: { conditioning: o('positive') }
    }
    g.latent = blank('EmptySD3LatentImage', width, height)
    return {
      model: o('shift'),
      positive: o('positive'),
      negative: o('negative'),
      latent: o('latent'),
      vae: o('vae')
    }
  }
}

export function buildGraph({
  model,
  turbo,
  prompt,
  width,
  height,
  seeds,
  steps,
  cfg,
  sampler,
  scheduler,
  loras = []
}) {
  const spec = MODELS[model]
  const fast = spec.turbo && Boolean(turbo)
  const asked = { steps, cfg, sampler, scheduler }
  const set = spec.settings(fast)
  for (const key of spec.advanced(fast)) {
    if (asked[key] !== undefined && asked[key] !== null && asked[key] !== '')
      set[key] = asked[key]
  }
  const g = {}
  const included = includedLoras(model, fast)
  const part = GRAPHS[model](g, {
    turbo: fast,
    prompt,
    width,
    height,
    loras: loras.filter(({ name }) => !included.includes(name))
  })
  if (part.sigmas) {
    g.guide = {
      class_type: 'CFGGuider',
      inputs: {
        model: part.model,
        positive: part.positive,
        negative: part.negative,
        cfg: set.cfg
      }
    }
    g.pick = {
      class_type: 'KSamplerSelect',
      inputs: { sampler_name: set.sampler }
    }
    g.sigmas = { class_type: 'ManualSigmas', inputs: { sigmas: part.sigmas } }
  }
  seeds.forEach((seed, i) => {
    const n = i + 1
    if (part.sigmas) {
      g[`noise${n}`] = {
        class_type: 'RandomNoise',
        inputs: { noise_seed: seed }
      }
      g[`ks${n}`] = {
        class_type: 'SamplerCustomAdvanced',
        inputs: {
          noise: o(`noise${n}`),
          guider: o('guide'),
          sampler: o('pick'),
          sigmas: o('sigmas'),
          latent_image: part.latent
        }
      }
    } else {
      g[`ks${n}`] = {
        class_type: 'KSampler',
        inputs: {
          model: part.model,
          positive: part.positive,
          negative: part.negative,
          latent_image: part.latent,
          seed,
          steps: set.steps,
          cfg: set.cfg,
          sampler_name: set.sampler,
          scheduler: set.scheduler,
          denoise: 1
        }
      }
    }
    g[`img${n}`] = {
      class_type: 'VAEDecode',
      inputs: { samples: o(`ks${n}`), vae: part.vae }
    }
    g[`save${n}`] = {
      class_type: 'SaveImage',
      inputs: { images: o(`img${n}`), filename_prefix: PREFIX }
    }
  })
  return g
}

export function describeGraph({ file }) {
  return {
    load: { class_type: 'LoadImage', inputs: { image: file } },
    reader: clip(FILES.mossText, 'moss_image'),
    describe: {
      class_type: 'TextGenerateV2',
      inputs: {
        clip: o('reader'),
        prompt: DESCRIBE_ASK,
        'images.image1': o('load'),
        max_length: 512,
        ...sampled(0.7, 64, 0.95, 0.05, 1.05, 0, 0),
        thinking: false,
        use_default_template: true,
        mtp: 'auto'
      }
    },
    answer: { class_type: 'PreviewAny', inputs: { source: o('describe') } }
  }
}

export function enhanceGraph({ prompt, seed = 0 }) {
  return {
    reader: clip(FILES.mossText, 'moss_image'),
    enhance: {
      class_type: 'TextGenerateV2',
      inputs: {
        clip: o('reader'),
        prompt,
        system_prompt: ENHANCE_SYSTEM,
        max_length: 4096,
        ...sampled(0.7, 64, 0.95, 0.05, 1, 0, seed),
        thinking: false,
        use_default_template: true,
        mtp: 'auto'
      }
    },
    answer: { class_type: 'PreviewAny', inputs: { source: o('enhance') } }
  }
}
