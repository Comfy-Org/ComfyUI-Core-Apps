# Unit tests for the app pages

The pages in this repository need no build and have no tooling. This folder is self-contained: its own
`package.json` and lockfile, nothing installed at the repository root, and nothing it does changes the
pages. `.github/workflows/apps-unit.yml` runs it on pull requests that touch the pages or this folder.

```sh
cd tests
npm ci
npm test            # vitest
npm run typecheck   # tsc
```

## How the tests reach the page code

- Shared modules under `lib/` are imported as they are. A small Vite plugin in `vitest.config.ts` maps
  the site paths `/apps/...` to the files of this repository (and drops a `?v=<version>` query if one
  appears), so `vi.mock('/apps/lib/x.js')` replaces a module for every importer.
- Most app logic lives in the inline `<script type="module">` of each `desktop.html`.
  `support/slice.ts` parses that script (acorn and eslint-scope), takes the named top-level functions
  and constants and everything they use, and writes them to a module under `.slices/` whose
  `load(given)` returns them. `given` replaces a top-level name with a test value, such as the page's
  `state`; `defaults` exposes a parameter's default expression. Nothing else of the page runs.
  Renaming a function the tests take makes them fail with "not a top-level name", never pass silently.
- `support/source.ts` reads the condition around a call, for checks that are about where a call is
  allowed to happen.
- Price badges: Comfy Cloud serves each paid node's price formula in `/object_info`.
  `fixtures/price-badges.json` holds the formulas of the nodes under test, copied from ComfyUI v0.47.2
  (`comfy_api_nodes`), evaluated with JSONata. With them the page code reproduces exactly the
  estimate the pages showed in a real run on 2026-12-04 (13 credits / $0.06 for 1.0 s of Bria video,
  176 credits / $0.83 for the Seedance extend), which is the check that the fixture is faithful.
- `fixtures/measured-charges-2026-12-04.json` holds what Comfy Cloud charged in that run.

## Known bugs and odd behaviour

- `test.fails` marks a known bug: the test states the correct behaviour and fails on today's code.
  Once the page is fixed vitest reports an unexpected pass; then make it a normal test.
- `known odd (...)` blocks pin behaviour the 2026-12-04 round flagged as odd (it may be intended). They
  pass today and fail when the behaviour changes, so a change is noticed and the test updated on purpose.

| File | Covers | Known bugs (`test.fails`) | Known odd (pinned) |
| --- | --- | --- | --- |
| `estimate.test.ts` | `lib/estimate.js`: badge to dollars, GPU time, credits, ranges | Bria 1.0 s video charged 12.66 cents against $0.06 shown; Seedance extend charged 100.28 cents against $0.83 shown | |
| `run-state.test.ts` | `lib/run-state.js`: history and job states, `reopenAs` | a completed, charged job whose history lags more than 2 s ends as `resultsGone` | |
| `cloud-client.test.ts` | `lib/cloud-client.js`: sign-in, 401/402/403/413/429/5xx, the check before a run | no retry for 429 (with `Retry-After`) or 503 | |
| `extend-picture.test.ts` | `graph()` for Pictures above 1 and see-through pictures | MiniMax H3 gets a latent batch of 2 ("MiniMax H3 supports batch size 1"); the see-through part of a PNG is pasted back without its alpha, so it comes back black | |
| `sdr-to-hdr.test.ts` | `graph()` for video | a 641 x 361 clip reaches libx264 at odd sides ("width not divisible by 2") | |
| `product-swap.test.ts` | the clip span, the Seedance graph | Seedance 2.5 Flash is sent `generate_audio: false` and the clip sound is not put back, so the result has no sound | a new clip starts at the 15 s maximum |
| `local-downloads.test.ts` | on This computer, whether the model download while ComfyUI installs waits for the person's answer (`take.agreed`) | Character Swap, Product Swap and Product Ads start it without asking (Video Generator, Extend Video and Extend Picture wait) | |
| `video-generator.test.ts` | `planNow()` seed and prompt | | a seed of 2^31 or more is sent wrapped; an empty prompt runs with the placeholder text |
| `character-swap.test.ts` | `usedPictures()` / `addPictures()` | | pictures the prompt does not name are dropped without a message |

Not covered: `explore-worlds`, `text-to-image`, `faceless` and `prompt-to-image`.
