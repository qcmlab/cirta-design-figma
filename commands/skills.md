---
description: List available project/global skills and optionally add more by path or pasted text
---

Check which skills are available to the Figma workflow, then offer to add more.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. Run `node <cli> skills scan` and show the user the discovered skills grouped/labeled by source (`added`, `project`, `global`) with their relevance and whether they will be applied automatically by `/design`.
2. Ask the user: "Do you want to add more skills? Provide a path (folder with SKILL.md or an .md file), paste the skill text directly, or type done."
3. If the user provides a **path**:
   - Run `node <cli> skills add "<path>"`.
   - Report the confirmation and optionally re-run `skills scan`.
4. If the user pastes **skill text**:
   - Ask for a short skill name if they did not include one (or derive it from the text's name/heading).
   - Save the pasted text to a temporary file in the project (e.g. `.cirta-figma-skill.tmp.md`).
   - Run `node <cli> skills add --name "<name>" --text-file "<temp-file>"` and delete the temp file afterwards.
   - Report the saved path (stored under `<outputDir>/skills/<slug>.md`, registered in `design.config.json`).
5. If the user provides several paths/texts, repeat. Do not add anything without the user's input.
6. Never paste the entire skill text back into chat or modify existing project skills.
