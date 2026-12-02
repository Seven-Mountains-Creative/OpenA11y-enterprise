# Sales experience — Summit Lens

Design decision record for the `/sales` portal (OpenA11y Enterprise / Seven Mountains Creative).

## Creative idea

Paste a prospect URL into a mountain-ridge **lens** — the scan focuses the site into a clear accessibility brief that lands in the rep’s inbox.

## Audience & action

| | |
|---|---|
| **Audience** | Sales reps (non-technical) |
| **Primary action** | Submit a website URL for a full accessibility scan |
| **Success** | Progress visibility → score summary → executive/technical PDF + opportunity |

## Facts vs assumptions

**Facts (inspected in-repo)**

- Sales form is URL + acknowledgement + Scan; API defaults Quick (5-page demo) + WCAG 2.2 AAA when omitted. Deep audits use `COMPREHENSIVE` or internal `INTERNAL_DEEP` explicitly — never as the sales default.
- RBAC via `sales:prospect` / `sales:opportunity` / `scan:create`; no public registration.
- Dashboard already uses GSAP + Framer Motion; fonts Oswald + DM Sans (Google Fonts in `index.html`).
- Product naming in UI is OpenA11y Crawler (`dashboard/src/brand.ts`).
- Docs reference Seven Mountains Creative / Media; `REPORT_BRAND_NAME` env for PDF branding.

**Assumptions (reversible)**

- **Summit Lens** visual direction (alpine ice + ridge gold on deep forest slate) until official SM brand assets arrive.
- Org label “Seven Mountains” on the sales hero is provisional naming, not a reviewed logo system.

**Could not inspect**

- No Seven Mountains logo pack, brand PDF, or official color tokens in the repo.
- No repo-local CSV catalog; later **user-supplied 7M designer library listings** in chat (React Bits + Magic UI–style) informed free/custom adaptations only — see [design-system.md](design-system.md).
- No AGENTS.md in repo root.

**Pro exclusion:** Hover Pro / Tailwind Plus / paid kits were not used.

## Three directions

1. **Summit Lens** (chosen) — Ridge silhouette, lens URL field, ice/gold accents; scan as focusing a lens. Composition-led, brand-name first.
2. **Field Brief** — Documentary stamp/status aesthetic with mono logs; stronger print metaphor (rejected: drifts toward broadsheet).
3. **Signal Desk** — Radar/HUD instrument panel (rejected: too close to generic admin/cyan dashboard).

## Library record

| Library | Source | Version | License | Purpose | Limits |
|---------|--------|---------|---------|---------|--------|
| GSAP | `dashboard/package.json` | ^3.15.0 (lock ~3.15) | Standard GreenSock license (npm) | Sales entrance, ridge stroke, lens focus/pulse, report reveal | One motion owner on `/sales`; scoped timelines + revert |
| Framer Motion | installed | ^12.40.0 | MIT | **Not used on sales surface** | Available elsewhere in dashboard |
| Native CSS + SVG | in-repo | — | — | Tokens, atmosphere, mobile drawer | No new npm UI kits |
| React Router | existing | ^6.28 | MIT | Routes / opportunity links | — |
| Oswald / DM Sans | existing `index.html` Google Fonts | — | OFL | Display/body (already loaded) | No additional remote font families added (consent policy) |

No new analytics, GTM, GA4, or Turnstile.

## Signature interaction — Scan Lens

- **Purpose:** Make the URL field feel like focusing a lens; busy state pulses while the real scan runs.
- **Keyboard:** Native focus/blur; Enter submits the form; Escape closes mobile nav.
- **Touch:** Tap focuses the field (same ritual).
- **Reduced motion:** Static ring opacity; no pulse/sweep/ridge dash animation; content remains available.

## Privacy / production

- No new tracking.
- reCAPTCHA policy unchanged (do not add Turnstile).
- Permissions and sales API defaults preserved.

## How to view

With the enterprise dashboard running: [http://localhost:5173/sales](http://localhost:5173/sales) (sign in required).
