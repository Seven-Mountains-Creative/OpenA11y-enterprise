# OpenA11y / Seven Mountains Media — design system notes

## License / Pro exclusion (mandatory)

**Pro components are excluded.** Nothing from Hover.dev Pro, Tailwind Plus paid blocks, or other paid/Pro-gated kits was installed or copied.

Catalog inspiration came from **user-supplied 7M Design System listings** in chat (React Bits free Bg/UI descriptions + Magic UI–style free Backgrounds listing). Items with unclear license were **not** imported; we wrote **first-party** CSS/SVG/canvas adaptations instead.

## Information architecture

| Audience | Nav section | Primary entry | Notes |
|----------|-------------|---------------|-------|
| Sales Rep / Manager | **Sales** | `Scan a website` (`/sales`) | Single journey entry — no Admin/Dev/specialist tools in this section |
| Ops / developers | **Workspace** | Hosted sites, Monitoring | Product destinations only; Findings (`/remediation`) via Monitoring / Hosted sites row links or URL |
| Admins | **Admin** | Servers, Markets & team, System health | Role-gated via `nav-access.ts` |
| Developers | **Developer tools** | Run a scan, Demo report, Compare, Manual checks, Screen reader preview | Home for specialist tools — keep them here, not beside Sales/Workspace destinations |

Global shell: `AppShell` — skip link → mobile bar → sidebar (7MM wordmark + OpenA11y product + session + ambient toggle) → `#main-content`. Active nav uses a left accent bar + stronger fill so the current page is obvious on desktop and in the mobile drawer.

### Sales 1-2-3 flow

1. Paste website URL  
2. Confirm permission checkbox  
3. Press **Scan**  

Results storytelling (real scanner data): **Snapshot → What visitors struggle with → Proof → How we can help → Reports to share**.

### Page tabs IA (`PageTabs`)

Shared primitive: `dashboard/src/components/ui/PageTabs.tsx` — `tablist` / `tab` / `tabpanel`, arrow-key + Home/End, 44px targets, purple active / green badge chrome, opaque `--surface-solid` panels over animated BGs.

| Route | Tabs | Primary above fold |
|-------|------|--------------------|
| `/sales` | **Scan** \| **Results** \| **History** | Hero + Scan form; auto-switch to Results when done |
| `/sales/opportunities/:id` | **Brief** \| **Pipeline** \| **History** | Brief (pitch + rescan/PDFs); status/notes; job history |
| `/` | **Scan** \| **Activity** \| **Report** \| **Coverage** | Run scan; logs; exports/issues; WCAG registry |
| `/inventory` | **Sites** \| **Actions** | Search + table; bulk ops (RBAC) |
| `/monitoring` | **Overview** \| **Attention** \| **Enable** | Portfolio KPIs; attention table; schedule form |
| `/remediation` | **Findings** \| **Detail** | Deep-link Findings workflow (not in side nav); list + filter; detail panel |
| `/admin/health` | **Status** \| **Queues** \| **Config** | Checks/counts; queue depth; env config |
| `/admin/plesk` | **Servers** \| **Add server** | List + test/sync; create form |
| `/admin/markets` | **Markets** \| **Assign** | Create/list; user market assignment |

Login / Manual AA / Compare / Sample site keep compact single-panel layouts (no multi-tab needed).

## Brand (Seven Mountains Media / 7MM)

| Token / asset | Value | Use |
|---------------|-------|-----|
| `--brand-green` | `#145629` | Mountain mark, PDF ice, org accents |
| `--brand-purple` | `#62408e` | CTA / accent / focus |
| `--brand-white` / `--brand-black` | `#ffffff` / `#000000` | Wordmark field / deep BG |
| Display type | **Oswald** (Google Fonts in `dashboard/index.html`) | Headings, brand, HUD |
| Body type | **DM Sans** | Readable UI copy |
| Wordmark | `dashboard/public/brand/seven-mountains-wordmark-white.webp` | Sidebar + sales hero |
| Mark | `dashboard/public/brand/seven-mountains-mark-green.webp` | Compact nav / favicon-adjacent |
| Reporting copies | `reporting/assets/brand/*` | PDF/theme reference |
| Code source | `dashboard/src/brand.ts` (`ORG`, `BRAND`) | Single naming + logo paths |

PDF templates (`reporting/src/templates.ts`) use the same green/purple + Oswald stack; override with `REPORT_ORG_NAME` / `REPORT_BRAND_NAME`.

## Design tokens (`dashboard/src/styles.css` `:root`)

| Token group | Examples | Use |
|-------------|----------|-----|
| Brand | `--brand-green/purple/white/black` | 7MM identity |
| Type | `--text-xs` … `--text-display`, `--font-display/body/mono` | Headings + body |
| Surfaces | `--bg-*`, `--surface-solid*` | Solid content panels (calm a11y default) |
| Text | `--text`, `--text-muted`, `--text-faint` | Readable on solid panels |
| Focus | `--focus-ring` (purple lift) | `:focus-visible` only |
| Intent | `--intent-*` | Status meaning |
| Legacy aliases | `--sm-ice` → green, `--accent` → purple | Sales / older classes |
| Motion | `--duration-fast/med/slow` | Micro-interactions; honor `prefers-reduced-motion` |

## Ambient + scan motion

| Mode | Behavior |
|------|----------|
| Default | Ambient canvas **on** (sidebar can opt out); static branded frame when off / reduced-motion |
| **Scan running** | **Auto-boost**: higher alpha + timeScale; `html.shell-scanning` + `dataset.scanActive=on`; sales switches to `light-rays` BG |
| HUD | `ScanPhaseHud` GSAP pulse/beam (pointer-events none) |
| Reduced motion | Always static / subtle — no auto-boost loop |

Decorative BGs must not shift content layout; forms stay on solid panels.

## Free / custom library record

| Name | Source | Version | License assumption | Purpose | Limits |
|------|--------|---------|-------------------|---------|--------|
| First-party backgrounds (16) | `dashboard/src/components/backgrounds/*` | in-repo | Project / MIT-clean original code | Unique page atmospheres | Inspired by free catalog *names/ideas* only — not vendor source |
| First-party UI primitives | `dashboard/src/components/ui/*` | in-repo | Project | Input, Textarea, Select, Checkbox, Label, Button, Field, **PageTabs** | Site-wide form + tab IA |
| PageShell / PageHeader / EmptyState / ErrorAlert / TableWrap / LoadingBlock | `dashboard/src/components/*` | in-repo | Project | Shared layout shells | — |
| Severity plain copy | `dashboard/src/lib/severity-copy.ts` | in-repo | Project | Human severity labels for sales | Do not invent legal risk |
| StaggerList / TerminalLines | `dashboard/src/components/motion/*` | in-repo | Project | Signature list / admin micro-interactions | GSAP opacity/y only |
| GSAP | npm `gsap` | ^3.15.0 | GreenSock standard license | Sales lens + list stagger + scan HUD | One motion owner per surface |
| Framer Motion | npm (pre-existing) | ^12.40.0 | MIT | Available elsewhere; **not** used on sales / backgrounds | Do not dual-animate same property |
| clsx | npm | ^2.1.1 | MIT | `cn()` helper | — |
| Oswald / DM Sans | existing Google Fonts in `index.html` | — | OFL | Type | No new remote font families |

### Explicit Pro exclusions

- Hover.dev **Pro** — not used  
- Tailwind Plus licensed blocks — not used  
- Any paid React Bits / Magic UI Pro packages — **not installed**  
- Unclear-license catalog items — replaced with custom equivalents  

## Page → background map

| Route | Background id | Notes |
|-------|---------------|-------|
| `/login` | `dark-veil` | Sign-in atmosphere |
| `/accept-invite` | `silk-waves` | Invite |
| `/` | `aurora-blur` | Overview scanner |
| `/sales` | `silk` → **`light-rays` while busy** | Scan auto-boost |
| `/sales/opportunities/:id` | `silk` | Opportunity detail |
| `/inventory` | `dotted-waves` | Hosted sites |
| `/monitoring` | `threads` | Monitoring |
| `/remediation` | `waves` | Findings (deep link) |
| `/admin/plesk` | `orbit-rings` | Plesk |
| `/admin/markets` | `grain-mass` | Markets |
| `/admin/health` | `terminal-grid` | Admin health |
| `/compare` | `dot-field` | Compare |
| `/manual-aa` | `grainient` | Manual AA |
| `/sites/:id` | `mesh-glow` | Sample site |

Route defaults: `dashboard/src/components/backgrounds/index.tsx`.

## Sales constraint

Sales portal remains **URL + acknowledgement + Scan** only (Comprehensive + WCAG 2.2 server defaults). Results stay wired to real jobs/findings/screenshots/PDFs.

## UX regression checklist (prevent)

Before merging dashboard UI changes:

1. **Sales submit** still only URL → ack → Scan (no extra required fields).  
2. **Sales results** still Snapshot → visitor struggles → Proof → How we can help → Reports; real data only (no fake screenshots).  
3. **RBAC nav**: Sales-only users must not see Admin/Dev section. Do not park specialist tools (Findings, SR preview, Compare, etc.) beside Sales/Workspace product destinations — keep them under Developer tools or deep links.  
4. **Skip link** + `#main-content` present; focus-visible rings visible on dark surfaces.  
5. **44×44px** min targets on primary controls / nav links / checkbox rows.  
6. Ambient motion **on by default** (opt-out in sidebar); **scans auto-boost** unless reduced-motion.  
7. Prefer `Button`/`Input`/`Field`/`PageTabs`/`EmptyState`/`ErrorAlert`/`LoadingBlock` — no one-off `<button>`/`<input>` styling.  
7b. Page copy/forms live on **opaque** tab panels / cards — never raw canvas.  
8. Do not claim lawsuit risk or legal conformance in copy.  
9. PDF download paths must keep monorepo report storage (do not reintroduce cwd-relative storage bugs).  
10. Build dashboard (`npm run build -w dashboard`) before handoff.  
11. 7MM logos load from `/brand/*` (wordmark in sidebar + sales hero).

## How to view

Dashboard: `http://localhost:5173/sales` (and other routes) with enterprise stack running.
