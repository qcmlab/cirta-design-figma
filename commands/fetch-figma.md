---
description: Download Figma design spec + screenshot from a link (whole file or a single screen)
---

Download Figma design data into `design/figma/` using the `cirta-design-figma` skill's CLI.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. Determine the Figma link:
   - If `$ARGUMENTS` is provided, use it.
   - Otherwise ask the user to paste the Figma link (file link = whole file, screen/node link with `?node-id=...` = only that screen) and wait.
2. Run `node <cli> fetch "<LINK>"`.
   The script auto-detects scope: file link -> whole file (INDEX + all screens); node link -> only that screen (one `.md` spec + one `.png` screenshot).
3. If the script reports that no token is stored, tell the user to run `/connect-figma` first and stop.
4. Report the summary printed by the script (file name, screens added/updated/unchanged, and saved `.md` / `.png` paths).
5. Do not read the raw cached JSON under `.cache/` or dump entire spec files in chat. Stop after reporting.
