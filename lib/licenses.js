import { t } from './copy.js'

/** The open models that apps run on This computer under a license with terms beyond MIT or Apache 2.0. */
export const MODEL_LICENSES = {
  'minimax-h3': {
    name: 'MiniMax H3',
    license: 'MiniMax H3 Community License',
    url: 'https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/LICENSE'
  },
  'qwen-image-2.1': {
    name: 'Qwen Image 2.1',
    license: 'Qwen Research License',
    url: 'https://huggingface.co/Qwen/Qwen-Image-2.1/blob/main/LICENSE'
  },
  'sam-3.1': {
    name: 'SAM 3.1',
    license: 'SAM License',
    url: 'https://github.com/facebookresearch/sam3/blob/main/LICENSE'
  },
  'ltx-2.5': {
    name: 'LTX 2.5',
    license: 'LTX-2.x Community License',
    url: 'https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2_x'
  }
}

function licenseLink({ license, url }) {
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener'
  link.textContent = license
  return link
}

/** The help sheet's list of the models in `ids` (a comma list of MODEL_LICENSES keys), each with a link to its license; null when none is known. */
export function licenseList(ids = '') {
  const models = ids
    .split(',')
    .map((id) => MODEL_LICENSES[id.trim()])
    .filter(Boolean)
  if (!models.length) return null
  const box = document.createElement('div')
  box.className = 'how-good how-licenses'
  const title = document.createElement('b')
  title.textContent = t('howModelsLicenses', {}, 'Models and licenses')
  const list = document.createElement('ul')
  for (const model of models) {
    const item = document.createElement('li')
    item.append(`${model.name}: `, licenseLink(model))
    list.append(item)
  }
  box.append(title, list)
  return box
}
