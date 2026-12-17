import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  VERSION,
  parseLink,
  normalizeNodeId,
  hashText,
  buildScreenSpec,
  parseSkillMd,
  slugify,
  fmt,
} from '../scripts/figma.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CLI = path.join(ROOT, 'scripts', 'figma.mjs');
const INSTALLER = path.join(ROOT, 'scripts', 'install.mjs');
const NODES_FIXTURE = path.join(HERE, 'fixtures', 'nodes-response.json');

function makeTemp(prefix = 'cirta-figma-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runCli(args, { cwd, home, stdin } = {}) {
  const env = { ...process.env };
  delete env.FIGMA_TOKEN;
  if (home) {
    env.HOME = home;
    env.USERPROFILE = home;
  }
  if (cwd) env.PWD = cwd;
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: cwd || ROOT,
    env,
    encoding: 'utf8',
    input: stdin,
  });
  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    out: `${res.stdout || ''}${res.stderr || ''}`,
  };
}

// ---------------------------------------------------------------------------
// Unit tests: link parsing / spec generation / skill parsing
// ---------------------------------------------------------------------------

test('parseLink handles file, node, extra params, encoded and bare keys', () => {
  assert.deepEqual(
    parseLink('https://www.figma.com/design/jwAesshTh2lmEoyrlRKleZ/Untitled'),
    { fileKey: 'jwAesshTh2lmEoyrlRKleZ', nodeId: null },
  );
  assert.deepEqual(
    parseLink(
      'https://www.figma.com/design/jwAesshTh2lmEoyrlRKleZ/Untitled?node-id=0-667',
    ),
    { fileKey: 'jwAesshTh2lmEoyrlRKleZ', nodeId: '0:667' },
  );
  assert.deepEqual(
    parseLink(
      'https://www.figma.com/file/jwAesshTh2lmEoyrlRKleZ/Untitled?t=abc&node-id=77%3A2&foo=1',
    ),
    { fileKey: 'jwAesshTh2lmEoyrlRKleZ', nodeId: '77:2' },
  );
  assert.deepEqual(parseLink('jwAesshTh2lmEoyrlRKleZ'), {
    fileKey: 'jwAesshTh2lmEoyrlRKleZ',
    nodeId: null,
  });
  assert.equal(parseLink('https://example.com/no-figma'), null);
  assert.equal(parseLink(''), null);
});

test('normalizeNodeId and slugify', () => {
  assert.equal(normalizeNodeId('0-667'), '0:667');
  assert.equal(normalizeNodeId('0:667'), '0:667');
  assert.equal(normalizeNodeId('12-34'), '12:34');
  assert.equal(slugify('Mobile — Settings (Light Mode)'), 'mobile-settings-light-mode');
  assert.equal(slugify('___'), '');
  assert.equal(fmt(12.5), '12.5');
  assert.equal(fmt(12.0), '12');
});

test('parseSkillMd reads frontmatter and falls back to heading', () => {
  const parsed = parseSkillMd(
    '---\nname: brand-guidelines\ndescription: >\n  Brand colors and\n  typography rules.\n---\n\n# Brand\nContent',
  );
  assert.equal(parsed.name, 'brand-guidelines');
  assert.equal(parsed.description, 'Brand colors and typography rules.');
  const plain = parseSkillMd('# My Skill\n\nDoes useful things.', 'fallback');
  assert.equal(plain.name, 'My Skill');
  assert.equal(plain.description, 'Does useful things.');
});

test('buildScreenSpec produces deterministic tokens/layout/overrides', () => {
  const fixture = JSON.parse(fs.readFileSync(NODES_FIXTURE, 'utf8'));
  const node = fixture.nodes['0:1'].document;
  const args = {
    fileKey: 'fileKey12345',
    fileName: 'Sample Design',
    nodeId: '0:1',
    name: 'Sample Screen',
    slug: 'sample-screen',
    node,
  };
  const a = buildScreenSpec(args);
  const b = buildScreenSpec(args);
  assert.equal(a.specHash, b.specHash);
  assert.equal(a.specHash.length, 16);
  assert.equal(hashText('abc'), hashText('abc'));
  assert.notEqual(hashText('abc'), hashText('abd'));
  assert.equal(a.width, 390);
  assert.equal(a.height, 844);

  const md = a.md;
  assert.match(md, /^# Sample Screen/);
  assert.match(md, /## Design tokens/);
  assert.match(md, /## Layout tree/);
  assert.match(md, /\*\*Header\*\* `FRAME` `0:2`/);
  assert.match(md, /AL vertical pad L16 R16 T16 B24 gap 12/);
  // Text style + per-character override.
  assert.match(md, /text "Welcome to Sample"/);
  assert.match(md, /font Mulish 700 24px\/30 px ls -0\.3 color #181C25/);
  assert.match(md, /"Sample" \[chars 11-16\] font Mulish weight 700 color #005CAE/);
  // Gradient, radius, stroke, effects, vector.
  assert.match(md, /linear-gradient\(#E8F3FF 0% -> #DBEBFF 100%\)/);
  assert.match(md, /radius 12/);
  assert.match(md, /stroke #E2E8F0 1px inside/);
  assert.match(md, /DROP_SHADOW #000000 offset 0,2 blur 4/);
  assert.match(md, /\*\*Sample Vector\*\* `VECTOR` `0:8`/);
  // Typography token table.
  assert.match(md, /\| Instrument Sans \| 600 \| 11 \| 16 \| 0\.4 \| #005CAE \| "Identity" \|/);
  // No timestamp inside the hashed spec.
  assert.doesNotMatch(md, /\*\*Synced:\*\*/);
  // Changing the name changes the hash.
  const c = buildScreenSpec({ ...args, name: 'Other Screen' });
  assert.notEqual(a.specHash, c.specHash);
});

// ---------------------------------------------------------------------------
// CLI end-to-end (offline)
// ---------------------------------------------------------------------------

test('CLI help/version and not-connected errors', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /cirta-design-figma CLI/);
  assert.match(help.stdout, /skills scan/);
  const ver = runCli(['--version']);
  assert.equal(ver.stdout.trim(), VERSION);
  const tmp = makeTemp();
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  const update = runCli(['update'], { cwd: tmp, home });
  assert.equal(update.status, 1);
  assert.match(update.stderr, /Not connected to Figma/);
});

test('init creates stack-specific config + gitignore idempotently', () => {
  const tmp = makeTemp();
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'pubspec.yaml'), 'name: demo\n');

  const first = runCli(['init'], { cwd: tmp, home });
  assert.equal(first.status, 0, first.out);
  const config = JSON.parse(
    fs.readFileSync(path.join(tmp, 'design.config.json'), 'utf8'),
  );
  assert.equal(config.stack, 'flutter');
  assert.equal(config.unitStrategy, 'screenutil');
  assert.deepEqual(config.verify.analyze, ['flutter', 'analyze']);
  assert.deepEqual(config.verify.test, ['flutter', 'test']);
  assert.deepEqual(config.designSize, { width: 390, height: 884 });
  assert.equal(config.outputDir, 'design/figma');

  const gi = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
  assert.match(gi, /\.env\.figma/);
  assert.match(gi, /\.figma-token/);
  assert.match(gi, /design\/figma\/\*\*\/\.cache\//);

  // Idempotent: no duplicated gitignore entries.
  const second = runCli(['init'], { cwd: tmp, home });
  assert.equal(second.status, 0);
  const gi2 = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
  assert.equal(gi2.match(/\.env\.figma/g).length, 1);

  // Web detection with package.json + scripts.
  const web = path.join(tmp, 'web');
  fs.mkdirSync(web, { recursive: true });
  fs.writeFileSync(
    path.join(web, 'package.json'),
    JSON.stringify({
      name: 'web-app',
      dependencies: { react: '^18.0.0' },
      scripts: { lint: 'eslint .', test: 'vitest', build: 'vite build' },
    }),
  );
  const initWeb = runCli(['init'], { cwd: web, home });
  assert.equal(initWeb.status, 0, initWeb.out);
  const webConfig = JSON.parse(
    fs.readFileSync(path.join(web, 'design.config.json'), 'utf8'),
  );
  assert.equal(webConfig.stack, 'react');
  assert.equal(webConfig.unitStrategy, 'rem');
  assert.deepEqual(webConfig.verify, {
    analyze: ['npm', 'run', 'lint'],
    test: ['npm', 'test'],
    build: ['npm', 'run', 'build'],
  });
});

test('skills scan/add(by path)/add(by text)/remove', () => {
  const tmp = makeTemp();
  const home = path.join(tmp, 'home');
  const project = path.join(tmp, 'project');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });

  // Project skills: one relevant, one unrelated.
  const uiDir = path.join(project, '.opencode', 'skills', 'ui-helper');
  fs.mkdirSync(uiDir, { recursive: true });
  fs.writeFileSync(
    path.join(uiDir, 'SKILL.md'),
    '---\nname: ui-helper\ndescription: Flutter UI layout and styling helper.\n---\n\n# UI Helper\n',
  );
  const deployDir = path.join(project, '.opencode', 'skills', 'deploy-ops');
  fs.mkdirSync(deployDir, { recursive: true });
  fs.writeFileSync(
    path.join(deployDir, 'SKILL.md'),
    '---\nname: deploy-ops\ndescription: Kubernetes deployment and server operations.\n---\n',
  );
  // Global skill in fake home.
  const brandDir = path.join(home, '.claude', 'skills', 'brand');
  fs.mkdirSync(brandDir, { recursive: true });
  fs.writeFileSync(
    path.join(brandDir, 'SKILL.md'),
    '---\nname: brand-book\ndescription: Brand guidelines, colors and typography.\n---\n',
  );

  const scan = runCli(['skills', 'scan', '--json'], { cwd: project, home });
  assert.equal(scan.status, 0, scan.out);
  const found = JSON.parse(scan.stdout);
  const byName = Object.fromEntries(found.map((s) => [s.name, s]));
  assert.equal(byName['ui-helper'].source, 'project');
  assert.equal(byName['ui-helper'].relevant, true);
  assert.equal(byName['ui-helper'].willUse, true);
  assert.equal(byName['deploy-ops'].relevant, false);
  assert.equal(byName['deploy-ops'].willUse, false);
  assert.equal(byName['brand-book'].source, 'global');
  assert.equal(byName['brand-book'].willUse, true);

  // Add by path (project skill reference).
  const addUi = runCli(['skills', 'add', '.opencode/skills/ui-helper'], {
    cwd: project,
    home,
  });
  assert.equal(addUi.status, 0, addUi.out);
  assert.match(addUi.stdout, /Added skill "ui-helper"/);

  // Add by path outside project (global skill -> stored as ~/…).
  const addBrand = runCli(['skills', 'add', brandDir], { cwd: project, home });
  assert.equal(addBrand.status, 0, addBrand.out);

  // Add pasted text via temp file (no frontmatter; name supplied).
  const tmpSkill = path.join(project, 'pasted-skill.txt');
  fs.writeFileSync(
    tmpSkill,
    'Always use the project icon library and 8px spacing scale.\n',
  );
  const addText = runCli(
    ['skills', 'add', '--name', 'pasted-rules', '--text-file', tmpSkill],
    { cwd: project, home },
  );
  assert.equal(addText.status, 0, addText.out);
  const savedInline = path.join(project, 'design', 'figma', 'skills', 'pasted-rules.md');
  assert.ok(fs.existsSync(savedInline));
  const inlineContent = fs.readFileSync(savedInline, 'utf8');
  assert.match(inlineContent, /^---\nname: pasted-rules\ndescription: /);
  assert.match(inlineContent, /project icon library/);

  const config = JSON.parse(
    fs.readFileSync(path.join(project, 'design.config.json'), 'utf8'),
  );
  const added = Object.fromEntries(
    config.skills.additional.map((e) => [e.name, e]),
  );
  assert.equal(added['ui-helper'].path, '.opencode/skills/ui-helper/SKILL.md');
  assert.ok(added['brand-book'].path.startsWith('~/'));
  assert.equal(added['pasted-rules'].inline, true);
  assert.equal(
    added['pasted-rules'].path,
    'design/figma/skills/pasted-rules.md',
  );

  const scan2 = runCli(['skills', 'scan', '--json'], { cwd: project, home });
  const found2 = JSON.parse(scan2.stdout);
  const pasted = found2.find((s) => s.name === 'pasted-rules');
  assert.equal(pasted.source, 'added');
  assert.equal(pasted.willUse, true);
  assert.equal(pasted.inline, true);

  // Remove registered skill.
  const remove = runCli(['skills', 'remove', 'pasted-rules'], {
    cwd: project,
    home,
  });
  assert.equal(remove.status, 0, remove.out);
  const scan3 = runCli(['skills', 'scan', '--json'], { cwd: project, home });
  assert.ok(!JSON.parse(scan3.stdout).some((s) => s.name === 'pasted-rules'));

  // Errors.
  const missing = runCli(['skills', 'add', 'does-not-exist'], {
    cwd: project,
    home,
  });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Skill path not found/);
  const badRemove = runCli(['skills', 'remove', 'nope'], { cwd: project, home });
  assert.equal(badRemove.status, 1);
});

test('fetch raw node, stable hash, list/status/mark, file link, logout', () => {
  const tmp = makeTemp();
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  const image = path.join(tmp, 'screen.png');
  fs.writeFileSync(image, Buffer.from('PNGDATA-0123456789'));
  const link =
    'https://www.figma.com/design/fileKey12345/Sample?node-id=0-1';

  const fetch1 = runCli(
    ['fetch', link, '--raw', NODES_FIXTURE, '--image', image],
    { cwd: tmp, home },
  );
  assert.equal(fetch1.status, 0, fetch1.out);
  assert.match(fetch1.stdout, /1 added, 0 updated, 0 unchanged/);
  assert.match(fetch1.stdout, /Sample Screen \(0:1, 390x844\)/);

  const projectDir = path.join(tmp, 'design', 'figma', 'fileKey12345');
  const mdPath = path.join(projectDir, 'screens', 'sample-screen.md');
  const pngPath = path.join(projectDir, 'screens', 'sample-screen.png');
  assert.ok(fs.existsSync(mdPath));
  assert.equal(
    fs.readFileSync(pngPath, 'utf8'),
    'PNGDATA-0123456789',
  );
  const md = fs.readFileSync(mdPath, 'utf8');
  assert.match(md, /# Sample Screen/);
  assert.match(md, /overrides "Sample"/);
  const sync1 = JSON.parse(
    fs.readFileSync(path.join(projectDir, '.sync.json'), 'utf8'),
  );
  assert.equal(sync1.fileName, 'Sample Design');
  assert.equal(sync1.screens['0:1'].specHash, hashText(md));
  const indexMd = fs.readFileSync(path.join(projectDir, 'INDEX.md'), 'utf8');
  assert.match(indexMd, /Sample Screen/);
  assert.match(indexMd, /not implemented/);

  // Second fetch from the same fixture is unchanged (stable hash).
  const fetch2 = runCli(
    ['fetch', link, '--raw', NODES_FIXTURE, '--image', image],
    { cwd: tmp, home },
  );
  assert.equal(fetch2.status, 0, fetch2.out);
  assert.match(fetch2.stdout, /0 added, 0 updated, 1 unchanged/);

  // list / status / mark
  const list = runCli(['list'], { cwd: tmp, home });
  assert.match(list.stdout, /Sample Screen — node 0:1 — 390x844 — \[not implemented\]/);
  assert.match(list.stdout, /screens\/sample-screen\.md/);
  const status1 = runCli(['status'], { cwd: tmp, home });
  assert.match(status1.stdout, /Not implemented:/);
  assert.match(status1.stdout, /Sample Screen \(0:1\)/);
  const mark = runCli(['mark', '0:1'], { cwd: tmp, home });
  assert.equal(mark.status, 0, mark.out);
  assert.match(mark.stdout, /Marked implemented: Sample Screen \(0:1\)/);
  const status2 = runCli(['status'], { cwd: tmp, home });
  assert.match(status2.stdout, /All saved screens are implemented/);
  const sync2 = JSON.parse(
    fs.readFileSync(path.join(projectDir, '.sync.json'), 'utf8'),
  );
  assert.equal(
    sync2.screens['0:1'].implementedHash,
    sync2.screens['0:1'].specHash,
  );
  // INDEX reflects implemented.
  assert.match(
    fs.readFileSync(path.join(projectDir, 'INDEX.md'), 'utf8'),
    /implemented/,
  );

  // Whole-file raw link.
  const fixture = JSON.parse(fs.readFileSync(NODES_FIXTURE, 'utf8'));
  const fileResponse = {
    name: fixture.name,
    lastModified: fixture.lastModified,
    version: fixture.version,
    document: {
      id: '0:0',
      name: 'Document',
      type: 'DOCUMENT',
      children: [
        {
          id: '0:1',
          name: 'Page 1',
          type: 'CANVAS',
          children: [fixture.nodes['0:1'].document],
        },
      ],
    },
  };
  const fileFixture = path.join(tmp, 'file-response.json');
  fs.writeFileSync(fileFixture, JSON.stringify(fileResponse));
  const fetchFile = runCli(
    ['fetch', 'https://www.figma.com/design/fileKey12345/Sample', '--raw', fileFixture],
    { cwd: tmp, home },
  );
  assert.equal(fetchFile.status, 0, fetchFile.out);
  assert.match(fetchFile.stdout, /1 unchanged/);

  // Logout removes project token files.
  fs.writeFileSync(path.join(tmp, '.env.figma'), 'FIGMA_TOKEN=figd_test\n');
  const logout = runCli(['logout'], { cwd: tmp, home });
  assert.equal(logout.status, 0, logout.out);
  assert.equal(fs.existsSync(path.join(tmp, '.env.figma')), false);
});

// ---------------------------------------------------------------------------
// Installer tests
// ---------------------------------------------------------------------------

test('installer installs skill + commands, detects conflicts, updates, uninstalls', () => {
  const tmp = makeTemp();
  const home = path.join(tmp, 'home');
  const project = path.join(tmp, 'project');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.FIGMA_TOKEN;

  const runInstall = (args) => {
    const res = spawnSync(process.execPath, [INSTALLER, ...args], {
      cwd: project,
      env,
      encoding: 'utf8',
    });
    return {
      status: res.status,
      stdout: res.stdout || '',
      stderr: res.stderr || '',
      out: `${res.stdout || ''}${res.stderr || ''}`,
    };
  };

  const skillsRoot = path.join(tmp, 'my-skills');
  const inst = runInstall(['--skills-path', skillsRoot, '--yes']);
  assert.equal(inst.status, 0, inst.out);
  const skillDir = path.join(skillsRoot, 'cirta-design-figma');
  assert.ok(fs.existsSync(path.join(skillDir, 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(skillDir, 'scripts', 'figma.mjs')));
  assert.ok(fs.existsSync(path.join(skillDir, 'commands', 'design.md')));
  const commandsDir = path.join(tmp, 'commands');
  assert.ok(fs.existsSync(path.join(commandsDir, 'design.md')));
  assert.ok(fs.existsSync(path.join(commandsDir, 'skills.md')));
  assert.ok(fs.existsSync(path.join(commandsDir, 'add-skill.md')));
  const installCfg = JSON.parse(
    fs.readFileSync(path.join(home, '.cirta-figma', 'config.json'), 'utf8'),
  );
  assert.equal(installCfg.installs.length, 1);
  assert.equal(installCfg.installs[0].skillDir, skillDir);
  assert.equal(installCfg.installs[0].commandsPath, commandsDir);
  assert.ok(installCfg.installs[0].commandFiles.includes('design.md'));

  // Installed CLI runs standalone.
  const installedCli = path.join(skillDir, 'scripts', 'figma.mjs');
  const cliRes = spawnSync(process.execPath, [installedCli, '--version'], {
    cwd: project,
    env,
    encoding: 'utf8',
  });
  assert.equal(cliRes.status, 0);
  assert.equal((cliRes.stdout || '').trim(), VERSION);

  // --list shows the install.
  const list = runInstall(['--list']);
  assert.match(list.stdout, /cirta-design-figma v/);

  // Conflicting command is skipped unless --force.
  fs.writeFileSync(path.join(commandsDir, 'design.md'), 'my custom design command\n');
  const re1 = runInstall(['--skills-path', skillsRoot, '--yes']);
  assert.equal(re1.status, 0, re1.out);
  assert.match(re1.stdout, /skipped existing commands.*design\.md/);
  assert.equal(
    fs.readFileSync(path.join(commandsDir, 'design.md'), 'utf8'),
    'my custom design command\n',
  );
  const re2 = runInstall(['--skills-path', skillsRoot, '--yes', '--force']);
  assert.equal(re2.status, 0, re2.out);
  assert.match(fs.readFileSync(path.join(commandsDir, 'design.md'), 'utf8'), /Implement the requested screen/);

  // --update recopies the skill.
  fs.writeFileSync(path.join(skillDir, 'STALE.txt'), 'stale');
  const upd = runInstall(['--update', '--force']);
  assert.equal(upd.status, 0, upd.out);
  assert.equal(fs.existsSync(path.join(skillDir, 'STALE.txt')), false);
  assert.ok(fs.existsSync(path.join(skillDir, 'SKILL.md')));

  // --uninstall removes skill + command files recorded.
  const un = runInstall(['--uninstall', '--skills-path', skillsRoot]);
  assert.equal(un.status, 0, un.out);
  assert.equal(fs.existsSync(skillDir), false);
  assert.equal(fs.existsSync(path.join(commandsDir, 'design.md')), false);
  const cfgAfter = JSON.parse(
    fs.readFileSync(path.join(home, '.cirta-figma', 'config.json'), 'utf8'),
  );
  assert.equal(cfgAfter.installs.length, 0);
});

test('installer --yes without path picks a detected default', () => {
  const tmp = makeTemp();
  const home = path.join(tmp, 'home');
  const project = path.join(tmp, 'project');
  fs.mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true });
  fs.mkdirSync(project, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.FIGMA_TOKEN;
  const res = spawnSync(process.execPath, [INSTALLER, '--yes'], {
    cwd: project,
    env,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `${res.stdout || ''}${res.stderr || ''}`);
  const expected = path.join(home, '.config', 'opencode', 'skills', 'cirta-design-figma');
  assert.ok(fs.existsSync(path.join(expected, 'SKILL.md')));
});
