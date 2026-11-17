const HF = {
  qwen: 'https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main',
  h3: 'https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main'
}

/** The open model files a This computer run uses, with the loader that lists each one and where to download it. */
export const LOCAL_FILES = {
  editUnet: {
    folder: 'diffusion_models',
    node: 'UNETLoader',
    field: 'unet_name',
    name: 'qwen_image_2.1_turbo_int8_convrot.safetensors',
    label: 'Qwen Image 2.1 Turbo',
    size: 7256787829,
    url: `${HF.qwen}/diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors`
  },
  editText: {
    folder: 'text_encoders',
    node: 'CLIPLoader',
    field: 'clip_name',
    name: 'qwen3vl_8b_int8_convrot.safetensors',
    label: 'Qwen3-VL 8B text encoder',
    size: 9350798360,
    url: `${HF.qwen}/text_encoders/qwen3vl_8b_int8_convrot.safetensors`
  },
  editVae: {
    folder: 'vae',
    node: 'VAELoader',
    field: 'vae_name',
    name: 'qwen_image_2.1_vae_bf16.safetensors',
    label: 'Qwen Image 2.1 VAE',
    size: 675509688,
    url: `${HF.qwen}/vae/qwen_image_2.1_vae_bf16.safetensors`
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
  },
  h3Turbo: {
    folder: 'loras',
    node: 'LoraLoaderModelOnly',
    field: 'lora_name',
    name: 'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors',
    label: 'H3 4-step speed-up LoRA',
    size: 1956193000,
    url: `${HF.h3}/loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors`
  }
}

/** The newest ComfyUI nodes a This computer run uses; a ComfyUI without one of them is older than v0.37.0. */
export const LOCAL_NODES = [
  'TextGenerate',
  'TextEncodeQwenImage21',
  'QwenImage21Cache',
  'MiniMaxH3ReferenceToVideo',
  'ConcatenateVideo'
]

const STILL_SIGMAS =
  '1, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'
/** The still and shot sizes for each frame shape a run can ask for; a shape not listed is made tall. */
const SIZES = {
  '9:16': { still: { width: 768, height: 1344 }, shot: { width: 480, height: 864 } },
  '1:1': { still: { width: 1024, height: 1024 }, shot: { width: 640, height: 640 } },
  '16:9': { still: { width: 1344, height: 768 }, shot: { width: 864, height: 480 } }
}
const sizeOf = (ratio) => SIZES[ratio] ?? SIZES['9:16']
const FPS = 24

const o = (id, i = 0) => [id, i]

function loadPhotos(g, photoNames) {
  photoNames.forEach((n, i) => {
    g[`p${i + 1}`] = { class_type: 'LoadImage', inputs: { image: n } }
  })
  return photoNames.map((_, i) => o(`p${i + 1}`))
}

function shotFrames(seconds) {
  const n = Math.max(5, Math.round(seconds * FPS))
  return n + ((((5 - (n % 17)) % 17) + 17) % 17)
}

/**
 * The graph that writes the script on This computer: Qwen3-VL 8B looks at the product photos and answers `prompt`,
 * shown as text by the `answer` node.
 * @param {{ photoNames: string[], prompt: string, seed: number }} args
 * @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>}
 */
export function localScriptGraph({ photoNames, prompt, seed }) {
  const g = {}
  const [first, ...rest] = loadPhotos(g, photoNames)
  g.fit = {
    class_type: 'ImageScale',
    inputs: {
      image: first,
      upscale_method: 'lanczos',
      width: 768,
      height: 0,
      crop: 'disabled'
    }
  }
  if (rest.length) {
    g.photos = { class_type: 'BatchImagesNode', inputs: { 'images.image0': o('fit') } }
    rest.forEach((photo, i) => {
      g.photos.inputs[`images.image${i + 1}`] = photo
    })
  }
  g.reader = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: LOCAL_FILES.editText.name,
      type: 'stable_diffusion',
      device: 'default'
    }
  }
  g.write = {
    class_type: 'TextGenerate',
    inputs: {
      clip: o('reader'),
      prompt,
      image: rest.length ? o('photos') : o('fit'),
      max_length: 1024,
      sampling_mode: 'on',
      'sampling_mode.temperature': 0.7,
      'sampling_mode.top_k': 64,
      'sampling_mode.top_p': 0.95,
      'sampling_mode.min_p': 0.05,
      'sampling_mode.repetition_penalty': 1.05,
      'sampling_mode.seed': seed
    }
  }
  g.answer = { class_type: 'PreviewAny', inputs: { source: o('write') } }
  return g
}

/**
 * The graph that makes stills on This computer: Qwen Image 2.1 Turbo draws each of `stills` (`{ n, prompt }`) as a
 * photo in the frame shape `ratio` (9:16, 1:1 or 16:9; tall when not given), with the product photos and then the
 * first shot `firstName`, when given, as reference pictures. Shot n is saved by node `s<n>_save`.
 * @param {{ photoNames: string[], firstName?: string, ratio?: string, stills: { n: number, prompt: string }[], seed: number }} args
 * @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>}
 */
export function localStillsGraph({ photoNames, firstName, ratio, stills, seed }) {
  const g = {}
  const refs = loadPhotos(g, photoNames)
  if (firstName) {
    g.first = { class_type: 'LoadImage', inputs: { image: firstName } }
    refs.push(o('first'))
  }
  g.q_unet = {
    class_type: 'UNETLoader',
    inputs: { unet_name: LOCAL_FILES.editUnet.name, weight_dtype: 'default' }
  }
  g.q_model = {
    class_type: 'QwenImage21Cache',
    inputs: { model: o('q_unet'), device: 'auto', dtype: 'default' }
  }
  g.q_clip = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: LOCAL_FILES.editText.name,
      type: 'qwen_image',
      device: 'default'
    }
  }
  g.q_vae = {
    class_type: 'VAELoader',
    inputs: { vae_name: LOCAL_FILES.editVae.name }
  }
  g.q_pick = { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } }
  g.q_sigmas = { class_type: 'ManualSigmas', inputs: { sigmas: STILL_SIGMAS } }
  g.q_size = {
    class_type: 'EmptyLatentImage',
    inputs: { ...sizeOf(ratio).still, batch_size: 1 }
  }
  for (const { n, prompt } of stills) {
    const s = `s${n}`
    const text = {
      clip: o('q_clip'),
      prompt,
      negative_prompt: '',
      vae: o('q_vae'),
      resolution: 768
    }
    refs.forEach((ref, i) => {
      text[`images.image_${i + 1}`] = ref
    })
    g[`${s}_text`] = { class_type: 'TextEncodeQwenImage21', inputs: text }
    g[`${s}_guide`] = {
      class_type: 'CFGGuider',
      inputs: {
        model: o('q_model'),
        positive: o(`${s}_text`, 0),
        negative: o(`${s}_text`, 1),
        cfg: 1
      }
    }
    g[`${s}_noise`] = {
      class_type: 'RandomNoise',
      inputs: { noise_seed: seed + n }
    }
    g[s] = {
      class_type: 'SamplerCustomAdvanced',
      inputs: {
        noise: o(`${s}_noise`),
        guider: o(`${s}_guide`),
        sampler: o('q_pick'),
        sigmas: o('q_sigmas'),
        latent_image: o('q_size')
      }
    }
    g[`${s}_img`] = {
      class_type: 'VAEDecode',
      inputs: { samples: o(s), vae: o('q_vae') }
    }
    g[`${s}_save`] = {
      class_type: 'SaveImage',
      inputs: {
        images: o(`${s}_img`),
        filename_prefix: 'apps/product-ads/shot'
      }
    }
  }
  return g
}

/**
 * The graph that brings the stills to life on This computer: MiniMax H3 makes each of `shots`
 * (`{ still, prompt, seconds }`) as a video in the frame shape `ratio` (tall when not given) with its own sound, the
 * line it says written in its prompt, then ConcatenateVideo joins them in order and node `save` saves the ad.
 * @param {{ shots: { still: string, prompt: string, seconds: number }[], ratio?: string, seed: number }} args
 * @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>}
 */
export function localVideoGraph({ shots, ratio, seed }) {
  const g = {}
  g.h_unet = {
    class_type: 'UNETLoader',
    inputs: { unet_name: LOCAL_FILES.h3.name, weight_dtype: 'default' }
  }
  g.h_turbo = {
    class_type: 'LoraLoaderModelOnly',
    inputs: {
      model: o('h_unet'),
      lora_name: LOCAL_FILES.h3Turbo.name,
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
    inputs: { vae_name: LOCAL_FILES.h3Vae.name }
  }
  g.h_audio_vae = {
    class_type: 'VAELoader',
    inputs: { vae_name: LOCAL_FILES.h3Audio.name }
  }
  g.h_pick = {
    class_type: 'KSamplerSelect',
    inputs: { sampler_name: 'res_multistep' }
  }
  g.h_steps = {
    class_type: 'BasicScheduler',
    inputs: { model: o('h_turbo'), scheduler: 'simple', steps: 4, denoise: 1 }
  }
  g.join = { class_type: 'ConcatenateVideo', inputs: { codec: 'auto' } }
  shots.forEach(({ still, prompt, seconds }, i) => {
    const c = `c${i + 1}`
    g[`st${i + 1}`] = { class_type: 'LoadImage', inputs: { image: still } }
    g[`${c}_ref`] = {
      class_type: 'MiniMaxH3ReferenceToVideo',
      inputs: {
        clip: o('h_clip'),
        prompt,
        ...sizeOf(ratio).shot,
        length: shotFrames(seconds),
        ref_image_size: 'match',
        vae: o('h_vae'),
        audio_vae: o('h_audio_vae'),
        'ref_images.ref_image_0': o(`st${i + 1}`)
      }
    }
    g[`${c}_noise`] = {
      class_type: 'RandomNoise',
      inputs: { noise_seed: seed + i }
    }
    g[`${c}_guide`] = {
      class_type: 'BasicGuider',
      inputs: { model: o('h_turbo'), conditioning: o(`${c}_ref`, 0) }
    }
    g[c] = {
      class_type: 'SamplerCustomAdvanced',
      inputs: {
        noise: o(`${c}_noise`),
        guider: o(`${c}_guide`),
        sampler: o('h_pick'),
        sigmas: o('h_steps'),
        latent_image: o(`${c}_ref`, 1)
      }
    }
    g[`${c}_frames`] = {
      class_type: 'VAEDecode',
      inputs: { samples: o(c), vae: o('h_vae') }
    }
    g[`${c}_sound`] = {
      class_type: 'VAEDecodeAudio',
      inputs: { samples: o(c), vae: o('h_audio_vae') }
    }
    g[`${c}_video`] = {
      class_type: 'CreateVideo',
      inputs: { images: o(`${c}_frames`), audio: o(`${c}_sound`), fps: FPS }
    }
    g.join.inputs[`videos.video${i}`] = o(`${c}_video`)
  })
  g.save = {
    class_type: 'SaveVideo',
    inputs: {
      video: o('join'),
      filename_prefix: 'apps/product-ads/ad',
      format: 'auto',
      'format.codec': 'auto'
    }
  }
  return g
}
