const anima = 'circlestone-labs/Anima'
const moss = 'Comfy-Org/MOSS-Image'
const qwen = 'Comfy-Org/Qwen-Image-2.1'
const minimax = 'Comfy-Org/MiniMax-H3-Image'
const ming = 'Comfy-Org/Ming-Image'
const krea = 'Comfy-Org/Krea-2'
const zImage = 'Comfy-Org/Z-Image-Turbo'

function weights(repo, folder, name) {
  const prefix = repo === anima || repo === zImage ? 'split_files/' : ''
  return { folder, name, url: `https://huggingface.co/${repo}/resolve/main/${prefix}${folder}/${name}` }
}

export function installedFilename(paths, variants) {
  for (const name of variants) {
    const path = paths.find((p) => p === name) ?? paths.find((p) => p.split(/[\\/]/).pop() === name)
    if (path) return path
  }
}
function animaModel(label, checkpoint, steps, cfg) {
  return {
    family: 'anima',
    label,
    example:
      'A hand-painted storybook scene of a little red train crossing a stone bridge above an alpine meadow. Wildflowers in the foreground, soft morning light.',
    modes: ['create'],
    clip: 'stable_diffusion',
    steps,
    cfg,
    files: [
      weights(anima, 'diffusion_models', checkpoint),
      weights(anima, 'text_encoders', 'qwen_3_06b_base.safetensors'),
      weights(anima, 'vae', 'qwen_image_vae.safetensors'),
    ],
  }
}

function lora(repo, name) {
  return { folder: 'loras', name, url: `https://huggingface.co/${repo}/resolve/main/${name}` }
}
const mossTurboLora = lora('comfyanonymous/rehost_MOSS', 'moss_sft_4step_lora_lvladikov_39K.safetensors')
const mossTurboSigmas = [1.0000, 0.9100, 0.7170, 0.0240, 0.0000]
const mossSft = {
  label: 'MOSS SFT',
  logo: '/icons/ai-models/moss.svg',
  family: 'moss',
  example:
    'A screenprinted travel poster of a mountain lake at sunrise. Pine trees frame the water, a yellow canoe rests on the shore, and the title reads “LAKE DAY” in cream letters.',
  modes: ['create'],
  clip: 'moss_image',
  sampler: 'er_sde',
  steps: 25,
  cfg: 2.5,
  files: [
    weights(moss, 'diffusion_models', 'moss_image_sft_int8_convrot.safetensors'),
    {
      ...weights(moss, 'text_encoders', 'qwen3.5_9b_w4a8_gptq.safetensors'),
      aliases: ['qwen3.5_9b_bf16.safetensors', 'qwen3.5_9b_int8_convrot.safetensors'],
    },
    weights(moss, 'vae', 'flux2-vae_small.safetensors'),
  ],
}
const mossTurbo = {
  ...mossSft,
  label: 'MOSS Turbo (4-step)',
  sampler: 'euler',
  sigmas: mossTurboSigmas,
  steps: mossTurboSigmas.length - 1,
  cfg: 1,
  files: [...mossSft.files, mossTurboLora],
}

export const models = {
  moss: mossSft,
  'moss-turbo': mossTurbo,
  anima: animaModel('Anima Base 1.0', 'anima-base-v1.0.safetensors', 30, 4),
  'anima-turbo': {
    ...animaModel('Anima Turbo 1.1', 'anima-turbo-v1.1.safetensors', 8, 1),
    sampler: 'euler',
  },
  qwen: {
    label: 'Qwen Image 2.1',
    logo: '/icons/ai-models/qwen.svg',
    maxEditImages: 16,
    example:
      'A sunlit greenhouse filled with potted herbs, terracotta tiles and handwritten plant labels, photographed on a quiet spring morning.',
    modes: ['create', 'edit'],
    clip: 'qwen_image',
    steps: 25,
    cfg: 1,
    files: [
      weights(qwen, 'diffusion_models', 'qwen_image_2.1_int8_convrot.safetensors'),
      weights(qwen, 'text_encoders', 'qwen3vl_8b_int8_convrot.safetensors'),
      weights(qwen, 'vae', 'qwen_image_2.1_vae_bf16.safetensors'),
    ],
  },
  minimax: {
    label: 'MiniMax H3 Image',
    logo: '/icons/ai-models/minimax.svg',
    maxEditImages: 100,
    example:
      'A colorful paper-cut illustration of a lighthouse above a calm blue bay, with tiny sailboats and a clear sky.',
    modes: ['create', 'edit'],
    clip: 'minimax',
    steps: 6,
    cfg: 1,
    files: [
      weights(minimax, 'diffusion_models', 'minimax_h3_image_pruned_w4a8.safetensors'),
      weights(minimax, 'text_encoders', 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors'),
      weights(minimax, 'vae', 'minimax_h3_image_vae_fp16.safetensors'),
    ],
  },
  ming: {
    label: 'Ming Image 0.2 Design',
    example:
      'Design a botanical poster on warm ivory paper. At the top, set the title “FIELD NOTES” in forest-green letters. Center a detailed fern illustration beneath it. At the bottom, add a small label reading “Plate 01”.',
    modes: ['create'],
    clip: 'qwen_image',
    steps: 12,
    cfg: 1,
    files: [
      weights(ming, 'diffusion_models', 'ming_image_0.2_design_int8_convrot.safetensors'),
      weights(ming, 'text_encoders', 'ming_image_0.2_ling_mini_2.0_w4a8.safetensors'),
      weights(ming, 'vae', 'ming_image_vae_bf16.safetensors'),
    ],
  },
  'krea2-turbo': {
    label: 'Krea 2 Turbo',
    logo: '/icons/ai-models/krea.svg',
    example:
      'A kingfisher lands on a willow branch above a quiet river. Its blue wings catch the morning light, and a single ripple breaks the reflection below. Close-up wildlife photograph.',
    modes: ['create'],
    clip: 'krea2',
    steps: 8,
    cfg: 1,
    files: [
      weights(krea, 'diffusion_models', 'krea2_turbo_int8_convrot.safetensors'),
      weights(krea, 'text_encoders', 'qwen3vl_4b_int8_convrot.safetensors'),
      weights(krea, 'vae', 'qwen_image_vae.safetensors'),
    ],
  },
  zimage: {
    label: 'Z-Image Turbo',
    example:
      'A close-up photograph of a blue ceramic cup next to a ripe pear on a linen tablecloth, with soft window light.',
    modes: ['create'],
    clip: 'lumina2',
    sampler: 'res_multistep',
    steps: 8,
    cfg: 1,
    files: [
      weights(zImage, 'diffusion_models', 'z_image_turbo_int8_convrot.safetensors'),
      weights(zImage, 'text_encoders', 'qwen_3_4b.safetensors'),
      weights(zImage, 'vae', 'ae.safetensors'),
    ],
  },
}

export function includedLoraNames(model) {
  return (models[model]?.files ?? []).filter((file) => file.folder === 'loras').map((file) => file.name)
}

const retiredModels = { 'moss-hires': 'moss', 'moss-hires-turbo': 'moss-turbo' }
export const currentImageModel = (id) => retiredModels[id] ?? id

export function migrateModelDraft(saved) {
  const form = saved.forms?.create
  const stacks = new Map(saved.loras)
  for (const [old, model] of Object.entries(retiredModels)) {
    const active = form?.model === old
    for (const [values, prefix] of [[saved.prompts, ''], [saved.sampling, ''], [saved.negativePrompts, 'create/']]) {
      if (values && Object.hasOwn(values, prefix + old)) {
        if (active || !Object.hasOwn(values, prefix + model)) values[prefix + model] = values[prefix + old]
        delete values[prefix + old]
      }
    }
    for (const where of ['local/', 'cloud/']) {
      if (!stacks.has(where + old)) continue
      if (active || !stacks.has(where + model)) stacks.set(where + model, stacks.get(where + old))
      stacks.delete(where + old)
    }
    if (active) {
      form.model = model
      form.sizePreset = recipeSizePreset(form, Number(form.width), Number(form.height))
      if (form.prompt !== undefined) (saved.prompts ??= {})[model] = form.prompt
    }
  }
  if (saved.loras) saved.loras = Array.from(stacks)
}

export function savedModelLabel({ settings, graph }) {
  const id = settings.model
  if (id === 'moss-hires') return 'MOSS HiRes'
  if (id === 'moss-hires-turbo') return 'MOSS HiRes Turbo'
  if (id === 'moss-turbo' && graph?.sample?.class_type === 'KSampler') return 'MOSS Turbo DMD2'
  if (id === 'moss' && graph?.model?.inputs?.unet_name?.endsWith('moss_image_base_int8_convrot.safetensors')) return 'MOSS Base'
  return models[id].label
}

// The Turbo recipes use guidance 1 and MiniMax zeroes the negative conditioning.
const negativeDefaults = {
  anima: 'worst quality, low quality, blurry, jpeg artifacts',
  moss: 'watermark, jpeg artifacts',
  qwen: '',
}
export const defaultNegativePrompt = (model) => negativeDefaults[currentImageModel(model)]

export function recipeNegativePrompt(settings) {
  const preset = defaultNegativePrompt(settings?.model)
  return preset === undefined ? undefined : settings.negativePrompt ?? preset
}

export function scopedNegativePrompt(selected, source, override) {
  const fallback = recipeNegativePrompt(selected)
  if (fallback !== undefined) return override ?? recipeNegativePrompt(source) ?? fallback
}

const standardSizes = {
  '1:1': [1024, 1024],
  '3:2': [1248, 832],
  '2:3': [832, 1248],
  '4:3': [1152, 864],
  '3:4': [864, 1152],
  '16:9': [1536, 864],
  '9:16': [864, 1536],
}
const fourMegapixelSizes = {
  '1:1': [2048, 2048],
  '3:2': [2528, 1696],
  '2:3': [1696, 2528],
  '4:3': [2400, 1792],
  '3:4': [1792, 2400],
  '16:9': [2752, 1536],
  '9:16': [1536, 2752],
}
const mossSizes = {
  ...standardSizes,
  '16:9@1': [1280, 720],
  '9:16@1': [720, 1280],
  ...Object.fromEntries(Object.entries(fourMegapixelSizes).map(([ratio, size]) => [ratio + '@4', size])),
  '1:1@8': [2880, 2880],
  '3:2@8': [3456, 2304],
  '2:3@8': [2304, 3456],
  '16:9@8': [3840, 2160],
  '9:16@8': [2160, 3840],
}
const minimaxSizes = {
  '1:1': [4096, 4096],
  '3:2': [5024, 3360],
  '2:3': [3360, 5024],
  '4:3': [4736, 3552],
  '3:4': [3552, 4736],
  '16:9': [5472, 3072],
  '9:16': [3072, 5472],
  '21:9': [6272, 2688],
}
const mingSizes = {
  '1:1': [2048, 2048],
  '3:2': [2496, 1664],
  '2:3': [1664, 2496],
  '4:3': [2432, 1824],
  '3:4': [1824, 2432],
  '16:9': [2560, 1440],
  '9:16': [1440, 2560],
  '1:1@1': [1024, 1024],
}
export function outputSizes(model) {
  if (models[model]?.family === 'moss') return mossSizes
  return ({ qwen: fourMegapixelSizes, minimax: minimaxSizes, ming: mingSizes })[model] ?? standardSizes
}

export function recipeMode(entry) {
  return entry.settings.mode ?? (entry.graph?.source ? 'edit' : 'create')
}

export function samplingSettings({ model, negativePrompt, steps, sampler, cfg }) {
  const spec = models[currentImageModel(model)]
  const defaultCfg = model === 'qwen' && negativePrompt?.trim() ? 2 : spec.cfg
  return {
    steps: spec.sigmas ? spec.steps : steps ?? spec.steps,
    sampler: sampler ?? spec.sampler ?? 'euler',
    cfg: defaultCfg > 1 ? cfg ?? defaultCfg : defaultCfg,
  }
}

function generationRecipeKey(entry) {
  const s = entry.settings
  return JSON.stringify([
    s.model, s.where ?? 'local', s.prompt?.trim(), Number(s.width ?? entry.width), Number(s.height ?? entry.height),
    recipeNegativePrompt(s)?.trim(), (s.loras ?? []).map(({ name, strength }) => [name, strength]),
    samplingSettings(s),
  ])
}

export function unusedImageSeed(recipe, existing, randomSeed) {
  const edit = recipeMode(recipe) === 'edit'
  const source = recipe.parent ?? recipe.parents?.[0]
  const key = edit ? null : generationRecipeKey(recipe)
  const used = (seed) => existing.some((entry) => {
    if (entry.settings?.seed == null || Number(entry.settings.seed) !== seed) return false
    if (edit) {
      return source != null && (entry.id === source ||
        (recipeMode(entry) === 'edit' && (entry.parent ?? entry.parents?.[0]) === source))
    }
    return recipeMode(entry) === 'create' && generationRecipeKey(entry) === key
  })
  let seed = recipe.settings.seed
  if (used(seed)) {
    seed = randomSeed()
    while (used(seed)) seed = (seed + 1) >>> 0
  }
  return seed
}

export function regenerationSettings(entry, selected, seed) {
  const original = entry.settings
  const { model, where } = selected
  const edit = recipeMode(entry) === 'edit' && models[model].modes.includes('edit')
  const sameModel = currentImageModel(original.model) === model && (original.where ?? 'local') === where
    && (!original.build || original.build === selected.build)
  return {
    ...original,
    model,
    where,
    build: selected.build,
    mode: edit ? 'edit' : 'create',
    negativePrompt: scopedNegativePrompt(selected, original),
    steps: selected.steps,
    sampler: selected.sampler,
    cfg: selected.cfg,
    sizePreset: !edit && original.sizePreset === 'source' ? 'custom' : original.sizePreset,
    loras: structuredClone((sameModel ? original.loras : selected.loras) ?? []),
    seed: seed === original.seed ? (seed + 1) >>> 0 : seed,
  }
}

export function recipeSizePreset(settings, width, height, base) {
  const preset = settings.sizePreset
  if (preset === 'custom') return preset
  if ((!preset || preset === 'source') && base && base.width === width && base.height === height) return 'source'
  if (preset === 'small' && width === 512 && height === 512) return preset
  const sizes = outputSizes(settings.model)
  return Object.keys(sizes).find((key) => sizes[key][0] === width && sizes[key][1] === height) ?? 'custom'
}

export function editSize(edit, base) {
  if (edit.sizePreset === 'source' && base) return [base.width, base.height]
  if (edit.sizePreset === 'custom') return [edit.width, edit.height]
  if (edit.sizePreset === 'small') return [512, 512]
  const sizes = outputSizes(edit.model)
  return sizes[edit.sizePreset] ?? sizes['1:1']
}

export function validateEditReferences(spec, count, editing) {
  if (!count) return
  if (!editing || !spec.maxEditImages)
    throw new Error('Add reference images to an image edit with a base image.')
  if (count >= spec.maxEditImages)
    throw new Error(`Use up to ${spec.maxEditImages} images in a ${spec.label} edit, including the base.`)
}

const node = (class_type, inputs) => ({ class_type, inputs })
const align = (pixels, multiple) => Math.ceil(pixels / multiple) * multiple
const resize = (image, width, height, crop = 'disabled') =>
  node('ImageScale', { image, width, height, crop, upscale_method: 'lanczos' })

export function workflow({
  model,
  prompt,
  negativePrompt,
  steps,
  sampler,
  cfg,
  seed,
  width,
  height,
  source,
  editReferences = [],
  mode = source ? 'edit' : 'create',
  mask,
  region,
  sizePreset = 'source',
  sourceWidth = width,
  sourceHeight = height,
  filenames = {},
  loras = [],
}) {
  const spec = models[model]
  const negativeText = recipeNegativePrompt({ model, negativePrompt })?.trim() ?? ''
  if (!spec.modes.includes(mode)) throw new Error(`${spec.label} cannot run in this mode.`)
  const editing = mode === 'edit'
  if (editing && !source) throw new Error('Choose a source image for this edit.')
  validateEditReferences(spec, editReferences.length, editing)
  const multiple = ['qwen', 'minimax'].includes(model) ? 32 : 16
  const sampleWidth = align(width, multiple),
    sampleHeight = align(height, multiple)
  const [unet, clip, vae] = spec.files.map((file) => filenames[file.name] ?? file.name)
  const graph = {
    model: node('UNETLoader', { unet_name: unet, weight_dtype: 'default' }),
    clip: node('CLIPLoader', { clip_name: clip, type: spec.clip }),
    vae: node('VAELoader', { vae_name: vae }),
  }
  let modelInput = ['model', 0],
    clipInput = ['clip', 0]
  const included = includedLoraNames(model)
  for (const [index, name] of included.entries()) {
    const id = index === 0 ? 'adapter' : 'adapter' + (index + 1)
    graph[id] = node('LoraLoaderModelOnly', {
      model: modelInput,
      lora_name: filenames[name] ?? name,
      strength_model: 1,
    })
    modelInput = [id, 0]
  }
  for (const [index, { name, strength }] of loras.entries()) {
    if (installedFilename([name], included)) continue
    if (!Number.isFinite(strength) || strength < -100 || strength > 100)
      throw new Error(`Use a LoRA strength between -100 and 100 for ${name}.`)
    const id = 'lora' + (index + 1)
    graph[id] = node('LoraLoader', {
      model: modelInput,
      clip: clipInput,
      lora_name: name,
      strength_model: strength,
      strength_clip: strength,
    })
    modelInput = [id, 0]
    clipInput = [id, 1]
  }
  let positive = ['positive', 0],
    negative = ['negative', 0],
    latent = ['latent', 0]
  if (!editing && model !== 'minimax') {
    const loader =
      { moss: 'EmptyFlux2LatentImage', zimage: 'EmptySD3LatentImage' }[spec.family ?? model] ?? 'EmptyLatentImage'
    graph.latent = node(loader, { width: sampleWidth, height: sampleHeight, batch_size: 1 })
  }
  if (editing) {
    graph.source = node('LoadImage', { image: source })
    if (mask && region) graph.crop = node('ImageCrop', { image: ['source', 0], ...region })
    if (!mask && sizePreset !== 'source')
      graph.reference = resize(['source', 0], sampleWidth, sampleHeight, 'center')
  }
  if (model === 'qwen' || model === 'minimax') {
    // A painted crop can use the output's pixel budget, up to the model's recommended area.
    const editSide = Math.min(
      outputSizes(model)['1:1'][0],
      Math.max(32, Math.round(Math.sqrt(width * height) / 32) * 32),
    )
    const inputs = {
      clip: clipInput,
      vae: ['vae', 0],
      prompt,
    }
    if (editing) {
      inputs['images.image_1'] = [graph.crop ? 'crop' : graph.reference ? 'reference' : 'source', 0]
      editReferences.forEach((file, i) => {
        const id = 'editRef' + (i + 2)
        graph[id] = node('LoadImage', { image: file })
        inputs['images.image_' + (i + 2)] = [id, 0]
      })
    }
    positive = ['edit', 0]
    if (model === 'qwen') {
      graph.edit = node('TextEncodeQwenImage21', {
        ...inputs,
        resolution: editing && !graph.reference ? editSide : 0,
        negative_prompt: negativeText,
      })
      negative = ['edit', 1]
      if (editing) latent = ['edit', 2]
    } else {
      const editWidth = region?.width ?? width
      const editHeight = region?.height ?? height
      const scale = editSide / Math.sqrt(editWidth * editHeight)
      const aligned = (value) => Math.max(32, Math.round((value * scale) / 32) * 32)
      graph.edit = node('MiniMaxH3ImageConditioning', {
        ...inputs,
        width: !editing || graph.reference ? sampleWidth : Math.min(16384, aligned(editWidth)),
        height: !editing || graph.reference ? sampleHeight : Math.min(16384, aligned(editHeight)),
      })
      graph.negative = node('ConditioningZeroOut', { conditioning: positive })
      latent = ['edit', 1]
    }
  } else {
    graph.positive = node('CLIPTextEncode', { clip: clipInput, text: prompt })
    graph.negative =
      ['zimage', 'ming', 'krea2-turbo'].includes(model)
        ? node('ConditioningZeroOut', { conditioning: positive })
        : node('CLIPTextEncode', {
            clip: clipInput,
            text: negativeText,
          })
  }
  if (model === 'moss') {
    graph.sampling = node('SkipLayerGuidanceDiTSimple', {
      model: modelInput, double_layers: '', single_layers: '22', start_percent: 0, end_percent: 0.5,
    })
  }
  if (model === 'zimage') graph.sampling = node('ModelSamplingAuraFlow', { model: modelInput, shift: 3 })
  if (model === 'ming') {
    graph.sampling = node('ModelSamplingFlux', {
      model: modelInput, max_shift: 1.15, base_shift: 0.5, width: sampleWidth, height: sampleHeight,
    })
  }
  const sampling = samplingSettings({ model, negativePrompt: negativeText, steps, sampler, cfg })
  const sampleInputs = {
    model: graph.sampling ? ['sampling', 0] : modelInput,
    positive,
    negative,
    latent_image: latent,
    cfg: sampling.cfg,
  }
  if (spec.sigmas) {
    graph.sigmas = node('ManualSigmas', { sigmas: spec.sigmas.map((sigma) => sigma.toFixed(4)).join(',') })
    graph.sampler = node('KSamplerSelect', { sampler_name: sampling.sampler })
    graph.sample = node('SamplerCustom', {
      ...sampleInputs, add_noise: true, noise_seed: seed, sampler: ['sampler', 0], sigmas: ['sigmas', 0],
    })
  } else {
    graph.sample = node('KSampler', {
      ...sampleInputs, seed, steps: sampling.steps, sampler_name: sampling.sampler, scheduler: 'simple', denoise: 1,
    })
  }
  graph.decode = node('VAEDecode', { samples: ['sample', 0], vae: ['vae', 0] })
  if (mask && editing) {
    graph.mask = node('LoadImageMask', { image: mask, channel: 'red' })
    graph.original = node('JoinImageWithAlpha', { image: ['source', 0], alpha: ['source', 1] })
    if (region) {
      graph.cropMask = node('CropMask', { mask: ['mask', 0], ...region })
      graph.resize = resize(['decode', 0], region.width, region.height)
    }
    graph.composite = node('ImageCompositeMasked', {
      destination: ['original', 0],
      source: [region ? 'resize' : 'decode', 0],
      x: region?.x ?? 0,
      y: region?.y ?? 0,
      resize_source: !region,
      mask: [region ? 'cropMask' : 'mask', 0],
    })
  }
  let output = graph.composite ? 'composite' : 'decode'
  const needsResize = !editing
    ? width !== sampleWidth || height !== sampleHeight
    : !graph.composite || width !== sourceWidth || height !== sourceHeight
  if (needsResize) {
    graph.outputSize = resize([output, 0], width, height, 'center')
    output = 'outputSize'
  }
  graph.save = node('SaveImage', {
    images: [output, 0],
    filename_prefix: 'prompt-to-image/image',
  })
  return graph
}
