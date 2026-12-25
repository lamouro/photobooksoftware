# Design consistency

On a large project, pages drift apart unless the choices are written down where every session reads them. Write
`.loop/DESIGN.md` from the approved pages, components or mockups. Extract what is there; do not invent.

- **Tokens:** every colour, type size, spacing step, radius, shadow and breakpoint, with the token or class name code must
  use. Raw values live in one file (Tailwind `@theme` or `tokens.json`).
- **Components:** each reusable component, its path, and when to use it instead of its neighbours.
- **Page types** (list, detail, settings, form, empty state), each with one approved reference page and its screenshot in
  `.loop/refs/`.
- **Do and don't rules** ("brand colour for buttons and links only"). Tokens alone do not stop drift; these do.

Then:
- Add `@.loop/DESIGN.md` to `CLAUDE.md` under "Visual rules: read before any UI work", so every session loads it.
- Name the page type and reference page in every UI item's task.
- Add a design lint to `checks`, so a raw hex colour, an off-scale size, an inline style or an unlisted font fails in code
  (for Tailwind, `eslint-plugin-better-tailwindcss`; otherwise a short grep script).
- `browser_check.mjs` needs Playwright in the project: `npm i -D playwright && npx playwright install chromium`.
- For speed and accessibility scores, `npx lighthouse <url>` on a production build.

For web work, Google's Modern Web Guidance skills keep the code current
(`claude plugin install modern-web-guidance@claude-plugins-official`). Set a Baseline target in DESIGN.md ("Widely
available" unless the plan says otherwise), and set `DISABLE_TELEMETRY=1`. In our test, modern features went from about 1
in 3 pages to 3 in 3. It covers browser features only, so check library versions separately (`npm view <package> version`).
