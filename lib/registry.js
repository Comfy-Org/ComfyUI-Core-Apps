import { t } from './copy.js'

const WIDGETS = {
  camera: '/apps/widgets/camera.js',
  'camera-keys': '/apps/widgets/camera-keys.js',
  scene: '/apps/widgets/scene.js',
  boxes: '/apps/widgets/boxes.js',
  json: '/apps/widgets/json.js',
  script: '/apps/widgets/script.js',
  scenes: '/apps/widgets/scenes.js',
  clip: '/apps/widgets/clip.js',
  compare: '/apps/widgets/compare.js'
}
const loaded = {}

export const knowsWidget = (id) => Object.hasOwn(WIDGETS, id)
export async function widget(id) {
  if (!knowsWidget(id)) throw new NeedsNewerPage(id)
  loaded[id] ??= (await import(WIDGETS[id])).default
  return loaded[id]
}
export class NeedsNewerPage extends Error {
  constructor(id) {
    super(t('needsNewerPage'))
    this.widget = id
  }
}

const VIEWERS = {
  image: (el, url, o) => el('img', { src: url, alt: o.label ?? '' }),
  video: (el, url) =>
    Object.assign(
      el('video', {
        src: url,
        controls: true,
        loop: true,
        autoplay: true,
        playsinline: true
      }),
      { muted: true, defaultMuted: true }
    ),
  audio: (el, url) => el('audio', { src: url, controls: true }),
  text: (el, _url, o) => el('pre', { class: 'text-out' }, o.text ?? '')
}
export const viewerFor = (kind) => VIEWERS[kind] ?? null
