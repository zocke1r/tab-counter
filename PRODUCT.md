# Product

## Register

product

## Users

One user: the author. A power user with chronic tab sprawl who wants ambient awareness of how many tabs are open and, occasionally, a breakdown of where they all went. Context of use: a Chromium-based browser, many windows, the popup opened in passing from the toolbar — not a destination, an interruption.

The job-to-be-done is *glance at the count*. The badge in the toolbar does most of the work; the popup is the occasional follow-up question ("where did all these come from?") rather than a sustained tool.

## Product Purpose

Tab Counter shows a live count of open tabs in the toolbar badge and, on click, a per-domain breakdown grouped by registered domain (Public Suffix List aware) with subdomain expansion.

Success looks like: the badge is accurate and unobtrusive enough that the author forgets the extension exists until the count itself prompts a behavior change. The popup, when opened, answers the "what's in here" question in under two seconds without inviting further interaction.

It is not a tab manager. It does not close, group, search, or organize tabs. It counts and breaks down, nothing more.

## Brand Personality

Quiet, exact, self-effacing. Three words: **calm, precise, restrained.**

The aesthetic reference is the 1Password / Things 3 family of popovers — warm tinted neutrals, tabular data treated with care, hierarchy through typographic weight and number alignment rather than color or decoration. Adjacent influence from Raycast: respect for monospace numerals, a confidence that data is enough.

The popup should feel like a well-made small object that doesn't ask for attention. If a screenshot of the popup looks "interesting" in isolation, it's wrong.

## Anti-references

- **Generic SaaS dashboard.** No big hero number with a gradient accent, no card grid, no pastel donut chart, no "Tabs by Category" pill row.
- **Chrome extension cliché.** No default-styled `<a>` blue links, no 90s grey buttons, no unstyled-list look that says "I gave up at the JS layer."
- **Overdesigned consumer app.** No glassmorphism, no animated gradients, no illustrated empty state, no onboarding tooltips, no celebratory micro-interactions.
- **Dark-blue tech aesthetic.** No neon-on-navy, no monospace-everywhere, no terminal cosplay, no "developer tool" signaling for its own sake.

## Design Principles

1. **The badge is the product; the popup is supporting cast.** Optimize the toolbar number first — legibility, accuracy, freshness. The popup is a secondary surface for occasional curiosity, designed for two-second glances, not sustained engagement.
2. **Restraint is the personality.** Every element justifies its presence against a stricter-than-usual bar. When in doubt, remove it. Quiet utility means saying less, not adding "polish."
3. **Tabular data, done with care.** The rows and counts are the substance of the popup. Honor them — tabular-nums, consistent baselines, generous but not loose row rhythm, hierarchy through weight and alignment rather than color.
4. **Native-adjacent, not native-mimicking.** System font stack and `color-scheme: light dark` to feel at home in any browser theme, but commit to a tinted-neutral palette and typographic discipline that is the extension's own. Do not try to pass as browser chrome.
5. **One user, no compromises.** This is a personal tool. Resist features added "because someone might want." If the author doesn't use it, it doesn't ship.

## Accessibility & Inclusion

Target WCAG AA across both light and dark schemes. Body text and counts must clear 4.5:1 against the popup surface; secondary metadata (subdomain rows, opacity-reduced text) must clear 3:1 or be raised to AA. Keyboard focus must be visible on every interactive row. The popup should remain usable at the browser's default zoom and at 150%. No motion that ignores `prefers-reduced-motion`.
