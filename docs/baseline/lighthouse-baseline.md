# Lighthouse Baseline — Epic #24

**Captured:** 2026-12-07
**Merge gate:** PR #21 (commit `ab618dfd`) + PR #23 (commit `3285c0bb`) merged into `dev`
**Measured against:** `dev` @ `4e8a9365` (PR #56–#59, #61 already merged — see note below)
**Purpose:** Before-state for Phase 5 comparison (ticket 24.5.3).
**Raw report:** [`lighthouse-baseline.report.json`](./lighthouse-baseline.report.json) (full Lighthouse JSON, reproducible from the command below)

> **Note on timing:** this ticket's original scope was a "before Phase 1" snapshot, but by the
> time a real Lighthouse run was performed, Phase 1 (#26, #58, #59, #60) had already merged into
> `dev`. Rewinding to the historical pre-Phase-1 commit to backfill that snapshot wasn't pursued —
> it isn't something the remaining Epic #24 work depends on, and current `dev` is the only state
> that matters going forward. This baseline instead anchors the comparison point for the
> **remaining** Epic #24 work (#28 onward, plus Phase 2); Phase 5 (24.5.3) should diff against this.

---

## How to reproduce this baseline

Environment: local production build (`docker-compose up`, same images CI builds), Lighthouse CLI.

```bash
# 1. Build and start the production stack
docker compose build frontend backend
docker compose up -d

# 2. Reset to a known theme state (fresh seed defaults to this already;
#    only needed if the dev DB's branding.theme.active was changed since)
#    PUT /api/admin/settings/branding.theme.active  { "value": "classic" }

# 3. Run Lighthouse CLI against it
npx lighthouse http://localhost:3000 \
  --output=json --output=html --output-path=./lighthouse-baseline \
  --only-categories=performance,accessibility,best-practices,seo \
  --chrome-flags="--headless=new --blink-settings=preferredColorScheme=1"
```

Target URL: `http://localhost:3000` (home page, Classic Indigo theme, Light mode).
Device/throttling: Lighthouse's default mobile profile (Moto G4 viewport, simulated Slow 4G —
RTT 150 ms, ~1.6 Mbps down, 4× CPU slowdown). This is Lighthouse's out-of-the-box mobile preset;
no manual override needed.

**Why `--blink-settings=preferredColorScheme=1`:** the app's color mode falls back to
`prefers-color-scheme` (`auto`) when no visitor preference is stored (see `ThemeContext.js`).
A plain headless Chrome launch inherits the *host machine's* OS dark/light setting, which is
incidental to this machine, not the project — without the flag, the audit would nondeterministically
render dark mode instead of the "Light mode" this baseline is required to capture. The flag forces
`prefers-color-scheme: light` directly at the browser level (verified empirically against this
exact build: `data-theme="light"`, `prefers-color-scheme: dark` → `false`).

---

## Scores

| Category        | Score |
|------------------|------:|
| Performance      |    77 |
| Accessibility    |    73 |
| Best Practices   |    96 |
| SEO              |    92 |

**Key metrics:**

| Metric                              | Value  |
|--------------------------------------|-------:|
| First Contentful Paint (FCP)        | 2.4 s  |
| Largest Contentful Paint (LCP)      | 4.9 s  |
| Total Blocking Time (TBT)           | 30 ms  |
| Cumulative Layout Shift (CLS)       | 0.085  |
| Speed Index                         | 3.3 s  |

---

## Notable findings (already tracked, not fixed here)

Fixing these now would invalidate the "before" snapshot this ticket exists to capture — each maps
to a ticket already in the remaining Epic #24 queue:

- **LCP 4.9 s (score 0.29, heaviest-weighted metric)** — the Hero section's background image is
  the likely culprit (eager, non-responsive). Tracked by #31 (responsive images) and #64 (Portfolio
  performance); #31 already explicitly scopes Hero/Portfolio to Phase 2.
- **Accessibility 73** — `button-name` (Portfolio slider's `.slider-btn`/`.slider-dot` controls have
  no accessible name), `label` (contact form's name/email/subject/message inputs have no associated
  `<label>`), `color-contrast` (`.logo-text-label` and `.lang-toggle` render white text on a
  near-white background — looks like a leftover dark-mode color bleeding into light mode),
  `target-size`, `landmark-one-main`. All within #30's existing scope (component consistency pass).
- **`robots.txt` invalid** — no dedicated route; falls through to the SPA's `index.html`. Already
  tracked by #44 ([24.3.4] Sitemap + robots.txt); added this finding as corroborating evidence there.
- **Missing `favicon.ico` (404 on every load)** — not previously tracked; filed as #67.

---

## Contrast report (from PR #23)

PR #23 (issue #22) established 5 theme presets × Light/Dark = 20 combinations.
The `themePalette.test.js` suite (added in PR #23) validates all 20 combinations against WCAG 2.2 AA contrast ratios automatically on every CI run. No manual contrast report needed — CI is the living report.

E2E screenshots committed in PR #23: `frontend/playwright-report/` (CI artifact, retained 7 days per workflow).

Note: the Lighthouse `color-contrast` finding above is a component-level issue (hardcoded colors
outside the token system), not a gap in that theme-palette contrast suite — the two don't overlap.

---

## Phase 5 comparison target

After ticket 24.5.3 (Performance verification), re-run the same Lighthouse audit and diff each score.
Target: Performance ≥ current baseline (77), Accessibility = 100, Best Practices = 100, SEO = 100.
