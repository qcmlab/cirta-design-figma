---
description: Connect to Figma (login only - verifies and stores the access token, downloads nothing)
---

Connect the user to Figma using the `cirta-design-figma` skill's CLI.

CLI: load the `cirta-design-figma` skill to locate its bundled `scripts/figma.mjs`, then run `node <skill_dir>/scripts/figma.mjs ...` from the project root. If the skill is not loaded, check `tools/figma/figma.mjs`, `.opencode/skills/cirta-design-figma/scripts/figma.mjs`, `.claude/skills/cirta-design-figma/scripts/figma.mjs`, or the path recorded in `~/.cirta-figma/config.json`.

Steps:
1. If `$ARGUMENTS` contains a token (usually starts with `figd_`), use it. Otherwise:
   - Run `node <cli> verify` first.
   - If it reports a connected user, show that to the user and stop (already connected).
   - If not connected, ask the user for their Figma personal access token and wait for their reply.
2. Run `node <cli> login "<TOKEN>"`.
3. Report the confirmation printed by the script ("Connected to Figma as ...").
4. Tell the user they can now run `/fetch-figma <link>`:
   - file link (`figma.com/design/<key>/...` without `?node-id=`) = whole file
   - screen link with `?node-id=...` = only that screen.
5. Never print the full token, never commit it, and do not fetch or read any design JSON/specs in this command.
