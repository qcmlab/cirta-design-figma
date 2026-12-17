#!/usr/bin/env node
// cirta-design-figma installer.
//
// Installs the portable skill into the skills directory chosen by the
// developer (OpenCode, Claude Code, project-local, or any custom path),
// optionally installs slash-command wrappers into a commands directory, and
// records the install locations in ~/.cirta-figma/config.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

export const VERSION = '1.0.0';
const SKILL_NAME = 'cirta-design-figma';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const CONFIG_FILE = () => path.join(os.homedir(), '.cirta-figma', 'config.json');
const SKILL_FILES = [
  'SKILL.md',
  'README.md',
  'LICENSE',
  'commands',
  'templates',
  'docs',
  'scripts/figma.mjs',
];

function expandHome(p) {
  const s = String(p || '');
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) {
    return path.join(os.homedir(), s.slice(2));
  }
  return s;
}

function resolveUserPath(p, cwd) {
  const expanded = expandHome(p);
  return path.isAbsolute(expanded) ? expanded : path.resolve(cwd, expanded);
}

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE(), 'utf8'));
  } catch {
    return { installs: [] };
  }
}

function saveConfig(config) {
  const file = CONFIG_FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(String(answer || '').trim());
    });
  });
}

function candidates(cwd) {
  const list = [
    {
      path: path.join(os.homedir(), '.config', 'opencode', 'skills'),
      label: 'OpenCode (global)',
      agentDir: path.join(os.homedir(), '.config', 'opencode'),
    },
    {
      path: path.join(os.homedir(), '.claude', 'skills'),
      label: 'Claude Code (global)',
      agentDir: path.join(os.homedir(), '.claude'),
    },
    {
      path: path.join(cwd, '.opencode', 'skills'),
      label: 'OpenCode (this project)',
      agentDir: path.join(cwd, '.opencode'),
    },
    {
      path: path.join(cwd, '.claude', 'skills'),
      label: 'Claude Code (this project)',
      agentDir: path.join(cwd, '.claude'),
    },
  ];
  return list;
}

function pickDefaultCandidate(cwd) {
  const list = candidates(cwd);
  return list.find((c) => fs.existsSync(c.agentDir)) || list[0];
}

function parseArgs(argv) {
  const opts = {
    skillsPath: null,
    commandsPath: null,
    noCommands: false,
    yes: false,
    force: false,
    update: false,
    uninstall: false,
    all: false,
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--skills-path' && i + 1 < argv.length) opts.skillsPath = argv[++i];
    else if (a === '--commands-path' && i + 1 < argv.length) {
      opts.commandsPath = argv[++i];
    } else if (a === '--no-commands') opts.noCommands = true;
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else if (a === '--force' || a === '-f') opts.force = true;
    else if (a === '--update') opts.update = true;
    else if (a === '--uninstall') opts.uninstall = true;
    else if (a === '--all') opts.all = true;
    else if (a === '--list') opts.list = true;
    else if (a === '--help' || a === '-h') opts.help = true;
  }
  return opts;
}

function usage() {
  console.log(`cirta-design-figma installer v${VERSION}`);
  console.log('');
  console.log('Usage:');
  console.log('  node scripts/install.mjs [--skills-path <dir>] [options]');
  console.log('');
  console.log('Options:');
  console.log('  --skills-path <dir>    Skills root where the skill folder is installed');
  console.log('                         (e.g. ~/.config/opencode/skills, ~/.claude/skills, .opencode/skills)');
  console.log('  --commands-path <dir>  Where slash-command wrappers are installed');
  console.log('                         (default: sibling "commands" folder of --skills-path)');
  console.log('  --no-commands          Install only the skill, no slash commands');
  console.log('  --yes, -y              Non-interactive: auto-pick the default path when omitted');
  console.log('  --force, -f            Overwrite conflicting command files');
  console.log('  --update               Re-copy the latest skill files into recorded installs');
  console.log('  --uninstall [--all]    Remove recorded install(s)');
  console.log('  --list                 Show recorded installs');
  console.log('  --help, -h             Show this help');
  console.log('');
  console.log('The installer records chosen paths in ~/.cirta-figma/config.json.');
}

function isOurSkillDir(dir) {
  const skillFile = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(skillFile)) return false;
  try {
    const text = fs.readFileSync(skillFile, 'utf8');
    return /name:\s*cirta-design-figma/.test(text);
  } catch {
    return false;
  }
}

function copySkill(destDir, { force = false } = {}) {
  if (fs.existsSync(destDir)) {
    if (!isOurSkillDir(destDir) && !force) {
      throw new Error(
        `Target folder already exists and is not the ${SKILL_NAME} skill: ${destDir}\nUse --force to replace it.`,
      );
    }
    fs.rmSync(destDir, { recursive: true, force: true });
  }
  fs.mkdirSync(destDir, { recursive: true });
  for (const rel of SKILL_FILES) {
    const src = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(destDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(src, dest, { recursive: true });
  }
}

function installCommands(commandsPath, { force = false } = {}) {
  const srcDir = path.join(REPO_ROOT, 'commands');
  if (!fs.existsSync(srcDir) || !fs.existsSync(commandsPath)) {
    if (srcDir) fs.mkdirSync(commandsPath, { recursive: true });
  }
  const installed = [];
  const skipped = [];
  for (const name of fs.readdirSync(srcDir).filter((f) => f.endsWith('.md')).sort()) {
    const src = path.join(srcDir, name);
    const dest = path.join(commandsPath, name);
    if (fs.existsSync(dest)) {
      const same = fs.readFileSync(dest, 'utf8') === fs.readFileSync(src, 'utf8');
      if (!same && !force) {
        skipped.push(name);
        continue;
      }
    }
    fs.copyFileSync(src, dest);
    installed.push(name);
  }
  return { installed, skipped };
}

function recordInstall(record) {
  const config = loadConfig();
  if (!Array.isArray(config.installs)) config.installs = [];
  config.installs = config.installs.filter(
    (i) => path.resolve(i.skillDir) !== path.resolve(record.skillDir),
  );
  config.installs.push(record);
  saveConfig(config);
}

function removeInstall(entry) {
  if (entry.skillDir && fs.existsSync(entry.skillDir)) {
    if (isOurSkillDir(entry.skillDir)) {
      fs.rmSync(entry.skillDir, { recursive: true, force: true });
    }
  }
  if (entry.commandsPath && Array.isArray(entry.commandFiles)) {
    for (const name of entry.commandFiles) {
      const file = path.join(entry.commandsPath, name);
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
  }
  const config = loadConfig();
  config.installs = (config.installs || []).filter(
    (i) => path.resolve(i.skillDir) !== path.resolve(entry.skillDir),
  );
  saveConfig(config);
}

async function resolveSkillsPath(opts, cwd) {
  if (opts.skillsPath) {
    return resolveUserPath(opts.skillsPath, cwd);
  }
  const list = candidates(cwd);
  if (opts.yes || !process.stdin.isTTY) {
    return pickDefaultCandidate(cwd).path;
  }
  console.log('Where do you want to install the skill?');
  list.forEach((c, i) => {
    const exists = fs.existsSync(c.agentDir) ? ' (detected)' : '';
    console.log(`  ${i + 1}. ${c.path} — ${c.label}${exists}`);
  });
  console.log('  Or paste any custom skills path.');
  const def = pickDefaultCandidate(cwd);
  const defIndex = list.findIndex((c) => c.path === def.path) + 1;
  const answer = await ask(`Choose 1-${list.length} or paste a path [${defIndex}]: `);
  if (!answer) return def.path;
  const n = Number.parseInt(answer, 10);
  if (String(n) === answer && n >= 1 && n <= list.length) return list[n - 1].path;
  return resolveUserPath(answer, cwd);
}

async function doInstall(opts, cwd) {
  const skillsPath = await resolveSkillsPath(opts, cwd);
  const skillDir = path.join(skillsPath, SKILL_NAME);
  let commandsPath = null;
  if (!opts.noCommands) {
    commandsPath = opts.commandsPath
      ? resolveUserPath(opts.commandsPath, cwd)
      : path.join(path.dirname(skillsPath), 'commands');
  }
  copySkill(skillDir, { force: opts.force });
  let commandFiles = [];
  let skipped = [];
  if (commandsPath) {
    const res = installCommands(commandsPath, { force: opts.force });
    commandFiles = res.installed;
    skipped = res.skipped;
  }
  const record = {
    skillName: SKILL_NAME,
    version: VERSION,
    skillsPath,
    skillDir,
    commandsPath,
    commandFiles,
    installedAt: new Date().toISOString(),
  };
  recordInstall(record);
  console.log('');
  console.log(`Installed skill ${SKILL_NAME} v${VERSION}`);
  console.log(`  skill dir: ${skillDir}`);
  if (commandsPath) {
    console.log(`  commands:  ${commandsPath} (${commandFiles.length} installed)`);
    if (skipped.length) {
      console.log(
        `  skipped existing commands (use --force to overwrite): ${skipped.join(', ')}`,
      );
    }
  } else {
    console.log('  commands:  skipped (--no-commands)');
  }
  console.log(`  record:    ${CONFIG_FILE()}`);
  console.log('');
  console.log('Next steps:');
  console.log('  1. Restart or reload your agent if it does not pick up skills automatically.');
  console.log('  2. In any project, run /connect-figma (or ask "connect to Figma").');
  console.log('  3. Run /fetch-figma with a Figma link, then /design <screen>.');
  console.log('  4. Optional per-project setup: /setup-figma (creates design.config.json).');
}

async function doUpdate(opts, cwd) {
  const config = loadConfig();
  const installs = config.installs || [];
  if (!installs.length) {
    console.error('No recorded installs. Run the installer with --skills-path first.');
    process.exitCode = 1;
    return;
  }
  for (const entry of installs) {
    if (opts.skillsPath) {
      const target = path.join(resolveUserPath(opts.skillsPath, cwd), SKILL_NAME);
      if (path.resolve(target) !== path.resolve(entry.skillDir)) continue;
    }
    copySkill(entry.skillDir, { force: true });
    let commandFiles = entry.commandFiles || [];
    if (entry.commandsPath) {
      const res = installCommands(entry.commandsPath, { force: opts.force });
      commandFiles = res.installed;
      if (res.skipped.length) {
        console.log(
          `Skipped existing commands in ${entry.commandsPath}: ${res.skipped.join(', ')}`,
        );
      }
    }
    entry.commandFiles = commandFiles;
    entry.version = VERSION;
    entry.updatedAt = new Date().toISOString();
    recordInstall(entry);
    console.log(`Updated ${entry.skillDir} (v${VERSION})`);
  }
}

function doUninstall(opts, cwd) {
  const config = loadConfig();
  let installs = config.installs || [];
  if (!installs.length) {
    console.error('No recorded installs to remove.');
    process.exitCode = 1;
    return;
  }
  if (opts.all) {
    for (const entry of [...installs]) {
      removeInstall(entry);
      console.log(`Removed ${entry.skillDir}`);
    }
    return;
  }
  if (opts.skillsPath) {
    const target = path.join(resolveUserPath(opts.skillsPath, cwd), SKILL_NAME);
    const matches = installs.filter(
      (i) => path.resolve(i.skillDir) === path.resolve(target),
    );
    if (!matches.length) {
      console.error(`No recorded install at ${target}.`);
      process.exitCode = 1;
      return;
    }
    for (const entry of matches) {
      removeInstall(entry);
      console.log(`Removed ${entry.skillDir}`);
    }
    return;
  }
  console.error('Pass --skills-path <dir> or --all with --uninstall.');
  process.exitCode = 1;
}

function doList() {
  const config = loadConfig();
  const installs = config.installs || [];
  if (!installs.length) {
    console.log('No recorded installs.');
    return;
  }
  for (const entry of installs) {
    console.log(
      `${entry.skillName} v${entry.version || '?'} — ${entry.skillDir}` +
        `${entry.commandsPath ? ` (commands: ${entry.commandsPath})` : ' (no commands)'}` +
        `${entry.installedAt ? ` — installed ${entry.installedAt}` : ''}`,
    );
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    usage();
    return;
  }
  const cwd = process.cwd();
  if (opts.list) {
    doList();
    return;
  }
  if (opts.uninstall) {
    doUninstall(opts, cwd);
    return;
  }
  if (opts.update) {
    await doUpdate(opts, cwd);
    return;
  }
  await doInstall(opts, cwd);
}

main().catch((e) => {
  console.error(`Error: ${e.message}`);
  process.exitCode = 1;
});
