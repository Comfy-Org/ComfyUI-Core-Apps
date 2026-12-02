const HF = {
  h3: 'https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main',
  ltx23: 'https://huggingface.co/Lightricks/LTX-2.3-fp8/resolve/main',
  ltx23Parts: 'https://huggingface.co/Lightricks/LTX-2.3/resolve/main',
  ltx23Comfy:
    'https://huggingface.co/Comfy-Org/ltx-2.3/resolve/main/split_files',
  ltx2Comfy: 'https://huggingface.co/Comfy-Org/ltx-2/resolve/main/split_files',
  ltx25: 'https://huggingface.co/Lightricks/LTX-2.5/resolve/main',
  gemma4: 'https://huggingface.co/Comfy-Org/gemma-4/resolve/main'
}

const KINDS = {
  unet: ['diffusion_models', 'UNETLoader', 'unet_name'],
  text: ['text_encoders', 'CLIPLoader', 'clip_name'],
  ltxText: ['text_encoders', 'LTXAVTextEncoderLoader', 'text_encoder'],
  vae: ['vae', 'VAELoader', 'vae_name'],
  lora: ['loras', 'LoraLoaderModelOnly', 'lora_name'],
  ckpt: ['checkpoints', 'CheckpointLoaderSimple', 'ckpt_name'],
  upscaler: ['latent_upscale_models', 'LatentUpscaleModelLoader', 'model_name']
}

function fileOf(kind, url, label, size) {
  const [folder, node, field] = KINDS[kind]
  return { folder, node, field, name: url.split('/').pop(), label, size, url }
}

const FILES = {
  h3: fileOf(
    'unet',
    `${HF.h3}/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors`,
    'MiniMax H3',
    20970379616
  ),
  h3Refs: fileOf(
    'unet',
    `${HF.h3}/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors`,
    'MiniMax H3 for references',
    20970379616
  ),
  h3Text: fileOf(
    'text',
    `${HF.h3}/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors`,
    'its text encoder',
    15687142551
  ),
  h3Vae: fileOf(
    'vae',
    `${HF.h3}/vae/minimax_h3_video_vae_int8_convrot.safetensors`,
    'its video VAE',
    2811065184
  ),
  h3Audio: fileOf(
    'vae',
    `${HF.h3}/vae/minimax_h3_audio_vae_fp32.safetensors`,
    'its sound VAE',
    605254808
  ),
  h3Fast: fileOf(
    'lora',
    `${HF.h3}/loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors`,
    'the 8-step LoRA',
    1956193000
  ),
  pika: fileOf(
    'lora',
    `${HF.h3}/loras/pika_h3_flex_fl2va_v1_bf16.safetensors`,
    'Pika H3 Flex',
    1956172304
  ),
  pikaRefs: fileOf(
    'lora',
    `${HF.h3}/loras/pika_h3_flex_ref2va_v1_bf16.safetensors`,
    'Pika H3 Flex for references',
    1956172304
  ),
  ltx23: fileOf(
    'ckpt',
    `${HF.ltx23}/ltx-2.3-22b-dev-fp8.safetensors`,
    'LTX 2.3',
    29145431166
  ),
  ltx23Frames: fileOf(
    'ckpt',
    `${HF.ltx23}/ltx-2.3-22b-distilled-fp8.safetensors`,
    'LTX 2.3 for a start and end image',
    29531884062
  ),
  ltx23Fast: fileOf(
    'lora',
    `${HF.ltx23Comfy}/loras/ltx_2.3_22b_distilled_1.1_lora_dynamic_fro09_avg_rank_111_bf16.safetensors`,
    'its distilled LoRA',
    2741024390
  ),
  ltx23Text: fileOf(
    'ltxText',
    `${HF.ltx2Comfy}/text_encoders/gemma_3_12B_it_fp4_mixed.safetensors`,
    'its text encoder',
    9447702218
  ),
  ltx23Upscaler: fileOf(
    'upscaler',
    `${HF.ltx23Parts}/ltx-2.3-spatial-upscaler-x2-1.1.safetensors`,
    'its upscaler',
    995743560
  ),
  ltx23Writer: fileOf(
    'lora',
    `${HF.ltx2Comfy}/loras/gemma-3-12b-it-abliterated_lora_rank64_bf16.safetensors`,
    'the prompt writer',
    628203616
  ),
  ltx25: fileOf(
    'unet',
    `${HF.ltx25}/diffusion_models/ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors`,
    'LTX 2.5',
    0
  ),
  ltx25Text: fileOf(
    'text',
    `${HF.ltx25}/text_encoders/gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors`,
    'its text encoder',
    0
  ),
  ltx25Vae: fileOf(
    'vae',
    `${HF.ltx25}/vae/ltx-2.5-video-vae-bf16.safetensors`,
    'its video VAE',
    0
  ),
  ltx25Audio: fileOf(
    'vae',
    `${HF.ltx25}/vae/ltx-2.5-audio-vae-bf16.safetensors`,
    'its sound VAE',
    0
  ),
  ltx25Upscaler: fileOf(
    'upscaler',
    `${HF.ltx25}/latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors`,
    'its upscaler',
    0
  ),
  ltx25Writer: fileOf(
    'text',
    `${HF.gemma4}/text_encoders/gemma4_e2b_it_int8_convrot.safetensors`,
    'the prompt writer',
    5199997904
  )
}

const H3_CLOUD_VAE = 'minimax_h3_video_vae_fp16.safetensors'
const H3_FPS = 24
const H3_SIZES = {
  '480p': { edge: 480, most: 864 * 480 },
  '768p': { edge: 768, most: 1344 * 768 }
}
const LTX_EDGES = { '480p': 512, '720p': 704, '1080p': 1088 }
const H3_REFS = {
  image: 9,
  video: 3,
  audio: 3,
  files: 12,
  clip: [2, 15],
  total: 15
}

export const TUNED = 'default'

const setOf = (steps, sampler, scheduler = TUNED) => ({
  steps,
  sampler,
  scheduler
})

export const RATIOS = [
  ['16:9', 'Widescreen'],
  ['9:16', 'Vertical'],
  ['1:1', 'Square'],
  ['4:3', 'Classic'],
  ['3:4', 'Traditional'],
  ['21:9', 'Ultrawide']
]

const h3Files = ({ refs, fast, sound } = {}) => [
  refs ? FILES.h3Refs : FILES.h3,
  ...(fast && !refs ? [FILES.h3Fast] : []),
  FILES.h3Text,
  FILES.h3Vae,
  ...(refs || sound !== false ? [FILES.h3Audio] : [])
]

export const MODELS = {
  pika: {
    id: 'pika',
    name: 'Pika H3 Flex',
    maker: 'Pika',
    family: 'h3',
    version: '0.44.0',
    sizes: ['480p', '768p'],
    size: '480p',
    seconds: [5, 15],
    fps: H3_FPS,
    end: 'alone',
    refs: H3_REFS,
    fast: false,
    enhance: null,
    sound: 'switch',
    settings: () => setOf(6, 'lcm'),
    local: true,
    files: ({ refs, sound } = {}) => [
      refs ? FILES.h3Refs : FILES.h3,
      refs ? FILES.pikaRefs : FILES.pika,
      FILES.h3Text,
      FILES.h3Vae,
      ...(refs || sound !== false ? [FILES.h3Audio] : [])
    ]
  },
  h3: {
    id: 'h3',
    name: 'MiniMax H3',
    maker: 'MiniMax',
    family: 'h3',
    version: '0.30.0',
    sizes: ['480p', '768p'],
    size: '480p',
    seconds: [5, 15],
    fps: H3_FPS,
    end: 'alone',
    refs: H3_REFS,
    fast: true,
    enhance: null,
    sound: 'switch',
    settings: ({ fast } = {}) =>
      setOf(fast ? 8 : 20, 'res_multistep', 'simple'),
    local: true,
    files: h3Files
  },
  ltx25: {
    id: 'ltx25',
    name: 'LTX 2.5',
    maker: 'Lightricks',
    family: 'ltx',
    version: '0.32.0',
    sizes: ['480p', '720p', '1080p'],
    size: '480p',
    seconds: [5, 20],
    fps: 24,
    end: 'with-start',
    refs: null,
    fast: false,
    enhance: true,
    sound: 'switch',
    settings: ({ both } = {}) =>
      setOf(8, both ? 'euler' : 'euler_ancestral'),
    local: false,
    files: ({ enhance } = {}) => [
      FILES.ltx25,
      FILES.ltx25Text,
      FILES.ltx25Vae,
      FILES.ltx25Audio,
      FILES.ltx25Upscaler,
      ...(enhance ? [FILES.ltx25Writer] : [])
    ]
  },
  ltx23: {
    id: 'ltx23',
    name: 'LTX 2.3',
    maker: 'Lightricks',
    family: 'ltx',
    version: '0.21.0',
    sizes: ['480p', '720p', '1080p'],
    size: '480p',
    seconds: [5, 10],
    fps: 25,
    end: 'with-start',
    refs: null,
    fast: false,
    enhance: true,
    sound: 'switch',
    settings: () => setOf(8, 'euler'),
    local: true,
    files: ({ enhance, both } = {}) => [
      ...(both
        ? [FILES.ltx23Frames]
        : [FILES.ltx23, FILES.ltx23Fast, FILES.ltx23Upscaler]),
      FILES.ltx23Text,
      ...(enhance ? [FILES.ltx23Writer] : [])
    ]
  }
}

function h3Size(shape, { edge, most }) {
  const w = shape >= 1 ? edge * shape : edge
  const h = shape >= 1 ? edge : edge / shape
  const fit = Math.min(1, Math.sqrt(most / (w * h)))
  const side = (x) => Math.max(32, Math.round((x * fit) / 32) * 32)
  return [side(w), side(h)]
}

function ltxSize(shape, edge) {
  const long = Math.max(64, Math.round((edge * Math.max(shape, 1 / shape)) / 64) * 64)
  return shape >= 1 ? [long, edge] : [edge, long]
}

export function sizeOf(modelId, ratio, size) {
  const spec = MODELS[modelId]
  const [a, b] = ratio.split(':').map(Number)
  const quality = spec.sizes.includes(size) ? size : spec.size
  return spec.family === 'h3'
    ? h3Size(a / b, H3_SIZES[quality])
    : ltxSize(a / b, LTX_EDGES[quality])
}

export function framesOf(modelId, seconds) {
  const spec = MODELS[modelId]
  if (spec.family === 'h3') {
    const n = Math.max(5, Math.round(seconds * H3_FPS))
    return n + ((((5 - (n % 17)) % 17) + 17) % 17)
  }
  return Math.round((seconds * spec.fps) / 8) * 8 + 1
}

const PIKA_SIGMAS = '1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0'
const LTX_FIRST_SIGMAS =
  '1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0.0'
const LTX_SECOND_SIGMAS = '0.85, 0.7250, 0.4219, 0.0'
const LTX_NEGATIVE =
  'pc game, console game, video game, cartoon, childish, ugly'
const LTX_FRAMES_NEGATIVE =
  'blurry, out of focus, overexposed, underexposed, low contrast, washed out colors, excessive noise, grainy texture, poor lighting, flickering, motion blur, distorted proportions, unnatural skin tones, deformed facial features, asymmetrical face, missing facial features, extra limbs, disfigured hands, wrong hand count, artifacts around text, unreadable text on shirt or hat, incorrect lettering on cap (“PNTR”), incorrect t-shirt slogan (“JUST DO IT”), missing microphone, misplaced microphone, inconsistent perspective, camera shake, incorrect depth of field, background too sharp, background clutter, distracting reflections, harsh shadows, inconsistent lighting direction, color banding, cartoonish rendering, 3D CGI look, unrealistic materials, uncanny valley effect, incorrect ethnicity, wrong gender, exaggerated expressions, smiling, laughing, exaggerated sadness, wrong gaze direction, eyes looking at camera, mismatched lip sync, silent or muted audio, distorted voice, robotic voice, echo, background noise, off-sync audio, missing sniff sounds, incorrect dialogue, added dialogue, repetitive speech, jittery movement, awkward pauses, incorrect timing, unnatural transitions, inconsistent framing, tilted camera, missing door or shelves, missing shallow depth of field, flat lighting, inconsistent tone, cinematic oversaturation, stylized filters, or AI artifacts.'
const PREFIX = 'apps/video-generator/video'
const SAVE_AUTO = { format: 'auto', codec: 'auto', 'format.codec': 'auto' }

const o = (id, i = 0) => [id, i]
const picture = (name) => ({ class_type: 'LoadImage', inputs: { image: name } })
const fitted = (from, width, height, method) => ({
  class_type: 'ResizeImageMaskNode',
  inputs: {
    input: from,
    resize_type: 'scale dimensions',
    'resize_type.width': width,
    'resize_type.height': height,
    'resize_type.crop': 'center',
    scale_method: method
  }
})
const sigmas = (list) => ({
  class_type: 'ManualSigmas',
  inputs: { sigmas: list }
})
const scheduled = (model, set, tuned) =>
  set.scheduler === TUNED
    ? sigmas(tuned)
    : {
        class_type: 'BasicScheduler',
        inputs: {
          model,
          scheduler: set.scheduler,
          steps: set.steps,
          denoise: 1
        }
      }
const noise = (seed) => ({
  class_type: 'RandomNoise',
  inputs: { noise_seed: seed }
})
const sampler = (name) => ({
  class_type: 'KSamplerSelect',
  inputs: { sampler_name: name }
})
const sampling = (noiseId, guideId, pickId, sigmasId, latent) => ({
  class_type: 'SamplerCustomAdvanced',
  inputs: {
    noise: o(noiseId),
    guider: o(guideId),
    sampler: o(pickId),
    sigmas: o(sigmasId),
    latent_image: latent
  }
})
const feeds = (g, id) =>
  Object.values(g).some((n) => Object.values(n.inputs ?? {}).some((v) => Array.isArray(v) && v[0] === id))
const saved = (g, fps, sound) => {
  if (!sound) delete g.sound
  if (g.audio_vae && !feeds(g, 'audio_vae')) delete g.audio_vae
  g.video = {
    class_type: 'CreateVideo',
    inputs: { images: o('frames'), ...(sound ? { audio: o('sound') } : {}), fps }
  }
  g.save = {
    class_type: 'SaveVideo',
    inputs: { video: o('video'), filename_prefix: PREFIX, ...SAVE_AUTO }
  }
}

const math = (expression, a, b) => ({
  class_type: 'ComfyMathExpression',
  inputs: {
    expression,
    'values.a': a,
    ...(b ? { 'values.b': b } : {})
  }
})

/** A prompt's `@image1`, `@video1` and `@audio1` tags as the `<Picture 1>`, `<Video 1>` and `<Audio 1>` tags MiniMax H3 reads, naming every reference the prompt leaves out. A video's own sound takes an audio number first, so the audio clips are counted after those. */
export function referencePrompt(prompt, refs) {
  const tracks = refs.filter((r) => r.kind === 'video' && r.sound).length
  const tagOf = {
    image: (n) => `<Picture ${n}>`,
    video: (n) => `<Video ${n}>`,
    audio: (n) => `<Audio ${n + tracks}>`
  }
  const tagged = prompt.replace(/@(image|video|audio)(\d+)/gi, (_, kind, n) =>
    tagOf[kind.toLowerCase()](Number(n))
  )
  const unnamed = Object.keys(tagOf)
    .flatMap((kind) =>
      refs.filter((r) => r.kind === kind).map((_, i) => tagOf[kind](i + 1))
    )
    .filter((tag) => !tagged.includes(tag))
  return unnamed.length
    ? `${tagged}\nUse ${unnamed.join(' and ')} as ${unnamed.length > 1 ? 'references' : 'a reference'}.`
    : tagged
}

function clipAt24(g, id, ref) {
  const part = (name) => `${id}_${name}`
  const parts = part('parts')
  g[id] = { class_type: 'LoadVideo', inputs: { file: ref.name } }
  g[part('cut')] = {
    class_type: 'Video Slice',
    inputs: {
      video: o(id),
      start_time: ref.start,
      duration: ref.length,
      strict_duration: false
    }
  }
  g[parts] = {
    class_type: 'GetVideoComponents',
    inputs: { video: o(part('cut')) }
  }
  g[part('count')] = {
    class_type: 'GetImageSize',
    inputs: { image: o(parts) }
  }
  g[part('frames')] = math(
    'max(1, round(a * 24 / b))',
    o(part('count'), 2),
    o(parts, 2)
  )
  g[part('repeat')] = math('max(1, ceil(24 / a))', o(parts, 2))
  g[part('slow')] = math('a < 24', o(parts, 2))
  g[part('fps')] = math('a * b', o(parts, 2), o(part('repeat'), 1))
  g[part('each')] = {
    class_type: 'RebatchImages',
    inputs: { images: o(parts), batch_size: 1 }
  }
  g[part('repeated')] = {
    class_type: 'RepeatImageBatch',
    inputs: { image: o(part('each')), amount: o(part('repeat'), 1) }
  }
  g[part('joined')] = {
    class_type: 'RebatchImages',
    inputs: { images: o(part('repeated')), batch_size: 4096 }
  }
  g[part('in')] = {
    class_type: 'ComfySwitchNode',
    inputs: {
      switch: o(part('slow'), 2),
      on_false: o(parts),
      on_true: o(part('joined'))
    }
  }
  g[part('timed')] = {
    class_type: 'CreateVideo',
    inputs: { images: o(part('in')), fps: o(part('fps'), 0) }
  }
  g[part('sampled')] = {
    class_type: 'VideoFrameSample',
    inputs: {
      video: o(part('timed')),
      num_frames: o(part('frames'), 1),
      strategy: 'uniform',
      seed: 0
    }
  }
  g[part('24')] = {
    class_type: 'GetVideoComponents',
    inputs: { video: o(part('sampled')) }
  }
}

function h3References(g, refs) {
  const seen = { image: 0, video: 0, audio: 0 }
  for (const ref of refs) {
    const at = seen[ref.kind]++
    const id = `${ref.kind === 'image' ? 'ref' : ref.kind === 'video' ? 'clip' : 'audio'}${at + 1}`
    if (ref.kind === 'image') {
      g[id] = picture(ref.name)
      g.cond.inputs[`ref_images.ref_image_${at}`] = o(id)
    } else if (ref.kind === 'video') {
      clipAt24(g, id, ref)
      g.cond.inputs[`ref_videos.ref_video_${at}`] = o(`${id}_24`)
      if (ref.sound)
        g.cond.inputs[`ref_video_audios.ref_video_audio_${at}`] = o(
          `${id}_parts`,
          1
        )
    } else {
      g[id] = { class_type: 'LoadAudio', inputs: { audio: ref.name } }
      g[`${id}_cut`] = {
        class_type: 'TrimAudioDuration',
        inputs: { audio: o(id), start_index: ref.start, duration: ref.length }
      }
      g.cond.inputs[`ref_audios.ref_audio_${at}`] = o(`${id}_cut`)
    }
  }
}

function h3Graph(
  g,
  {
    spec,
    where,
    fast,
    set,
    prompt,
    width,
    height,
    frames,
    seed,
    sound,
    start,
    end,
    refs
  }
) {
  const byRefs = refs.length > 0
  const pika = spec.id === 'pika'
  g.unet = {
    class_type: 'UNETLoader',
    inputs: {
      unet_name: (byRefs ? FILES.h3Refs : FILES.h3).name,
      weight_dtype: 'default'
    }
  }
  const lora = pika
    ? byRefs
      ? FILES.pikaRefs
      : FILES.pika
    : fast
      ? FILES.h3Fast
      : null
  if (lora)
    g.lora = {
      class_type: 'LoraLoaderModelOnly',
      inputs: { model: o('unet'), lora_name: lora.name, strength_model: 1 }
    }
  const model = o(lora ? 'lora' : 'unet')
  g.clip = {
    class_type: 'CLIPLoader',
    inputs: { clip_name: FILES.h3Text.name, type: 'minimax', device: 'default' }
  }
  g.vae = {
    class_type: 'VAELoader',
    inputs: { vae_name: where === 'cloud' ? H3_CLOUD_VAE : FILES.h3Vae.name }
  }
  g.audio_vae = {
    class_type: 'VAELoader',
    inputs: { vae_name: FILES.h3Audio.name }
  }
  if (byRefs) {
    g.cond = {
      class_type: 'MiniMaxH3ReferenceToVideo',
      inputs: {
        clip: o('clip'),
        prompt: referencePrompt(prompt, refs),
        width,
        height,
        length: frames,
        ref_image_size: 'match',
        vae: o('vae'),
        audio_vae: o('audio_vae')
      }
    }
    h3References(g, refs)
  } else {
    g.cond = {
      class_type: 'MiniMaxH3ImageToVideo',
      inputs: {
        clip: o('clip'),
        vae: o('vae'),
        prompt,
        width,
        height,
        length: frames
      }
    }
    if (start) {
      g.start = picture(start)
      g.start_fit = fitted(o('start'), width, height, 'lanczos')
      g.cond.inputs.first_frame = o('start_fit')
    }
    if (end) {
      g.end = picture(end)
      g.end_fit = fitted(o('end'), width, height, 'lanczos')
      g.cond.inputs.last_frame = o('end_fit')
    }
  }
  g.noise = noise(seed)
  g.guide = {
    class_type: 'BasicGuider',
    inputs: { model, conditioning: o('cond') }
  }
  g.pick = sampler(set.sampler)
  g.sigmas = scheduled(model, set, PIKA_SIGMAS)
  g.sample = sampling('noise', 'guide', 'pick', 'sigmas', o('cond', 1))
  g.frames = {
    class_type: 'VAEDecode',
    inputs: { samples: o('sample'), vae: o('vae') }
  }
  g.sound = {
    class_type: 'VAEDecodeAudio',
    inputs: { samples: o('sample'), vae: o('audio_vae') }
  }
  saved(g, H3_FPS, sound)
}

const written = (repeat, length) => ({
  max_length: length,
  sampling_mode: 'on',
  'sampling_mode.temperature': 0.7,
  'sampling_mode.top_k': 64,
  'sampling_mode.top_p': 0.95,
  'sampling_mode.min_p': 0.05,
  'sampling_mode.repetition_penalty': repeat,
  'sampling_mode.seed': 0,
  'sampling_mode.presence_penalty': 0,
  thinking: false,
  use_default_template: true
})

function ltxLoaders(g, { spec, both }) {
  if (spec.id === 'ltx25') {
    g.unet = {
      class_type: 'UNETLoader',
      inputs: { unet_name: FILES.ltx25.name, weight_dtype: 'default' }
    }
    g.clip = {
      class_type: 'CLIPLoader',
      inputs: { clip_name: FILES.ltx25Text.name, type: 'ltxv', device: 'default' }
    }
    g.vae = {
      class_type: 'VAELoader',
      inputs: { vae_name: FILES.ltx25Vae.name }
    }
    g.audio_vae = {
      class_type: 'VAELoader',
      inputs: { vae_name: FILES.ltx25Audio.name }
    }
    return { model: o('unet'), vae: o('vae'), writerModel: null }
  }
  const ckpt = (both ? FILES.ltx23Frames : FILES.ltx23).name
  g.ckpt = {
    class_type: 'CheckpointLoaderSimple',
    inputs: { ckpt_name: ckpt }
  }
  if (!both)
    g.lora = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: o('ckpt'),
        lora_name: FILES.ltx23Fast.name,
        strength_model: 0.5
      }
    }
  g.clip = {
    class_type: 'LTXAVTextEncoderLoader',
    inputs: {
      text_encoder: FILES.ltx23Text.name,
      ckpt_name: ckpt,
      device: 'default'
    }
  }
  g.audio_vae = {
    class_type: 'LTXVAudioVAELoader',
    inputs: { ckpt_name: ckpt }
  }
  const model = o(both ? 'ckpt' : 'lora')
  return { model, vae: o('ckpt', 2), writerModel: model }
}

function ltxPrompt(g, { spec, enhance, prompt, negative, seen, writerModel }) {
  let text = prompt
  if (enhance) {
    if (spec.id === 'ltx25') {
      g.writer = {
        class_type: 'CLIPLoader',
        inputs: {
          clip_name: FILES.ltx25Writer.name,
          type: 'ltxv',
          device: 'default'
        }
      }
      g.write = {
        class_type: 'TextGenerateLTX2Prompt',
        inputs: { clip: o('writer'), prompt, ...written(1.15, 600) }
      }
    } else {
      g.writer = {
        class_type: 'LoraLoader',
        inputs: {
          model: writerModel,
          clip: o('clip'),
          lora_name: FILES.ltx23Writer.name,
          strength_model: 1,
          strength_clip: 1
        }
      }
      g.write = {
        class_type: 'TextGenerateLTX2Prompt',
        inputs: { clip: o('writer', 1), prompt, ...written(1.05, 2048) }
      }
    }
    if (seen) g.write.inputs.image = seen
    g.enhanced = { class_type: 'PreviewAny', inputs: { source: o('write') } }
    text = o('write')
  }
  g.positive = {
    class_type: 'CLIPTextEncode',
    inputs: { clip: o('clip'), text }
  }
  g.negative = {
    class_type: 'CLIPTextEncode',
    inputs: { clip: o('clip'), text: negative }
  }
  g.cond = {
    class_type: 'LTXVConditioning',
    inputs: {
      positive: o('positive'),
      negative: o('negative'),
      frame_rate: spec.fps
    }
  }
}

const ltxGuide = (spec, model, from) =>
  spec.id === 'ltx25'
    ? {
        class_type: 'LTXVDualCFGGuider',
        inputs: {
          model,
          positive: o(from, 0),
          negative: o(from, 1),
          video_cfg: 1,
          audio_cfg: 1
        }
      }
    : {
        class_type: 'CFGGuider',
        inputs: { model, positive: o(from, 0), negative: o(from, 1), cfg: 1 }
      }

function ltxDecoded(g, { spec, vae, video, audio, sound }) {
  const tiles =
    spec.id === 'ltx25'
      ? { tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 16 }
      : { tile_size: 768, overlap: 64, temporal_size: 4096, temporal_overlap: 4 }
  g.frames = {
    class_type: 'VAEDecodeTiled',
    inputs: { samples: video, vae, ...tiles }
  }
  g.sound = {
    class_type: 'LTXVAudioVAEDecode',
    inputs: { samples: audio, audio_vae: o('audio_vae') }
  }
  saved(g, spec.fps, sound)
}

function ltxFramesGraph(g, args) {
  const { spec, set, width, height, frames, seed, start, end } = args
  const { model, vae, writerModel } = ltxLoaders(g, { spec, both: true })
  const compression = spec.id === 'ltx25' ? 18 : 25
  for (const [key, name] of [
    ['start', start],
    ['end', end]
  ]) {
    g[key] = picture(name)
    g[`${key}_fit`] = fitted(o(key), width, height, 'nearest-exact')
    g[`${key}_prep`] = {
      class_type: 'LTXVPreprocess',
      inputs: { image: o(`${key}_fit`), img_compression: compression }
    }
  }
  ltxPrompt(g, {
    ...args,
    negative: LTX_FRAMES_NEGATIVE,
    seen: o('start_prep'),
    writerModel
  })
  g.empty = {
    class_type: 'EmptyLTXVLatentVideo',
    inputs: { width, height, length: frames, batch_size: 1 }
  }
  g.start_guide = {
    class_type: 'LTXVAddGuide',
    inputs: {
      positive: o('cond', 0),
      negative: o('cond', 1),
      vae,
      latent: o('empty'),
      image: o('start_prep'),
      frame_idx: 0,
      strength: 0.7
    }
  }
  g.end_guide = {
    class_type: 'LTXVAddGuide',
    inputs: {
      positive: o('start_guide', 0),
      negative: o('start_guide', 1),
      vae,
      latent: o('start_guide', 2),
      image: o('end_prep'),
      frame_idx: -1,
      strength: 0.7
    }
  }
  g.empty_sound = {
    class_type: 'LTXVEmptyLatentAudio',
    inputs: {
      frames_number: frames,
      frame_rate: spec.fps,
      batch_size: 1,
      audio_vae: o('audio_vae')
    }
  }
  g.both = {
    class_type: 'LTXVConcatAVLatent',
    inputs: { video_latent: o('end_guide', 2), audio_latent: o('empty_sound') }
  }
  g.noise = noise(seed)
  g.guide = ltxGuide(spec, model, 'end_guide')
  g.pick =
    set.sampler === 'euler'
      ? { class_type: 'SamplerEulerAncestral', inputs: { eta: 0, s_noise: 1 } }
      : sampler(set.sampler)
  g.sigmas = scheduled(model, set, LTX_FIRST_SIGMAS)
  g.sample = sampling('noise', 'guide', 'pick', 'sigmas', o('both'))
  g.split = {
    class_type: 'LTXVSeparateAVLatent',
    inputs: { av_latent: o('sample', 1) }
  }
  g.cropped = {
    class_type: 'LTXVCropGuides',
    inputs: {
      positive: o('end_guide', 0),
      negative: o('end_guide', 1),
      latent: o('split', 0)
    }
  }
  ltxDecoded(g, { spec, vae, video: o('cropped', 2), audio: o('split', 1), sound: args.sound })
}

function ltxGraph(g, args) {
  const { spec, set, width, height, frames, seed, start, end } = args
  if (start && end) return ltxFramesGraph(g, args)
  const { model, vae, writerModel } = ltxLoaders(g, { spec, both: false })
  const upscaler = spec.id === 'ltx25' ? FILES.ltx25Upscaler : FILES.ltx23Upscaler
  let seen = null
  if (start) {
    g.start = picture(start)
    g.start_fit = fitted(o('start'), width, height, 'lanczos')
    g.start_small = {
      class_type: 'ResizeImageMaskNode',
      inputs: {
        input: o('start_fit'),
        resize_type: 'scale longer dimension',
        'resize_type.longer_size': 1536,
        scale_method: spec.id === 'ltx25' ? 'lanczos' : 'area'
      }
    }
    g.start_prep = {
      class_type: 'LTXVPreprocess',
      inputs: { image: o('start_small'), img_compression: 18 }
    }
    seen = spec.id === 'ltx25' ? o('start_prep') : o('start_small')
  }
  ltxPrompt(g, { ...args, negative: LTX_NEGATIVE, seen, writerModel })
  g.upscaler = {
    class_type: 'LatentUpscaleModelLoader',
    inputs: { model_name: upscaler.name }
  }
  g.empty = {
    class_type: 'EmptyLTXVLatentVideo',
    inputs: {
      width: width / 2,
      height: height / 2,
      length: frames,
      batch_size: 1
    }
  }
  if (start)
    g.first_frame = {
      class_type: 'LTXVImgToVideoInplace',
      inputs: {
        vae,
        image: o('start_prep'),
        latent: o('empty'),
        strength: 0.7,
        bypass: false
      }
    }
  g.empty_sound = {
    class_type: 'LTXVEmptyLatentAudio',
    inputs: {
      frames_number: frames,
      frame_rate: spec.fps,
      batch_size: 1,
      audio_vae: o('audio_vae')
    }
  }
  g.both1 = {
    class_type: 'LTXVConcatAVLatent',
    inputs: {
      video_latent: o(start ? 'first_frame' : 'empty'),
      audio_latent: o('empty_sound')
    }
  }
  g.noise1 = noise(seed)
  g.guide1 = ltxGuide(spec, model, 'cond')
  g.pick1 = sampler(set.sampler)
  g.sigmas1 = scheduled(model, set, LTX_FIRST_SIGMAS)
  g.pass1 = sampling('noise1', 'guide1', 'pick1', 'sigmas1', o('both1'))
  g.split1 = {
    class_type: 'LTXVSeparateAVLatent',
    inputs: { av_latent: o('pass1') }
  }
  g.upscaled = {
    class_type: 'LTXVLatentUpsampler',
    inputs: { samples: o('split1', 0), upscale_model: o('upscaler'), vae }
  }
  if (start)
    g.first_frame2 = {
      class_type: 'LTXVImgToVideoInplace',
      inputs: {
        vae,
        image: o('start_prep'),
        latent: o('upscaled'),
        strength: 1,
        bypass: false
      }
    }
  g.both2 = {
    class_type: 'LTXVConcatAVLatent',
    inputs: {
      video_latent: o(start ? 'first_frame2' : 'upscaled'),
      audio_latent: o('split1', 1)
    }
  }
  let second = 'cond'
  if (spec.id === 'ltx23') {
    g.cropped = {
      class_type: 'LTXVCropGuides',
      inputs: {
        positive: o('cond', 0),
        negative: o('cond', 1),
        latent: o('split1', 0)
      }
    }
    second = 'cropped'
  }
  g.noise2 = noise(42)
  g.guide2 = ltxGuide(spec, model, second)
  g.pick2 = sampler(set.sampler)
  g.sigmas2 = sigmas(LTX_SECOND_SIGMAS)
  g.sample = sampling('noise2', 'guide2', 'pick2', 'sigmas2', o('both2'))
  g.split2 = {
    class_type: 'LTXVSeparateAVLatent',
    inputs: { av_latent: o('sample') }
  }
  ltxDecoded(g, { spec, vae, video: o('split2', 0), audio: o('split2', 1), sound: args.sound })
}

/** Whether a run takes the model's fewer-steps LoRA: only MiniMax H3 has one, and not with references. */
export const fastFor = (model, fast, byRefs) =>
  MODELS[model].fast && Boolean(fast) && !byRefs

/** The ComfyUI workflow for one video: text only, from a first and last frame, or from references (`{ kind, name }`, and `start`, `length` in seconds and `sound` for a video or audio clip), by what the run carries. */
export function buildGraph({
  model,
  where,
  fast,
  enhance,
  steps,
  sampler: samplerName,
  scheduler,
  prompt,
  width,
  height,
  seconds,
  seed,
  sound = true,
  start = null,
  end = null,
  refs = []
}) {
  const spec = MODELS[model]
  const given = spec.refs ? refs : []
  const quick = fastFor(model, fast, given.length > 0)
  const set = spec.settings({ fast: quick, both: Boolean(start && end) })
  const tuned = set.scheduler === TUNED
  if (samplerName) set.sampler = samplerName
  if (scheduler && (tuned || scheduler !== TUNED)) set.scheduler = scheduler
  if (steps && set.scheduler !== TUNED) set.steps = steps
  const g = {}
  const args = {
    spec,
    where,
    fast: quick,
    enhance: spec.enhance !== null && Boolean(enhance),
    set,
    prompt,
    width,
    height,
    frames: framesOf(model, seconds),
    seed,
    sound,
    start,
    end,
    refs: given
  }
  if (spec.family === 'h3') h3Graph(g, args)
  else ltxGraph(g, args)
  return g
}

/** The sampling steps of a run's workflow, in order, for its progress. */
export const passesOf = (graph) =>
  ['pass1', 'sample'].filter((id) => graph?.[id])
