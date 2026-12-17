---
description: Implement a screen pixel-for-pixel from the saved Figma spec and screenshot
---

Implement the requested screen using the saved Figma spec (pixel-for-pixel).

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. Load project context silently (do not ask the user):
   - Read `AGENTS.md` / `CLAUDE.md` rules (if present).
   - Read `design.config.json` (run `node <cli> init` first only if it is missing and the user wants setup; otherwise use defaults).
   - Run `node <cli> skills scan --json` and read the `SKILL.md` of every skill with `willUse: true` (registered added skills + relevant auto-discovered project skills). Apply them together with the rules and mention the applied skills in your final summary.
2. If `$ARGUMENTS` is empty:
   - Run `node <cli> list`.
   - Show the available screens and ask the user which screen to implement. Wait for the answer.
   If `$ARGUMENTS` is provided, use it as the screen name, node ID, or slug.
3. Run `node <cli> list` to resolve the exact spec `.md` and screenshot `.png` paths for that screen.
4. Read ONLY that screen's `.md` spec and view its `.png` screenshot. Do NOT read raw Figma JSON from `.cache/` and do not load other screens' specs.
5. Implement the UI to match the spec exactly: sizes, positions, paddings, margins, gaps, radii, colors, borders, gradients, typography (font family, weight, size, line height, letter spacing, per-character overrides), and layout. Convert units using `design.config.json` → `unitStrategy` (e.g. `screenutil` for Flutter, `rem`/CSS for web, `px` otherwise). Follow the project rules and applied skills. If a Figma property conflicts with a repo rule, follow the repo rule and report the deviation.
6. Verify before claiming success: run the commands configured in `design.config.json` → `verify` (`analyze`, `test`, `build`, whichever exist) and compare a rendered screenshot/golden against the screen PNG (measure positions where possible). Report any remaining deviations honestly.
7. After verification passes, run `node <cli> mark "<screen name or node id>"` to record the screen as implemented against its current spec.
