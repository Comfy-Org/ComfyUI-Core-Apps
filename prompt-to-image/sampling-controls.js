import { models, samplingSettings } from './workflows.js'

// Core KSampler choices are available before a local build starts or a Cloud user signs in.
const samplers = [
  'euler', 'euler_cfg_pp', 'euler_ancestral', 'euler_ancestral_cfg_pp', 'heun', 'heunpp2',
  'exp_heun_2_x0', 'exp_heun_2_x0_sde', 'dpm_2', 'dpm_2_ancestral', 'lms', 'dpm_fast', 'dpm_adaptive',
  'dpmpp_2s_ancestral', 'dpmpp_2s_ancestral_cfg_pp', 'dpmpp_sde', 'dpmpp_sde_gpu', 'dpmpp_2m',
  'dpmpp_2m_cfg_pp', 'dpmpp_2m_sde', 'dpmpp_2m_sde_gpu', 'dpmpp_2m_sde_heun', 'dpmpp_2m_sde_heun_gpu',
  'dpmpp_3m_sde', 'dpmpp_3m_sde_gpu', 'ddpm', 'lcm', 'ipndm', 'ipndm_v', 'deis', 'cfgpp_ud10_ab',
  'res_multistep', 'res_multistep_cfg_pp', 'res_multistep_ancestral', 'res_multistep_ancestral_cfg_pp',
  'gradient_estimation', 'gradient_estimation_cfg_pp', 'er_sde', 'seeds_2', 'seeds_3', 'sa_solver',
  'sa_solver_pece', 'ddim', 'uni_pc', 'uni_pc_bh2',
]

export function mountSamplingControls($) {
  const drafts = new Map()
  const model = () => $('model').value
  const defaults = () => samplingSettings({ model: model(), negativePrompt: $('negative-prompt').value })
  const steps = $('steps')
  const sampler = $('sampler')
  const cfg = $('cfg')

  function showGuidance() {
    const recommended = defaults().cfg
    cfg.disabled = recommended <= 1
    $('cfg-field').hidden = cfg.disabled
    cfg.value = drafts.get(model())?.cfg ?? recommended
  }
  function show() {
    const recommended = defaults()
    const draft = drafts.get(model()) ?? {}
    steps.readOnly = Boolean(models[model()].sigmas)
    $('steps-label').textContent = steps.readOnly ? 'Steps (fixed)' : 'Steps'
    steps.value = steps.readOnly ? recommended.steps : draft.steps ?? recommended.steps
    const selected = draft.sampler ?? recommended.sampler
    const choices = new Set([recommended.sampler, ...samplers, selected])
    const options = Array.from(choices, (name) =>
      new Option(name === recommended.sampler ? name + ' (default)' : name, name))
    sampler.replaceChildren(...options)
    sampler.value = selected
    showGuidance()
  }
  for (const field of [steps, sampler, cfg]) {
    field.addEventListener(field === sampler ? 'change' : 'input', () => {
      drafts.set(model(), { ...drafts.get(model()), [field.id]: field.value })
    })
  }
  $('reset-sampling').onclick = () => {
    drafts.delete(model())
    show()
    $('advanced-settings').dispatchEvent(new Event('change', { bubbles: true }))
  }
  return {
    show,
    showGuidance,
    values: () => ({
      steps: steps.valueAsNumber,
      sampler: sampler.value,
      cfg: cfg.disabled ? undefined : cfg.valueAsNumber,
    }),
    snapshot: () => Object.fromEntries(drafts),
    restore(saved) {
      for (const [id, values] of Object.entries(saved)) drafts.set(id, values)
    },
    loadRecipe({ settings, graph }) {
      const sample = graph?.sample?.inputs
      const guided = samplingSettings({ model: settings.model, negativePrompt: settings.negativePrompt }).cfg > 1
      drafts.set(settings.model, {
        steps: sample?.steps ?? settings.steps,
        sampler: graph?.sampler?.inputs?.sampler_name ?? sample?.sampler_name ?? settings.sampler,
        cfg: guided ? sample?.cfg ?? settings.cfg : undefined,
      })
    },
  }
}
