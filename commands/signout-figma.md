---
description: Sign out of Figma (removes the stored access token, keeps downloaded design specs)
---

Sign out of Figma using the `cirta-design-figma` skill's CLI.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or `~/.cirta-figma/config.json`.

Steps:
1. Run `node <cli> logout`.
2. Reply with the confirmation printed by the script.
3. Do not delete any design specs, screenshots, or code in `design/figma/` — only the stored token is removed.
