# Lighthouse Baseline — Epic #24

**Captured:** 2026-12-04  
**Merge gate:** PR #21 (commit `ab618dfd`) + PR #23 (commit `3285c0bb`) merged into `dev`  
**Purpose:** Before-state for Phase 5 comparison (ticket 24.5.3).

---

## How to reproduce this baseline

Environment: local production build, Chrome DevTools Lighthouse panel.

```bash
# 1. Build the production frontend
cd frontend && yarn build

# 2. Serve the build (or use docker-compose)
npx serve -s build -l 3000

# 3. In Chrome DevTools → Lighthouse
#    Mode: Navigation  Categories: Performance, Accessibility, Best Practices, SEO
#    Device: Mobile (Moto G4)  Throttling: Slow 4G (simulated)
#    Clear storage: enabled
```

Target URL: `http://localhost:3000` (home page, Classic Indigo theme, Light mode).

---

## Scores (to fill in before Phase 1 work begins)

> Run the Lighthouse audit as described above and record the scores here.

| Category        | Score |
|-----------------|-------|
| Performance     | _     |
| Accessibility   | _     |
| Best Practices  | _     |
| SEO             | _     |

**Key metrics:**

| Metric                              | Value |
|-------------------------------------|-------|
| First Contentful Paint (FCP)        | _     |
| Largest Contentful Paint (LCP)      | _     |
| Total Blocking Time (TBT)           | _     |
| Cumulative Layout Shift (CLS)       | _     |
| Speed Index                         | _     |

---

## Contrast report (from PR #23)

PR #23 (issue #22) established 5 theme presets × Light/Dark = 20 combinations.  
The `themePalette.test.js` suite (added in PR #23) validates all 20 combinations against WCAG 2.2 AA contrast ratios automatically on every CI run. No manual contrast report needed — CI is the living report.

E2E screenshots committed in PR #23: `frontend/playwright-report/` (CI artifact, retained 7 days per workflow).

---

## Phase 5 comparison target

After ticket 24.5.3 (Performance verification), re-run the same Lighthouse audit and diff each score.  
Target: Performance ≥ current baseline, Accessibility = 100, Best Practices = 100, SEO = 100.
