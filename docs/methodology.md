# Compliance methodology (WCAG 2.2)

This platform is designed for **serious** accessibility governance: evidence, reviewer workflows, and conservative automation. Normative requirements are defined by W3C **[Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/2024/REC-WCAG22-20241212/)** (Recommendation, 12 December 2024). Latest stable URI: [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Workflow per success criterion

Every criterion in `shared/src/wcag22-raw.json` / `wcag-registry.ts` is expanded with:

1. **Automated test** — where machine checks are technically reliable (subset; often partial).
2. **Assisted review** — rendered DOM, heuristics, keyboard spot checks, screenshots, accessibility tree excerpts.
3. **Manual verification** — required wherever judgment, equivalence, or real user outcomes matter.
4. **UX / outcomes lens** — registry rows include **UX evaluation focus** prompts: what to observe in task-based testing (keyboard-only flows, screen reader announcements, reflow, pointer targets, cognitive load in forms and media). These prompts are **informative**; the Understanding documents remain authoritative for interpreting the success criteria.
5. **Evidence capture** — URL, viewport, selector, HTML snippet, screenshot, steps, expected vs actual.
6. **Disposition** — `pass`, `fail`, `warning`, `not_applicable`, or `needs_review`.

## Whole-site and whole-page scope

WCAG conformance applies to **full web pages**, not isolated components. In practice:

- Include **each responsive variation** the page exposes (breakpoints that rearrange content without a new URI).
- Cover **complete processes** (checkout, enrollment, authentication, booking, account management): every step must meet the claimed level.
- Apply **non-interference** requirements to all content on the page (for example auto-playing audio, moving content, keyboard traps, flashing)—even content you do not rely on for other criteria.
- Treat **third-party** embeds explicitly: segregate scope, monitor remediation timelines, or document partial conformance where allowed.

This stack’s crawl and multi-URL scans support breadth; depth still requires intentional template and journey coverage.

## When a conformance claim is *not* implied

Do **not** mark a site compliant unless:

- Automated checks relevant to the claimed level pass or are triaged with documented rationale.
- Assisted checks have been **reviewed** by a qualified auditor (not merely present in a report).
- Manual checks have **evidence** (notes, recordings, assistive technology outcomes).
- **Complete processes** (e.g. checkout, enrollment, authentication) were exercised, not only marketing URLs.
- Third-party content is **segregated** (partial conformance statements where appropriate).
- Exceptions and `not_applicable` decisions are **documented** with scope and date.

## Auto-fix policy

The registry encodes **auto-fix eligibility** and **risk**. The scanner and dashboard must treat auto-fix as **opt-in** and **reversible**. Never auto-generate meaningful alternative text, legal or financial safeguards, or authentication logic without explicit human approval.

## VPAT-style exports

`docs/examples/` contains JSON artifacts you can map into **Accessibility Conformance Report (ACR)** / VPAT-style tables. This repository provides a **foundation** (structured issues + criteria rows), not a finished legal document.

## Supporting W3C materials

For professional evaluation workflows, teams should use:

- **[How to Meet WCAG 2.2](https://www.w3.org/WAI/WCAG22/quickref/)** — filterable checklist and techniques.
- **[Understanding WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/)** — intent and advisory guidance per success criterion.
- **[Techniques for WCAG 2.2](https://www.w3.org/WAI/WCAG22/Techniques/)** — sufficient techniques and common failures.

## Normative reference

Authoritative requirements: [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/).
