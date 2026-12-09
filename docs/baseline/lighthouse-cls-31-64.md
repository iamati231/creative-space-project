# Lighthouse CLS check for #31 / #64

**Measured:** 2026-12-09
**Compared:** `dev` @ `095925af` (after #73) against the same commit plus the image changes of #31 / #64
**Acceptance criterion (#31):** CLS <= 0.1 on the Home page, Lighthouse lab run, documented.
**Result:** met. CLS is 0.086 with the change (the Epic #24 baseline was 0.085), all of it caused by the Hero, which #31 leaves for Phase 2.

## Method

Same procedure as [`lighthouse-baseline.md`](./lighthouse-baseline.md): Lighthouse 13.7.0 (the version of the baseline report), default mobile preset (moto g power 2022 emulation, simulated Slow 4G, 4x CPU), `--blink-settings=preferredColorScheme=1`, Home page of the production build behind nginx (the docker-compose stack CI builds), Classic theme, light mode. Three runs per build, alternating between the two builds on one machine.

```bash
node <lighthouse>/cli/index.js http://localhost:<port> --output=json --output-path=<report>.json \
  --only-categories=performance,accessibility,best-practices,seo \
  --chrome-flags="--headless=new --blink-settings=preferredColorScheme=1" --quiet
```

## Results

| Build | CLS (3 runs) | Performance | Accessibility | LCP | TBT |
|-------|--------------|------------:|--------------:|-----|-----|
| `dev` | 0.0855, 0.0862, 0.0000 | 74, 72, 71 | 82 | 5.8, 7.0, 7.5 s | 30, 30, 60 ms |
| with #31 / #64 | 0.0862, 0.0862, 0.0862 | 72, 74, 71 | 82 | 6.5, 5.6, 7.1 s | 30, 30, 30 ms |

Best Practices (96) and SEO (92) are identical in all six runs; Accessibility is 82 in all six (the baseline's 73 was measured before #73 landed).

**Where the 0.086 comes from** (Lighthouse's own layout-shift audit, same culprits in every run that shifted): 0.0855 from `section#hero > div.container`, 0.0007 from the hero title when its web font loads. No image is among the culprits, and Lighthouse's `unsized-images` audit passes. The hero shift and the LCP (the hero background image) are the next CLS / LCP work and are deliberately out of scope here (#31: "Hero/Portfolio folgen in Phase 2").

One `dev` run reports 0.0000: the hero shift did not happen in that run. The two builds are therefore indistinguishable in Lighthouse's lab metrics, which is expected: the images this change touches (blog cards, About, blog detail) are below the fold on the Home page or on another route. The per-image layout stability is asserted by `e2e/image-performance.spec.ts` (a box and the layout-shift score must stay unchanged when a deliberately different-ratio image arrives).

## Network requests (Chromium, Pixel 7 emulation, real Unsplash images)

Image requests the Home page issues before the visitor scrolls:

| | `dev` | with #31 / #64 |
|---|---:|---:|
| Total at load | 8 | 4 |
| Blog card images (below the fold) | 4 | 0 |
| Portfolio slide images | 1 | 1 |
| Hero / About images | 2 | 2 |
| Flag icon | 1 | 1 |
| After scrolling through the whole page | 11 | 11 |
| Portfolio slides that carry an inline background image | 4 of 4 | 1 of 4 |

The blog card images are fetched when they approach the viewport instead of at load. The Portfolio slider already requested only the visible slide's image in Chromium before this change (inactive slides are `display: none`); the gating means the other slides no longer carry a background image at all, so a browser that does fetch hidden backgrounds cannot do it either.
