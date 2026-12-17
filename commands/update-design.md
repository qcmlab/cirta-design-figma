---
description: Apply latest saved Figma spec changes to the existing app implementation
---

Update the existing implementation to match the latest saved Figma specs.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. Load project context silently: read `AGENTS.md` / `CLAUDE.md`, `design.config.json`, and run `node <cli> skills scan --json` (apply skills with `willUse: true`).
2. Run `node <cli> status`.
3. Choose the target screen(s):
   - If `$ARGUMENTS` is provided, use it.
   - Otherwise, if there are no outdated screens, say all implemented screens are current against the saved specs (mention not-implemented screens are available for `/design`) and stop. If Figma may have changed recently, suggest running `/update-figma` first.
   - If outdated screens exist, list them and ask the user which one to update (or "all"). Wait for the answer.
4. For each chosen screen:
   - Resolve its exact spec `.md` and screenshot `.png` paths via `node <cli> list`.
   - Read ONLY that screen's `.md` + `.png` (never raw Figma JSON).
   - Compare the saved spec with the current implementation and apply only the needed changes, keeping the project rules and applied skills.
   - Verify with the configured `verify` commands and rendered comparison against the PNG. Report what changed and any deviations.
5. For each updated screen, run `node <cli> mark "<screen name or node id>"`.
