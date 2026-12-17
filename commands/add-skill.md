---
description: Register an extra skill for the Figma workflow by path or pasted text
---

Add a skill to the Figma workflow so `/design` and `/update-design` apply it automatically.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. If `$ARGUMENTS` is provided:
   - If it looks like a filesystem path (not free-form text), run `node <cli> skills add "<path>"` and report the result.
   - Otherwise treat it as pasted skill text (continue with step 3).
2. If nothing is provided, ask the user: "Provide the skill path (folder with SKILL.md or an .md file) or paste the skill text directly."
3. For a **path**:
   - Run `node <cli> skills add "<path>"`.
   - Report the confirmation and mention it is registered in `design.config.json` → `skills.additional`, so `/design` will apply it automatically.
4. For **pasted text**:
   - Ask for a short name if none is obvious.
   - Write the text to a temporary file (e.g. `.cirta-figma-skill.tmp.md`) in the project.
   - Run `node <cli> skills add --name "<name>" --text-file "<temp-file>"`, then delete the temporary file.
   - Report the saved path under `<outputDir>/skills/<slug>.md`.
5. Do not modify the skill content the user supplied (only wrap it with frontmatter if it has none).
