const HF = {
  qwen: 'https://huggingface.co/Comfy-Org/Qwen3.5/resolve/main',
  h3: 'https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main'
}

/** The open model files a This computer run uses, with the loader that lists each one and where to download it. */
export const LOCAL_FILES = {
  writer: {
    folder: 'text_encoders',
    node: 'CLIPLoader',
    field: 'clip_name',
    name: 'qwen3.5_9b_int8_convrot.safetensors',
    label: 'Qwen 3.5 9B',
    size: 9748121532,
    url: `${HF.qwen}/text_encoders/qwen3.5_9b_int8_convrot.safetensors`
  },
  h3: {
    folder: 'diffusion_models',
    node: 'UNETLoader',
    field: 'unet_name',
    name: 'minimax_h3_ref2va_pruned_int8_convrot.safetensors',
    label: 'MiniMax H3 Int8',
    size: 20970379616,
    url: `${HF.h3}/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors`
  },
  pika: {
    folder: 'loras',
    node: 'LoraLoaderModelOnly',
    field: 'lora_name',
    name: 'pika_h3_flex_ref2va_v1_bf16.safetensors',
    label: 'Pika H3 Flex LoRA',
    size: 1956172304,
    url: `${HF.h3}/loras/pika_h3_flex_ref2va_v1_bf16.safetensors`
  },
  h3Text: {
    folder: 'text_encoders',
    node: 'CLIPLoader',
    field: 'clip_name',
    name: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
    label: 'Qwen3-VL 32B text encoder',
    size: 15687142551,
    url: `${HF.h3}/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors`
  },
  h3Vae: {
    folder: 'vae',
    node: 'VAELoader',
    field: 'vae_name',
    name: 'minimax_h3_video_vae_int8_convrot.safetensors',
    label: 'H3 video VAE',
    size: 2811065184,
    url: `${HF.h3}/vae/minimax_h3_video_vae_int8_convrot.safetensors`
  },
  h3Audio: {
    folder: 'vae',
    node: 'VAELoader',
    field: 'vae_name',
    name: 'minimax_h3_audio_vae_fp32.safetensors',
    label: 'H3 sound VAE',
    size: 605254808,
    url: `${HF.h3}/vae/minimax_h3_audio_vae_fp32.safetensors`
  }
}

/** The files Comfy Cloud has in place of a This computer file of the same model: its loaders do not list the int8 builds. */
export const CLOUD_FILES = {
  writer: 'qwen3.5_9b_bf16.safetensors',
  h3Vae: 'minimax_h3_video_vae_fp16.safetensors'
}
const fileFor = (key, where) => (where === 'cloud' && CLOUD_FILES[key]) || LOCAL_FILES[key].name

/** The ComfyUI nodes a This computer run needs that an older ComfyUI does not have. */
export const LOCAL_NODES = [
  'TextGenerateV2',
  'MiniMaxH3ReferenceToVideo',
  'ManualSigmas',
  'CreateVideo'
]

const PIKA_SIGMAS = '1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0'
/** The 768p frame for each shape a run can ask for, the native size of the open Pika H3 Flex weights; a shape not listed is made tall. */
const SIZES = {
  '9:16': { width: 768, height: 1344 },
  '1:1': { width: 768, height: 768 },
  '16:9': { width: 1344, height: 768 }
}
const FPS = 24

const o = (id, i = 0) => [id, i]

function loadPhotos(g, photoNames) {
  return photoNames.map((n, i) => {
    g[`p${i + 1}`] = { class_type: 'LoadImage', inputs: { image: n } }
    return o(`p${i + 1}`)
  })
}

function frames(seconds) {
  const n = Math.max(5, Math.round(seconds * FPS))
  return n + ((((5 - (n % 17)) % 17) + 17) % 17)
}

/**
 * The graph that writes the MiniMax H3 prompt: Qwen 3.5 9B looks at the product photos (`photoNames`, or the Comfy Cloud
 * `uploads`, in order) with `system` as its system prompt and answers `prompt`, shown as text by the `show` node. It
 * runs on This computer, or on Comfy Cloud's GPUs when `where` is 'cloud'.
 * @param {{ photoNames?: string[], uploads?: string[], prompt: string, system: string, seed: number, where?: string }} args
 * @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>}
 */
export function localWriterGraph({ photoNames, uploads, prompt, system, seed, where = 'local' }) {
  const g = {}
  const photos = loadPhotos(g, photoNames ?? uploads)
  g.llm = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: fileFor('writer', where),
      type: 'stable_diffusion',
      device: 'default'
    }
  }
  g.write = {
    class_type: 'TextGenerateV2',
    inputs: {
      clip: o('llm'),
      prompt,
      max_length: 2048,
      sampling_mode: 'on',
      'sampling_mode.temperature': 0.7,
      'sampling_mode.top_k': 64,
      'sampling_mode.top_p': 0.95,
      'sampling_mode.min_p': 0.05,
      'sampling_mode.repetition_penalty': 1.05,
      'sampling_mode.presence_penalty': 0,
      'sampling_mode.seed': seed,
      thinking: false,
      use_default_template: true,
      mtp: 'auto',
      system_prompt: system
    }
  }
  photos.forEach((photo, i) => {
    g.write.inputs[`images.image${i + 1}`] = photo
  })
  g.show = { class_type: 'PreviewAny', inputs: { source: o('write') } }
  return g
}

/**
 * The graph that films the ad in one pass: MiniMax H3 Ref2VA with the Pika H3 Flex Ref2VA LoRA makes `length` seconds of
 * video with its own sound from `prompt`, with the product photos (`photoNames`, or the Comfy Cloud `uploads`) as
 * <Picture 1>, <Picture 2> and so on, at 768p in the frame shape `ratio` (tall when not given). Six steps with Pika's
 * released schedule. It runs on This computer, or on Comfy Cloud's GPUs when `where` is 'cloud'. The sampler is node
 * `film` and node `save` saves the ad.
 * @param {{ photoNames?: string[], uploads?: string[], prompt: string, ratio?: string, length: number, seed: number, where?: string }} args
 * @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>}
 */
export function localFilmGraph({ photoNames, uploads, prompt, ratio, length, seed, where = 'local' }) {
  const g = {}
  const photos = loadPhotos(g, photoNames ?? uploads)
  g.h_unet = {
    class_type: 'UNETLoader',
    inputs: { unet_name: LOCAL_FILES.h3.name, weight_dtype: 'default' }
  }
  g.h_pika = {
    class_type: 'LoraLoaderModelOnly',
    inputs: {
      model: o('h_unet'),
      lora_name: LOCAL_FILES.pika.name,
      strength_model: 1
    }
  }
  g.h_clip = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: LOCAL_FILES.h3Text.name,
      type: 'minimax',
      device: 'default'
    }
  }
  g.h_vae = {
    class_type: 'VAELoader',
    inputs: { vae_name: fileFor('h3Vae', where) }
  }
  g.h_audio_vae = {
    class_type: 'VAELoader',
    inputs: { vae_name: LOCAL_FILES.h3Audio.name }
  }
  g.h_ref = {
    class_type: 'MiniMaxH3ReferenceToVideo',
    inputs: {
      clip: o('h_clip'),
      prompt,
      ...(SIZES[ratio] ?? SIZES['9:16']),
      length: frames(length),
      ref_image_size: 'match',
      vae: o('h_vae'),
      audio_vae: o('h_audio_vae')
    }
  }
  photos.forEach((photo, i) => {
    g.h_ref.inputs[`ref_images.ref_image_${i}`] = photo
  })
  g.h_noise = { class_type: 'RandomNoise', inputs: { noise_seed: seed } }
  g.h_guide = {
    class_type: 'BasicGuider',
    inputs: { model: o('h_pika'), conditioning: o('h_ref', 0) }
  }
  g.h_pick = { class_type: 'KSamplerSelect', inputs: { sampler_name: 'lcm' } }
  g.h_sigmas = { class_type: 'ManualSigmas', inputs: { sigmas: PIKA_SIGMAS } }
  g.film = {
    class_type: 'SamplerCustomAdvanced',
    inputs: {
      noise: o('h_noise'),
      guider: o('h_guide'),
      sampler: o('h_pick'),
      sigmas: o('h_sigmas'),
      latent_image: o('h_ref', 1)
    }
  }
  g.frames = {
    class_type: 'VAEDecode',
    inputs: { samples: o('film'), vae: o('h_vae') }
  }
  g.sound = {
    class_type: 'VAEDecodeAudio',
    inputs: { samples: o('film'), vae: o('h_audio_vae') }
  }
  g.video = {
    class_type: 'CreateVideo',
    inputs: { images: o('frames'), audio: o('sound'), fps: FPS }
  }
  g.save = {
    class_type: 'SaveVideo',
    inputs: {
      video: o('video'),
      filename_prefix: 'apps/product-ads/ad',
      format: 'auto',
      'format.codec': 'auto'
    }
  }
  return g
}
