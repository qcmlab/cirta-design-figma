---
name: cirta-design-figma
description: Connect to Figma, extract compact design specs and screenshots per screen, and implement UIs pixel-for-pixel from saved Figma specs. Use when the user asks to connect to Figma, fetch a Figma file or screen, design/implement a Figma screen, update Figma specs or design implementation, inspect/add project skills, set up a project, or sign out of Figma.
---

# Cirta Design — Figma

A reusable Figma workflow for any project and any coding agent. The bundled CLI
(`scripts/figma.mjs`, zero dependencies, Node >= 18) converts Figma REST API
responses into compact Markdown specs + PNG screenshots, so agents never read
raw Figma JSON (10–50× fewer tokens). The saved specs and screenshots are then
used to implement UIs pixel-for-pixel.

## Locating the CLI

This skill directory contains the CLI at `scripts/figma.mjs` (relative to this
`SKILL.md`). Run it with:

```sh
node <skill_dir>/scripts/figma.mjs <command> [args]
```

If you cannot resolve `<skill_dir>`:
1. Use `tools/figma/figma.mjs` in the current project if it exists.
2. Otherwise check `.opencode/skills/cirta-design-figma/scripts/figma.mjs`,
   `.claude/skills/cirta-design-figma/scripts/figma.mjs`,
   `~/.config/opencode/skills/cirta-design-figma/scripts/figma.mjs`,
   `~/.claude/skills/cirta-design-figma/scripts/figma.mjs`.
3. Or read `~/.cirta-figma/config.json` → `installs[].skillDir` and use
   `<skillDir>/scripts/figma.mjs`.

Always run from the project root (the CLI writes `design/figma/` and
`design.config.json` relative to the current working directory).

## Commands / intents

Use these flows when the user triggers the matching slash command or intent
(e.g. "connect to Figma", "design the settings screen", "add this skill").

### Connect (login only)
- Ask for the Figma personal access token if none is stored (run
  `verify` first; if already connected show the user and stop).
- `node <cli> login <token>` — verifies via `/v1/me`, stores the token
  (`~/.cirta-figma/token`, project override `.env.figma`).
- Downloads nothing. Next: `/fetch-figma <link>`. Token is read-only.
- Never print the full token or commit token files.

### Fetch (by link)
- If no link is provided, ask the user to paste the Figma link.
- `node <cli> fetch "<link>"` — auto-detects scope:
  - File link (`figma.com/design/<key>/...` without `node-id`) → whole file
    (INDEX + every screen spec/screenshot).
  - Screen link with `?node-id=...` → only that screen (one `.md` + one `.png`).
- Report the script summary (file, screens added/updated, saved paths).
- Never read raw cached JSON in `.cache/` and never dump full specs in chat.

### Setup (project config)
- `node <cli> init` — detects the stack (Flutter, React/Next/Vue/Angular, web,
  generic), writes `design.config.json`, updates `.gitignore`
  (`.env.figma`, `.figma-token`, `<outputDir>/**/.cache/`).
- Review/adjust stack, designSize, unitStrategy, verify commands if needed.

### Design (implement a screen)
1. Load project context silently (do not ask the user):
   - Read `AGENTS.md` / `CLAUDE.md` rules.
   - Read `design.config.json` (stack, designSize, unitStrategy, verify).
   - Run `node <cli> skills scan --json` and read the `SKILL.md` of every skill
     with `willUse: true` (added skills + relevant auto-discovered project
     skills). Apply them together with the rules. Mention the applied skills in
     the final summary.
2. If no screen argument was given: run `node <cli> list`, show the screens and
   ask which screen to implement. Wait for the answer.
3. Resolve the exact `spec` and `png` paths with `node <cli> list`.
4. Read ONLY that screen's `.md` spec and view its `.png` screenshot.
5. Implement pixel-for-pixel: exact sizes, positions, paddings, margins, gaps,
   radii, colors, borders, gradients, typography (family, weight, size, line
   height, letter spacing, per-character overrides) and layout. Convert units
   using `design.config.json` → `unitStrategy` (`screenutil` for Flutter,
   `rem`/CSS for web, `px` otherwise) and follow the project rules. If a Figma
   property conflicts with a repo rule, follow the repo rule and report the
   deviation.
6. Verify before claiming success: run the configured `verify` commands
   (`design.config.json` → `verify.analyze`, `verify.test`, `verify.build`) and
   compare a rendered screenshot/golden against the screen PNG. Report any
   remaining deviations honestly.
7. After verification passes: `node <cli> mark "<screen name or node id>"`.

### Update Figma specs
- `node <cli> update [link|screen]` — checks remote metadata first; prints
  "Up to date" when nothing changed (no downloads), otherwise refreshes only
  what changed (whole file or one screen/node). Report the summary. If screens
  changed, tell the user `/update-design` can apply the changes to code.

### Update design implementation
- `node <cli> status` — lists outdated (spec changed since implementation) and
  not-implemented screens.
- Choose the screen (arg, or ask which outdated screen / all). If nothing is
  outdated, say all implemented screens are current.
- Read only the chosen screen's `.md` + `.png`; apply the spec delta to the
  current code (respecting AGENTS.md + applied project skills), verify, and
  `node <cli> mark "<screen>"`.

### Skills (check + add more)
- `node <cli> skills scan` — lists discovered project/global skills and
  registered added skills, with relevance/will-be-used flags.
- Show the list to the user, then ask if they want to add more skills by path
  or by pasting the skill text directly.
  - Path: `node <cli> skills add "<path>"` (folder with `SKILL.md` or `.md` file).
  - Pasted text: write the text to a temporary file, run
    `node <cli> skills add --name "<name>" --text-file "<tmp>"`, then delete the
    temp file (stored under `<outputDir>/skills/<slug>.md`).
- `node <cli> skills remove "<name>"` removes a registered skill.
- Registered skills live in `design.config.json` → `skills.additional`.

### Sign out
- `node <cli> logout` — removes stored token(s); keeps design specs/docs.

## Rules
- Never read raw Figma API JSON from `.cache/`; use the generated `.md` spec.
- Never print full tokens or commit `.env.figma` / `.figma-token` files.
- Read only the selected screen's spec + screenshot during `/design`.
- Figma API rate limits (HTTP 429) are reported with plan tier and Retry-After;
  do not retry in a loop — inform the user and wait or use a token with quota.
- Offline/testing: `fetch <link> --raw <fixture.json> [--image <file.png>]`.
- Full command/config/skills docs: `docs/COMMANDS.md`, `docs/CONFIG.md`,
  `docs/SKILLS.md`, `docs/DISTRIBUTION.md`, `docs/TROUBLESHOOTING.md`.
