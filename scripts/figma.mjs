#!/usr/bin/env node
// cirta-design-figma CLI (zero dependencies, Node >= 18).
//
// Commands:
//   login <token>         verify + store the Figma token (downloads nothing)
//   verify                show the connected Figma user
//   fetch <link>          download a Figma file (file link) or one screen (node link)
//   update [link|screen]  refresh local specs from Figma
//   list                  list saved design files + screens + spec/png paths
//   status                list screens not implemented / outdated
//   mark <screen>         record that a screen is implemented for its current spec
//   init                  create design.config.json + .gitignore entries
//   skills scan|add|remove  discover / register / remove project skills
//   logout                remove the stored Figma token (design docs are kept)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '1.0.0';

const API_HOST = 'api.figma.com';
const DEFAULT_OUTPUT_DIR = 'design/figma';
const CONFIG_FILE = 'design.config.json';
const PROJECT_TOKEN_FILE = '.env.figma';
const LEGACY_TOKEN_FILE = '.figma-token';
const TOKEN_ENV = 'FIGMA_TOKEN';

const globalDir = () => path.join(os.homedir(), '.cirta-figma');
const globalTokenFile = () => path.join(globalDir(), 'token');
const globalInstallConfigFile = () => path.join(globalDir(), 'config.json');

class CliError extends Error {}

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

export function num(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
    return Number(v);
  }
  return null;
}

export function fmt(v) {
  const n = num(v);
  if (n == null) return '-';
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function fmtPrecise(v) {
  const n = num(v);
  if (n == null) return '-';
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

const two = (v) => v.toString(16).padStart(2, '0').toUpperCase();

export function hex(color) {
  if (!color || typeof color !== 'object') return '#000000';
  const ch = (v) => Math.min(255, Math.max(0, Math.round((num(v) ?? 0) * 255)));
  return `#${two(ch(color.r))}${two(ch(color.g))}${two(ch(color.b))}`;
}

function alphaSuffix(alpha) {
  if (alpha >= 0.999) return '';
  return `@${fmtPrecise(alpha)}`;
}

function collapseSpaces(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}

function shortText(s, max) {
  const t = collapseSpaces(s);
  return t.length <= max ? t : `${t.slice(0, max)}...`;
}

function escapeText(s) {
  return String(s)
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}

function mdCell(s) {
  return String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

export function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function slugify(input) {
  let s = String(input).toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  if (s.length > 64) s = s.slice(0, 64).replace(/-+$/g, '');
  return s;
}

export function hashText(text) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = (1n << 64n) - 1n;
  for (const byte of Buffer.from(text, 'utf8')) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toPosix(p) {
  return String(p).split(path.sep).join('/');
}

function relPosix(cwd, absPath) {
  return toPosix(path.relative(cwd, absPath));
}

export function expandHome(p) {
  const s = String(p);
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) {
    return path.join(os.homedir(), s.slice(2));
  }
  return s;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

// ---------------------------------------------------------------------------
// Skill markdown parsing and discovery
// ---------------------------------------------------------------------------

export function parseSkillMd(text, fallbackName = 'skill') {
  let name = '';
  let description = '';
  let body = String(text);
  const fm = body.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fm) {
    body = body.slice(fm[0].length);
    const lines = fm[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!m) continue;
      const key = m[1].toLowerCase();
      let val = m[2].trim();
      if (val === '>' || val === '|' || val === '>-' || val === '|-') {
        const parts = [];
        while (
          i + 1 < lines.length &&
          (/^\s+/.test(lines[i + 1]) || lines[i + 1].trim() === '')
        ) {
          i++;
          if (lines[i].trim() !== '') parts.push(lines[i].trim());
        }
        val = parts.join(val.startsWith('|') ? '\n' : ' ');
      } else if (
        val.length >= 2 &&
        ((val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'")))
      ) {
        val = val.slice(1, -1);
      }
      if (key === 'name' && val) name = val;
      if (key === 'description' && val) description = val;
    }
    if (description.length > 240) description = shortText(description, 240);
  }
  if (!name) {
    const h = body.match(/^#\s+(.+)$/m);
    name = h ? h[1].trim() : fallbackName;
  }
  if (!description) {
    const para = body
      .split(/\r?\n\r?\n/)
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith('#') && !s.startsWith('```'));
    description = para
      ? shortText(para.replace(/^[-*]\s*/, ''), 240)
      : '';
  }
  return { name, description, body };
}

const SKILL_RELEVANCE =
  /design|figma|flutter|frontend|front-end|\bui\b|\bux\b|\bweb\b|react|next\.js|vue|angular|css|tailwind|styl|theme|component|layout|accessib|responsive|token|icon|screen|brand|color|colour|typograph|font|palette|visual|asset/i;

export function isRelevantSkill(skill) {
  return SKILL_RELEVANCE.test(`${skill.name || ''} ${skill.description || ''}`);
}

function resolveSkillDirInputs(cwd, config) {
  const dirs = [];
  for (const d of [
    '.opencode/skills',
    '.claude/skills',
    '.agents/skills',
    '.agent/skills',
    'skills',
  ]) {
    dirs.push({ abs: path.resolve(cwd, d), source: 'project' });
  }
  for (const d of [
    '~/.config/opencode/skills',
    '~/.claude/skills',
    '~/.agents/skills',
    '~/.agent/skills',
  ]) {
    dirs.push({ abs: path.resolve(expandHome(d)), source: 'global' });
  }
  for (const custom of config?.skills?.paths || []) {
    const raw = expandHome(String(custom || ''));
    if (!raw) continue;
    dirs.push({
      abs: path.isAbsolute(raw) ? raw : path.resolve(cwd, raw),
      source: 'custom',
    });
  }
  return dirs;
}

function collectSkillFilesFromDir(dirAbs) {
  const out = [];
  let stat;
  try {
    stat = fs.statSync(dirAbs);
  } catch {
    return out;
  }
  if (!stat) return out;
  if (stat.isFile()) {
    if (dirAbs.toLowerCase().endsWith('.md')) out.push(dirAbs);
    return out;
  }
  if (!stat.isDirectory()) return out;
  const direct = path.join(dirAbs, 'SKILL.md');
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    out.push(direct);
    return out;
  }
  let entries = [];
  try {
    entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      const candidate = path.join(full, 'SKILL.md');
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        out.push(candidate);
      }
    } else if (
      entry.isFile() &&
      entry.name.toLowerCase().endsWith('.md') &&
      entry.name.toLowerCase() !== 'readme.md'
    ) {
      out.push(full);
    }
  }
  return out;
}

export function discoverSkills(cwd, config) {
  const map = new Map();
  const keyFor = (abs) =>
    process.platform === 'win32' ? path.resolve(abs).toLowerCase() : path.resolve(abs);

  const addFromFile = (abs, source) => {
    let text = '';
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      return;
    }
    const parsed = parseSkillMd(text, path.basename(abs, '.md'));
    const key = keyFor(abs);
    map.set(key, {
      name: parsed.name,
      description: parsed.description,
      source,
      path: toPosix(
        portablePath(cwd, path.resolve(abs)),
      ),
      absPath: path.resolve(abs),
      relevant: isRelevantSkill(parsed),
      willUse: false,
      inline: false,
      exists: true,
    });
  };

  for (const { abs, source } of resolveSkillDirInputs(cwd, config)) {
    for (const file of collectSkillFilesFromDir(abs)) {
      addFromFile(file, source);
    }
  }

  // Registered additional skills override/extend auto-discovered skills.
  for (const entry of config?.skills?.additional || []) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = expandHome(String(entry.path || ''));
    if (!raw) continue;
    const abs = path.isAbsolute(raw) ? raw : path.resolve(cwd, raw);
    const entryName = String(entry.name || '').trim();
    if (!fs.existsSync(abs)) {
      const key = keyFor(abs);
      map.set(key, {
        name: entryName || path.basename(abs, '.md'),
        description: '(missing file)',
        source: 'added',
        path: toPosix(portablePath(cwd, abs)),
        absPath: abs,
        relevant: true,
        willUse: true,
        inline: !!entry.inline,
        exists: false,
      });
      continue;
    }
    let text = '';
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const parsed = parseSkillMd(
      text,
      entryName || path.basename(abs, '.md'),
    );
    const name = entryName || parsed.name;
    const key = keyFor(abs);
    map.set(key, {
      name,
      description: parsed.description,
      source: 'added',
      path: toPosix(portablePath(cwd, abs)),
      absPath: abs,
      relevant: true,
      willUse: true,
      inline: !!entry.inline,
      exists: true,
    });
    // Keep parsed name aligned for registered skill.
    map.get(key).name = name;
  }

  const skills = [...map.values()];
  for (const s of skills) {
    if (s.source === 'added') {
      s.relevant = true;
      s.willUse = true;
    } else {
      s.relevant = isRelevantSkill(s);
      s.willUse = s.relevant;
    }
  }
  const order = { added: 0, project: 1, custom: 2, global: 3 };
  skills.sort((a, b) => {
    const d = (order[a.source] ?? 9) - (order[b.source] ?? 9);
    return d !== 0 ? d : a.name.localeCompare(b.name);
  });
  return skills;
}

// ---------------------------------------------------------------------------
// Paths / project config
// ---------------------------------------------------------------------------

function portablePath(cwd, abs) {
  const rel = path.relative(cwd, abs);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
    return toPosix(rel);
  }
  const homeRel = path.relative(os.homedir(), abs);
  if (homeRel && !homeRel.startsWith('..') && !path.isAbsolute(homeRel)) {
    return `~/${toPosix(homeRel)}`;
  }
  return toPosix(abs);
}

export function loadConfig(cwd) {
  const file = path.join(cwd, CONFIG_FILE);
  if (!fs.existsSync(file)) return null;
  const parsed = readJson(file);
  if (!parsed || typeof parsed !== 'object') return null;
  return parsed;
}

function readPackageJson(cwd) {
  return readJson(path.join(cwd, 'package.json'));
}

export function detectStack(cwd) {
  if (fs.existsSync(path.join(cwd, 'pubspec.yaml'))) return 'flutter';
  const pkg = readPackageJson(cwd);
  if (pkg) {
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if (deps.next) return 'next';
    if (deps.react) return 'react';
    if (deps.vue) return 'vue';
    if (deps['@angular/core']) return 'angular';
    if (deps.reactNative || deps['react-native']) return 'react-native';
    return 'node';
  }
  if (
    fs.existsSync(path.join(cwd, 'next.config.js')) ||
    fs.existsSync(path.join(cwd, 'next.config.mjs')) ||
    fs.existsSync(path.join(cwd, 'next.config.ts'))
  ) {
    return 'next';
  }
  if (fs.existsSync(path.join(cwd, 'index.html'))) return 'web';
  return 'generic';
}

function unitStrategyFor(stack) {
  if (stack === 'flutter') return 'screenutil';
  if (['web', 'react', 'next', 'vue', 'angular', 'node'].includes(stack)) {
    return 'rem';
  }
  return 'px';
}

function verifyFor(cwd, stack) {
  if (stack === 'flutter') {
    return { analyze: ['flutter', 'analyze'], test: ['flutter', 'test'] };
  }
  if (['web', 'react', 'next', 'vue', 'angular', 'node'].includes(stack)) {
    const pkg = readPackageJson(cwd) || {};
    const scripts = pkg.scripts || {};
    const verify = {};
    if (scripts.lint) verify.analyze = ['npm', 'run', 'lint'];
    if (scripts.test && !/no test specified/i.test(String(scripts.test))) {
      verify.test = ['npm', 'test'];
    }
    if (scripts.build) verify.build = ['npm', 'run', 'build'];
    return verify;
  }
  return {};
}

export function makeDefaultConfig(cwd, stackOverride) {
  const stack = stackOverride || detectStack(cwd);
  return {
    stack,
    designSize: { width: 390, height: 884 },
    outputDir: DEFAULT_OUTPUT_DIR,
    unitStrategy: unitStrategyFor(stack),
    rules: 'AGENTS.md',
    verify: verifyFor(cwd, stack),
    skills: {
      autoDiscover: true,
      paths: [],
      additional: [],
    },
  };
}

export function ensureGitignore(cwd, outputDir = DEFAULT_OUTPUT_DIR) {
  const file = path.join(cwd, '.gitignore');
  const entries = [
    '.env.figma',
    '.figma-token',
    `${toPosix(outputDir).replace(/\/+$/, '')}/**/.cache/`,
  ];
  let content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const lines = content.split(/\r?\n/).map((l) => l.trim());
  const missing = entries.filter((e) => !lines.includes(e));
  if (missing.length === 0) return false;
  const block = `\n# Figma design framework (local token + raw API cache)\n${missing.join('\n')}\n`;
  const needsNl = content.length > 0 && !content.endsWith('\n');
  content = `${content}${needsNl ? '\n' : ''}${block}`;
  fs.writeFileSync(file, content);
  return true;
}

export function ensureConfig(cwd, { stack, force = false, quiet = false } = {}) {
  const file = path.join(cwd, CONFIG_FILE);
  let config = loadConfig(cwd);
  let created = false;
  if (!config || force) {
    const existing = config || {};
    const fresh = makeDefaultConfig(cwd, stack || existing.stack);
    if (existing.skills) fresh.skills = existing.skills;
    config = fresh;
    writeJson(file, config);
    created = true;
    if (!quiet) {
      console.log(
        `${force && fs.existsSync(file) ? 'Updated' : 'Created'} ${CONFIG_FILE} (stack: ${config.stack}, unitStrategy: ${config.unitStrategy}).`,
      );
    }
  }
  const outputDir = config.outputDir || DEFAULT_OUTPUT_DIR;
  ensureGitignore(cwd, outputDir);
  return { config, created };
}

function outputDirOf(config) {
  return (config && config.outputDir) || DEFAULT_OUTPUT_DIR;
}

function projectDir(cwd, fileKey, config) {
  return path.resolve(cwd, outputDirOf(config), fileKey);
}

// ---------------------------------------------------------------------------
// Figma link parsing
// ---------------------------------------------------------------------------

export function normalizeNodeId(raw) {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (/^\d+[:-]\d+$/.test(v)) {
    const parts = v.split(/[:-]/);
    return `${parts[0]}:${parts[1]}`;
  }
  const idx = v.search(/[:-]/);
  if (idx > 0) return `${v.slice(0, idx)}:${v.slice(idx + 1)}`;
  return v;
}

export function parseLink(input) {
  let text = String(input || '').trim();
  if (!text) return null;
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim();
  }
  const m = text.match(/figma\.com\/(?:design|file|proto|board)\/([A-Za-z0-9]+)/);
  let fileKey;
  if (m) {
    fileKey = m[1];
  } else if (/^[A-Za-z0-9]{10,}$/.test(text)) {
    return { fileKey: text, nodeId: null };
  } else {
    return null;
  }
  let nodeId = null;
  const qIndex = text.indexOf('?');
  if (qIndex >= 0) {
    let query = text.slice(qIndex + 1);
    const hashIndex = query.indexOf('#');
    if (hashIndex >= 0) query = query.slice(0, hashIndex);
    for (const pair of query.split('&')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      let key = pair.slice(0, eq);
      try {
        key = decodeURIComponent(key);
      } catch {
        // keep raw
      }
      if (key !== 'node-id') continue;
      let rawVal = pair.slice(eq + 1);
      try {
        rawVal = decodeURIComponent(rawVal);
      } catch {
        // keep raw
      }
      if (rawVal.trim()) nodeId = normalizeNodeId(rawVal);
      break;
    }
  }
  return { fileKey, nodeId };
}

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------

function parseTokenContent(content) {
  for (const rawLine of String(content).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (key !== TOKEN_ENV && key !== 'X-Figma-Token') continue;
    let v = line.slice(eq + 1).trim();
    if (
      v.length >= 2 &&
      ((v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'")))
    ) {
      v = v.slice(1, -1);
    }
    if (v) return v;
  }
  return null;
}

export function resolveToken(cwd) {
  const env = process.env[TOKEN_ENV];
  if (env && env.trim()) return env.trim();
  for (const name of [PROJECT_TOKEN_FILE, LEGACY_TOKEN_FILE]) {
    const f = path.resolve(cwd, name);
    if (!fs.existsSync(f)) continue;
    const content = fs.readFileSync(f, 'utf8');
    const parsed = parseTokenContent(content);
    if (parsed) return parsed;
    if (name === LEGACY_TOKEN_FILE) {
      const raw = content.trim();
      if (raw && !raw.includes('=')) return raw;
    }
  }
  const global = globalTokenFile();
  try {
    if (fs.existsSync(global)) {
      const content = fs.readFileSync(global, 'utf8');
      const parsed = parseTokenContent(content);
      if (parsed) return parsed;
      const raw = content.trim();
      if (raw && !raw.includes('=')) return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

function requireToken(cwd) {
  const token = resolveToken(cwd);
  if (!token) {
    throw new CliError(
      'Not connected to Figma. Run /connect-figma first (or set FIGMA_TOKEN).',
    );
  }
  return token;
}

function saveGlobalToken(token) {
  const file = globalTokenFile();
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${TOKEN_ENV}=${token}\n`, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // not supported on Windows
  }
}

function saveProjectToken(cwd, token) {
  const file = path.resolve(cwd, PROJECT_TOKEN_FILE);
  fs.writeFileSync(file, `${TOKEN_ENV}=${token}\n`);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

async function httpGet(url, headers = {}) {
  let attempt = 0;
  while (true) {
    attempt++;
    let res;
    try {
      res = await fetch(url, {
        headers: {
          'User-Agent': `cirta-design-figma/${VERSION}`,
          ...headers,
        },
        signal: AbortSignal.timeout(60000),
        redirect: 'follow',
      });
    } catch (e) {
      throw new CliError(`Network error while calling ${url}: ${e.message}`);
    }
    if (res.status === 429) {
      const ra = Number.parseInt(res.headers.get('retry-after') || '', 10);
      const canRetry =
        attempt <= 3 &&
        (Number.isNaN(ra) || (ra >= 1 && ra <= 15));
      if (canRetry) {
        const wait = !Number.isNaN(ra) && ra > 0 ? ra : attempt * 2;
        try {
          await res.arrayBuffer();
        } catch {
          // ignore
        }
        console.error(
          `Figma rate limit (HTTP 429). Retrying in ${wait}s (attempt ${attempt}/3)...`,
        );
        await sleep(wait * 1000);
        continue;
      }
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const headersMap = {};
    res.headers.forEach((v, k) => {
      headersMap[k] = v;
    });
    return { status: res.status, headers: headersMap, bytes: buf };
  }
}

async function apiGet(token, endpoint, query) {
  const url = new URL(`https://${API_HOST}/v1${endpoint}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  const res = await httpGet(url, { 'X-Figma-Token': token });
  if (res.status === 401 || res.status === 403) {
    throw new CliError(
      `Figma rejected the token (HTTP ${res.status}). Run /connect-figma to reconnect.`,
    );
  }
  if (res.status === 429) {
    const retryRaw = res.headers['retry-after'] || '';
    const tier = res.headers['x-figma-plan-tier'] || '';
    const limitType = res.headers['x-figma-rate-limit-type'] || '';
    const retrySeconds = Number.parseInt(retryRaw, 10);
    let waitText = '';
    if (!Number.isNaN(retrySeconds)) {
      if (retrySeconds >= 3600) {
        waitText = ` about ${(retrySeconds / 3600).toFixed(1)} hours`;
      } else if (retrySeconds >= 60) {
        waitText = ` about ${Math.round(retrySeconds / 60)} minutes`;
      } else {
        waitText = ` ${retrySeconds} seconds`;
      }
    }
    throw new CliError(
      `Figma API rate limit reached (HTTP 429).` +
        `${tier ? ` Plan tier: ${tier}.` : ''}` +
        `${limitType ? ` Limit type: ${limitType}.` : ''}` +
        `${!Number.isNaN(retrySeconds) ? ` Retry-After:${waitText} (Retry-After: ${retrySeconds} s).` : ''}` +
        ` Use a Figma token/account with available API quota, or wait for the limit to reset.`,
    );
  }
  if (res.status < 200 || res.status >= 300) {
    let detail = '';
    try {
      const parsed = JSON.parse(res.bytes.toString('utf8'));
      detail = String(parsed.err ?? parsed.message ?? parsed.error ?? '');
    } catch {
      // ignore
    }
    if (!detail) {
      detail = shortText(res.bytes.toString('utf8').replace(/\n/g, ' '), 200);
    }
    throw new CliError(
      `Figma API error (HTTP ${res.status}) for ${endpoint}${detail ? `: ${detail}` : ''}`,
    );
  }
  let decoded;
  try {
    decoded = JSON.parse(res.bytes.toString('utf8'));
  } catch {
    throw new CliError(`Unexpected non-JSON Figma API response for ${endpoint}.`);
  }
  if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
    return decoded;
  }
  throw new CliError(`Unexpected Figma API response for ${endpoint}.`);
}

async function fetchMe(token) {
  return apiGet(token, '/me');
}

// ---------------------------------------------------------------------------
// Fill / stroke / effect summaries
// ---------------------------------------------------------------------------

function solidToken(raw) {
  const c = raw.color && typeof raw.color === 'object' ? raw.color : {};
  const op = num(raw.opacity) ?? 1;
  const alpha = Math.min(1, Math.max(0, (num(c.a) ?? 1) * op));
  return `${hex(c)}${alphaSuffix(alpha)}`;
}

function fillsSummary(fills) {
  const parts = [];
  for (const raw of fills || []) {
    if (!raw || typeof raw !== 'object') continue;
    const type = raw.type ? String(raw.type) : '';
    if (type === 'SOLID') {
      let s = solidToken(raw);
      if (raw.visible === false) s = `hidden ${s}`;
      parts.push(s);
    } else if (type === 'IMAGE') {
      const ref = raw.imageRef ?? raw.imageHash ?? '';
      const mode = raw.scaleMode ? String(raw.scaleMode) : '';
      parts.push(`image(${ref}${mode ? `, ${mode}` : ''})`);
    } else if (type.startsWith('GRADIENT_')) {
      const stops = [];
      for (const st of Array.isArray(raw.gradientStops)
        ? raw.gradientStops
        : []) {
        if (!st || typeof st !== 'object') continue;
        const col = hex(st.color);
        const pos = num(st.position);
        stops.push(pos == null ? col : `${col} ${fmt(pos * 100)}%`);
      }
      const name = type.replace('GRADIENT_', '').toLowerCase();
      parts.push(`${name}-gradient(${stops.join(' -> ')})`);
    } else if (type) {
      parts.push(type);
    }
  }
  return parts.length ? parts.join(', ') : '-';
}

function colorListSummary(strokes) {
  const parts = [];
  for (const raw of strokes || []) {
    if (!raw || typeof raw !== 'object') continue;
    const type = raw.type ? String(raw.type) : '';
    if (type === 'SOLID') parts.push(solidToken(raw));
    else if (type.startsWith('GRADIENT_')) parts.push(type.toLowerCase());
    else if (type) parts.push(type);
  }
  return parts.length ? parts.join(', ') : '-';
}

function effectSummary(raw) {
  if (!raw || typeof raw !== 'object') return '-';
  const type = raw.type ? String(raw.type) : 'EFFECT';
  const parts = [];
  if (raw.visible === false) parts.push('hidden');
  parts.push(type);
  parts.push(hex(raw.color));
  const off = raw.offset && typeof raw.offset === 'object' ? raw.offset : {};
  parts.push(`offset ${fmt(off.x ?? 0)},${fmt(off.y ?? 0)}`);
  parts.push(`blur ${fmt(raw.radius ?? 0)}`);
  const spread = num(raw.spread) ?? 0;
  if (spread !== 0) parts.push(`spread ${fmt(spread)}`);
  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Design token collection + Markdown spec builder
// ---------------------------------------------------------------------------

function createTokens() {
  return {
    fills: new Map(),
    strokes: new Map(),
    radii: new Map(),
    effects: new Map(),
    types: new Map(),
  };
}

function addColorToken(map, key, nodeName) {
  let t = map.get(key);
  if (!t) {
    t = { count: 0, users: new Set() };
    map.set(key, t);
  }
  t.count++;
  if (t.users.size < 4) t.users.add(shortText(nodeName, 24));
}

function collectFillTokens(fills, nodeName, tokens) {
  for (const raw of fills || []) {
    if (!raw || typeof raw !== 'object') continue;
    const type = raw.type ? String(raw.type) : '';
    if (type === 'SOLID') {
      addColorToken(tokens.fills, solidToken(raw), nodeName);
    } else if (type.startsWith('GRADIENT_')) {
      for (const st of Array.isArray(raw.gradientStops)
        ? raw.gradientStops
        : []) {
        if (!st || typeof st !== 'object') continue;
        if (!st.color || typeof st.color !== 'object') continue;
        const alpha = Math.min(1, Math.max(0, num(st.color.a) ?? 1));
        addColorToken(
          tokens.fills,
          `${hex(st.color)}${alphaSuffix(alpha)}`,
          nodeName,
        );
      }
    }
  }
}

function collectStrokeTokens(strokes, nodeName, tokens) {
  for (const raw of strokes || []) {
    if (!raw || typeof raw !== 'object') continue;
    if (String(raw.type ?? '') === 'SOLID') {
      addColorToken(tokens.strokes, solidToken(raw), nodeName);
    }
  }
}

function addTypeToken(tokens, t) {
  const key = `${t.family}|${t.weight}|${t.size}|${t.lineHeight}|${t.letterSpacing}|${t.color}`;
  let entry = tokens.types.get(key);
  if (!entry) {
    entry = {
      family: t.family,
      weight: t.weight,
      size: t.size,
      lineHeight: t.lineHeight,
      letterSpacing: t.letterSpacing,
      color: t.color,
      count: 0,
      samples: [],
    };
    tokens.types.set(key, entry);
  }
  entry.count++;
  if (
    t.sample &&
    entry.samples.length < 2 &&
    !entry.samples.includes(t.sample)
  ) {
    entry.samples.push(t.sample);
  }
}

function indexRanges(sortedIndices) {
  if (!sortedIndices.length) return [];
  const ranges = [];
  let start = sortedIndices[0];
  let prev = sortedIndices[0];
  for (let i = 1; i < sortedIndices.length; i++) {
    const v = sortedIndices[i];
    if (v === prev + 1) {
      prev = v;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = v;
      prev = v;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges;
}

function charsAt(indices, chars) {
  if (!chars || !indices.length) return '';
  let out = '';
  let prev = -1;
  for (const i of indices) {
    if (i < 0 || i >= chars.length) continue;
    if (prev >= 0 && i !== prev + 1) out += '...';
    out += chars[i];
    prev = i;
  }
  return out;
}

function childrenOf(node) {
  if (!Array.isArray(node?.children)) return [];
  return node.children.filter((c) => c && typeof c === 'object');
}

function tokensMarkdown(tokens) {
  const out = [];
  const colorTable = (map, title) => {
    if (!map.size) return;
    out.push(`### ${title}`);
    out.push('');
    out.push('| Color | Uses | Used by (sample) |');
    out.push('| --- | --- | --- |');
    const keys = [...map.keys()].sort(
      (a, b) => map.get(b).count - map.get(a).count,
    );
    for (const k of keys) {
      const t = map.get(k);
      out.push(`| \`${k}\` | ${t.count} | ${mdCell([...t.users].join(', '))} |`);
    }
    out.push('');
  };
  colorTable(tokens.fills, 'Colors (fills)');
  colorTable(tokens.strokes, 'Colors (strokes)');
  if (tokens.types.size) {
    out.push('### Typography');
    out.push('');
    out.push(
      '| Font | Weight | Size | Line height | Letter spacing | Color | Sample |',
    );
    out.push('| --- | --- | --- | --- | --- | --- | --- |');
    const keys = [...tokens.types.keys()].sort(
      (a, b) =>
        (num(tokens.types.get(a).size) ?? 0) -
        (num(tokens.types.get(b).size) ?? 0),
    );
    for (const k of keys) {
      const t = tokens.types.get(k);
      const sample = t.samples.map((s) => `"${s}"`).join(' / ');
      out.push(
        `| ${t.family} | ${t.weight} | ${t.size} | ${t.lineHeight} | ${t.letterSpacing || '-'} | ${t.color} | ${mdCell(sample)} |`,
      );
    }
    out.push('');
  }
  if (tokens.radii.size) {
    out.push('### Corner radii');
    out.push('');
    const sorted = [...tokens.radii.keys()].sort(
      (a, b) => (Number.parseFloat(a) || 0) - (Number.parseFloat(b) || 0),
    );
    out.push(sorted.map((r) => `\`${r}px\` x${tokens.radii.get(r)}`).join(', '));
    out.push('');
  }
  if (tokens.effects.size) {
    out.push('### Effects');
    out.push('');
    const keys = [...tokens.effects.keys()].sort(
      (a, b) => tokens.effects.get(b) - tokens.effects.get(a),
    );
    for (const k of keys) {
      out.push(`- \`${k}\` x${tokens.effects.get(k)}`);
    }
    out.push('');
  }
  return out;
}

function walkSpec(node, depth, tokens, lines) {
  const type = String(node.type ?? 'UNKNOWN');
  const id = String(node.id ?? '');
  const rawName = String(node.name ?? type).replace(/\n/g, ' ');
  let line = `${'  '.repeat(depth)}- **${rawName}** \`${type}\` \`${id}\``;
  const b = node.absoluteBoundingBox;
  if (b && typeof b === 'object') {
    line += ` - x ${fmt(b.x)}, y ${fmt(b.y)} - ${fmt(b.width)}x${fmt(b.height)}`;
  }
  if (node.visible === false) line += ' - hidden';
  const opacity = num(node.opacity);
  if (opacity != null && opacity !== 1) line += ` - opacity ${fmt(opacity)}`;
  const layout = node.layoutMode;
  if (typeof layout === 'string' && layout !== 'NONE') {
    line += ` - AL ${layout.toLowerCase()}`;
    const pl = num(node.paddingLeft) ?? 0;
    const pr = num(node.paddingRight) ?? 0;
    const pt = num(node.paddingTop) ?? 0;
    const pb = num(node.paddingBottom) ?? 0;
    if (pl !== 0 || pr !== 0 || pt !== 0 || pb !== 0) {
      line += ` pad L${fmt(pl)} R${fmt(pr)} T${fmt(pt)} B${fmt(pb)}`;
    }
    const gap = num(node.itemSpacing);
    if (gap != null && gap !== 0) line += ` gap ${fmt(gap)}`;
    const crossGap = num(node.counterAxisSpacing);
    if (crossGap != null && crossGap !== 0) {
      line += ` crossGap ${fmt(crossGap)}`;
    }
  }
  if (Array.isArray(node.fills) && node.fills.length) {
    line += ` - fill ${fillsSummary(node.fills)}`;
    collectFillTokens(node.fills, rawName, tokens);
  }
  if (Array.isArray(node.strokes) && node.strokes.length) {
    const weight = fmt(node.strokeWeight ?? 1);
    const align = node.strokeAlign ? String(node.strokeAlign).toLowerCase() : null;
    let s = ` - stroke ${colorListSummary(node.strokes)} ${weight}px${align ? ` ${align}` : ''}`;
    if (Array.isArray(node.strokeDashes) && node.strokeDashes.length) {
      s += ` dash ${node.strokeDashes.map(fmt).join(' ')}`;
    }
    line += s;
    collectStrokeTokens(node.strokes, rawName, tokens);
  }
  const radius = num(node.cornerRadius);
  if (radius != null && radius !== 0) {
    line += ` - radius ${fmt(radius)}`;
    const key = fmt(radius);
    tokens.radii.set(key, (tokens.radii.get(key) || 0) + 1);
  } else if (
    Array.isArray(node.rectangleCornerRadii) &&
    node.rectangleCornerRadii.length === 4 &&
    node.rectangleCornerRadii.some((r) => (num(r) ?? 0) !== 0)
  ) {
    line += ` - radius ${node.rectangleCornerRadii.map(fmt).join('/')} (TL/TR/BR/BL)`;
  }
  if (Array.isArray(node.effects) && node.effects.length) {
    const parts = [];
    for (const e of node.effects) {
      const s = effectSummary(e);
      if (s !== '-') {
        parts.push(s);
        tokens.effects.set(s, (tokens.effects.get(s) || 0) + 1);
      }
    }
    if (parts.length) line += ` - effects ${parts.join('; ')}`;
  }
  if (type === 'TEXT') line = appendTextInfo(line, node, tokens);
  lines.push(line);
  for (const child of childrenOf(node)) {
    walkSpec(child, depth + 1, tokens, lines);
  }
}

function appendTextInfo(initialLine, node, tokens) {
  const holder = { value: initialLine };
  const chars = String(node.characters ?? '');
  const style =
    node.style && typeof node.style === 'object' ? node.style : {};
  const fam = style.fontFamily != null ? String(style.fontFamily) : '?';
  const weight = style.fontWeight != null ? String(style.fontWeight) : '?';
  const size = fmt(style.fontSize);
  const lh = fmt(style.lineHeightPx);
  const ls = num(style.letterSpacing) ?? 0;
  const align = style.textAlignHorizontal
    ? String(style.textAlignHorizontal).toLowerCase()
    : null;
  const textCase = style.textCase ? String(style.textCase) : null;
  const fills = Array.isArray(node.fills)
    ? node.fills
    : Array.isArray(style.fills)
      ? style.fills
      : null;
  const colorSummary = fills ? fillsSummary(fills) : '-';
  holder.value += ` - text "${escapeText(chars)}"`;
  holder.value += ` - font ${fam} ${weight} ${size}px/${lh} px`;
  if (ls !== 0) holder.value += ` ls ${fmt(ls)}`;
  holder.value += ` color ${colorSummary}`;
  if (align && align !== 'left') holder.value += ` align ${align}`;
  if (textCase && textCase !== 'ORIGINAL') {
    holder.value += ` case ${textCase.toLowerCase()}`;
  }
  addTypeToken(tokens, {
    family: fam,
    weight,
    size,
    lineHeight: lh,
    letterSpacing: ls === 0 ? '' : fmt(ls),
    color: colorSummary,
    sample: shortText(chars, 40),
  });
  const overrides = node.characterStyleOverrides;
  const table = node.styleOverrideTable;
  if (Array.isArray(overrides) && table && typeof table === 'object') {
    const groups = new Map();
    for (let i = 0; i < overrides.length; i++) {
      const k = overrides[i] == null ? '0' : String(overrides[i]);
      if (k === '0' || !k) continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(i);
    }
    const parts = [];
    for (const [key, indices] of groups) {
      const ov = table[key];
      if (!ov || typeof ov !== 'object') continue;
      const desc = [];
      if (ov.fontFamily != null) desc.push(`font ${ov.fontFamily}`);
      if (ov.fontWeight != null) desc.push(`weight ${ov.fontWeight}`);
      if (ov.fontSize != null) desc.push(`size ${fmt(ov.fontSize)}px`);
      if (Array.isArray(ov.fills)) desc.push(`color ${fillsSummary(ov.fills)}`);
      const ranges = indexRanges(indices).join(', ');
      const snippet = escapeText(charsAt(indices, chars));
      parts.push(
        `"${snippet}" [chars ${ranges}] ${desc.length ? desc.join(' ') : 'style override'}`,
      );
    }
    if (parts.length) holder.value += ` - overrides ${parts.join('; ')}`;
  }
  return holder.value;
}

export function buildScreenSpec({ fileKey, fileName, nodeId, name, slug, node }) {
  const tokens = createTokens();
  const lines = [];
  walkSpec(node, 0, tokens, lines);
  const b = node.absoluteBoundingBox || {};
  const linkNode = nodeId.replace(/:/g, '-');
  const md = [
    `# ${name}`,
    '',
    `Distilled Figma spec for node \`${nodeId}\`. Use this document together with the screenshot to implement the UI pixel-for-pixel.`,
    '',
    `- **File:** ${fileName} (\`${fileKey}\`)`,
    `- **Node ID:** \`${nodeId}\``,
    `- **Frame size:** ${fmt(b.width)} x ${fmt(b.height)} px`,
    `- **Figma link:** https://www.figma.com/design/${fileKey}/?node-id=${linkNode}`,
    `- **Screenshot:** \`screens/${slug}.png\``,
    '',
    '## Design tokens',
    '',
    ...tokensMarkdown(tokens),
    '## Layout tree',
    '',
    'Coordinates are absolute within the frame (px). Format: position x,y - size WxH, then fills/strokes/radius/effects and text style. `AL` = auto-layout direction with padding L/R/T/B and gap.',
    '',
    ...lines,
    '',
  ].join('\n');
  return {
    md,
    specHash: hashText(md),
    width: num(b.width),
    height: num(b.height),
  };
}

// ---------------------------------------------------------------------------
// Sync storage / ingest
// ---------------------------------------------------------------------------

function resolveProjectDir(cwd, config, fileKey) {
  return projectDir(cwd, fileKey, config);
}

function loadSync(cwd, config, fileKey) {
  const file = path.join(projectDir(cwd, fileKey, config), '.sync.json');
  const parsed = readJson(file);
  return parsed && typeof parsed === 'object' ? parsed : null;
}

function emptySync(fileKey) {
  return {
    fileKey,
    fileName: '',
    version: null,
    lastModified: null,
    updatedAt: null,
    screens: {},
  };
}

function saveSync(cwd, config, fileKey, sync) {
  const file = path.join(projectDir(cwd, fileKey, config), '.sync.json');
  writeJson(file, sync);
}

function allocateSlug(sync, nodeId, name) {
  const screens = sync.screens && typeof sync.screens === 'object' ? sync.screens : {};
  const existing = screens[nodeId];
  if (existing && typeof existing === 'object' && existing.slug) {
    return String(existing.slug);
  }
  const used = new Set();
  for (const [id, entry] of Object.entries(screens)) {
    if (id !== nodeId && entry && entry.slug) used.add(String(entry.slug));
  }
  const base = slugify(name);
  const nodeSafe = nodeId.replace(/:/g, '-');
  let candidate = base || `screen-${nodeSafe}`;
  if (used.has(candidate)) {
    candidate = base ? `${base}-${nodeSafe}` : `screen-${nodeSafe}`;
  }
  let i = 2;
  while (used.has(candidate)) {
    candidate = `${base || 'screen'}-${nodeSafe}-${i++}`;
  }
  return candidate;
}

function maxOrder(screens) {
  let max = -1;
  for (const entry of Object.values(screens || {})) {
    if (entry && typeof entry === 'object') {
      const o = num(entry.order);
      if (o != null && Math.trunc(o) > max) max = Math.trunc(o);
    }
  }
  return max;
}

function intOr(v, fallback) {
  const n = num(v);
  return n != null ? Math.trunc(n) : fallback;
}

async function exportPngs(token, cwd, config, fileKey, items, report) {
  if (!items.length) return;
  if (!token) {
    report.imageWarnings.push(
      'screenshot export skipped (offline mode - no Figma API call made)',
    );
    return;
  }
  const ids = items.map((i) => i.nodeId);
  let data;
  try {
    data = await apiGet(token, `/images/${fileKey}`, {
      ids: ids.join(','),
      format: 'png',
      scale: '1',
    });
  } catch (e) {
    if (e instanceof CliError) {
      report.imageWarnings.push(`screenshot export failed: ${e.message}`);
      return;
    }
    throw e;
  }
  if (data.err) report.imageWarnings.push(`Figma image export reported: ${data.err}`);
  const images = data.images;
  if (!images || typeof images !== 'object') {
    report.imageWarnings.push('Figma image export returned no images map.');
    return;
  }
  const screensDir = path.join(projectDir(cwd, fileKey, config), 'screens');
  ensureDir(screensDir);
  for (const item of items) {
    const url = images[item.nodeId];
    if (typeof url !== 'string' || !url) {
      report.imageWarnings.push(`no screenshot returned for ${item.nodeId}`);
      continue;
    }
    try {
      const res = await httpGet(url);
      if (res.status === 200 && res.bytes.length) {
        fs.writeFileSync(path.join(screensDir, `${item.slug}.png`), res.bytes);
      } else {
        report.imageWarnings.push(
          `could not download screenshot for ${item.nodeId} (HTTP ${res.status})`,
        );
      }
    } catch (e) {
      report.imageWarnings.push(
        `screenshot download failed for ${item.nodeId}: ${e.message}`,
      );
    }
  }
}

async function persistScreens({
  token,
  cwd,
  config,
  fileKey,
  fileName,
  version,
  lastModified,
  nodes,
  bulkOrder,
  pruneMissing,
}) {
  const sync = loadSync(cwd, config, fileKey) || emptySync(fileKey);
  const oldScreens =
    sync.screens && typeof sync.screens === 'object' ? sync.screens : {};
  const projDir = projectDir(cwd, fileKey, config);
  const screensDir = path.join(projDir, 'screens');
  ensureDir(screensDir);
  const report = {
    fileKey,
    fileName,
    scope: bulkOrder ? 'file' : 'node',
    added: [],
    updated: [],
    unchanged: [],
    removed: [],
    imageWarnings: [],
  };
  const newScreens = {};
  const toExport = [];
  let nextOrder = maxOrder(oldScreens) + 1;
  let index = 0;

  for (const node of nodes) {
    const nodeId = String(node.id ?? '');
    if (!nodeId) continue;
    const rawName = String(node.name ?? 'Screen').trim();
    const name = rawName || 'Screen';
    const slug = allocateSlug(sync, nodeId, name);
    const spec = buildScreenSpec({
      fileKey,
      fileName,
      nodeId,
      name,
      slug,
      node,
    });
    const specHash = spec.specHash;
    const prev = oldScreens[nodeId] && typeof oldScreens[nodeId] === 'object'
      ? oldScreens[nodeId]
      : {};
    const prevHash = prev.specHash != null ? String(prev.specHash) : null;
    const changed = prevHash !== specHash;
    const mdRel = `screens/${slug}.md`;
    const pngRel = `screens/${slug}.png`;
    const order = bulkOrder
      ? index
      : prev.order != null
        ? intOr(prev.order, nextOrder)
        : nextOrder++;
    index++;

    const entry = {
      name,
      slug,
      order,
      md: mdRel,
      png: pngRel,
      width: spec.width,
      height: spec.height,
      specHash,
      fetchedAt:
        changed || Object.keys(prev).length === 0
          ? nowIso()
          : prev.fetchedAt || nowIso(),
      implementedHash: prev.implementedHash ?? null,
      implementedAt: prev.implementedAt ?? null,
    };

    const change = {
      nodeId,
      name,
      mdPath: relPosix(cwd, path.join(projDir, mdRel)),
      pngPath: relPosix(cwd, path.join(projDir, pngRel)),
      width: spec.width,
      height: spec.height,
      sizeLabel: `${fmt(spec.width)}x${fmt(spec.height)}`,
    };

    if (changed || !fs.existsSync(path.join(screensDir, `${slug}.md`))) {
      fs.writeFileSync(path.join(screensDir, `${slug}.md`), spec.md);
      if (Object.keys(prev).length === 0) report.added.push(change);
      else report.updated.push(change);
      toExport.push({ nodeId, slug });
    } else {
      report.unchanged.push(change);
      if (!fs.existsSync(path.join(screensDir, `${slug}.png`))) {
        toExport.push({ nodeId, slug });
      }
    }
    newScreens[nodeId] = entry;
  }

  if (pruneMissing) {
    for (const [id, old] of Object.entries(oldScreens)) {
      if (newScreens[id]) continue;
      if (old && typeof old === 'object') {
        if (old.md) {
          const f = path.join(projDir, old.md);
          if (fs.existsSync(f)) fs.unlinkSync(f);
        }
        if (old.png) {
          const f = path.join(projDir, old.png);
          if (fs.existsSync(f)) fs.unlinkSync(f);
        }
        report.removed.push(String(old.name ?? id));
      }
    }
  } else {
    for (const [id, old] of Object.entries(oldScreens)) {
      if (!newScreens[id]) newScreens[id] = old;
    }
  }

  await exportPngs(token, cwd, config, fileKey, toExport, report);

  sync.fileKey = fileKey;
  sync.fileName = fileName;
  sync.version = version;
  sync.lastModified = lastModified;
  sync.updatedAt = nowIso();
  sync.screens = newScreens;
  saveSync(cwd, config, fileKey, sync);
  writeIndex(cwd, config, fileKey, sync);
  return report;
}

function writeIndex(cwd, config, fileKey, sync) {
  const screens =
    sync.screens && typeof sync.screens === 'object' ? sync.screens : {};
  const entries = Object.entries(screens)
    .filter(([, v]) => v && typeof v === 'object')
    .sort((a, b) => {
      const d = intOr(a[1].order, 0) - intOr(b[1].order, 0);
      return d !== 0 ? d : a[0].localeCompare(b[0]);
    });
  const lines = [
    `# Figma Design Index - ${sync.fileName || ''}`,
    '',
    `- **File key:** \`${fileKey}\``,
    `- **Figma file:** https://www.figma.com/design/${fileKey}`,
    `- **Figma last modified:** ${sync.lastModified ?? 'unknown'}`,
    `- **Version:** ${sync.version ?? 'unknown'}`,
    `- **Synced:** ${sync.updatedAt ?? 'unknown'}`,
    `- **Screens:** ${entries.length}`,
    '',
    '| # | Screen | Node ID | Size | Spec | Screenshot | Status |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  let i = 1;
  for (const [id, v] of entries) {
    const implemented =
      v.implementedHash != null && v.implementedHash === v.specHash;
    const state = implemented
      ? 'implemented'
      : v.implementedHash == null
        ? 'not implemented'
        : 'outdated';
    lines.push(
      `| ${i++} | ${mdCell(v.name ?? '')} | \`${id}\` | ${fmt(v.width)}x${fmt(v.height)} | [spec](${v.md ?? ''}) | \`${v.png ?? ''}\` | ${state} |`,
    );
  }
  lines.push('');
  fs.writeFileSync(
    path.join(projectDir(cwd, fileKey, config), 'INDEX.md'),
    lines.join('\n'),
  );
}

function writeRawCache(cwd, config, fileKey, name, data) {
  try {
    const dir = path.join(projectDir(cwd, fileKey, config), '.cache');
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  } catch {
    // best-effort cache only
  }
}

function screenNodesFromNodeDoc(doc) {
  const type = String(doc.type ?? '');
  if (type === 'CANVAS' || type === 'SECTION') {
    const frames = childrenOf(doc).filter((c) =>
      ['FRAME', 'COMPONENT', 'COMPONENT_SET'].includes(String(c.type)),
    );
    if (frames.length) return frames;
  }
  return [doc];
}

function screenNodesFromFileDoc(doc) {
  const result = [];
  const pages = childrenOf(doc);
  for (const page of pages) {
    for (const child of childrenOf(page)) {
      if (['FRAME', 'COMPONENT', 'COMPONENT_SET'].includes(String(child.type))) {
        result.push(child);
      } else if (child.type === 'SECTION') {
        for (const sub of childrenOf(child)) {
          if (['FRAME', 'COMPONENT', 'COMPONENT_SET'].includes(String(sub.type))) {
            result.push(sub);
          }
        }
      }
    }
  }
  if (!result.length && pages.length) {
    for (const page of pages) {
      if (childrenOf(page).length) result.push(page);
    }
  }
  return result;
}

async function ingestFilePayload(token, cwd, config, fileKey, data, { writeCache = false } = {}) {
  const fileName = String(data.name ?? fileKey);
  const doc = data.document && typeof data.document === 'object' ? data.document : {};
  const screens = screenNodesFromFileDoc(doc);
  if (!screens.length) {
    throw new CliError(`No frames/screens found in Figma file "${fileKey}".`);
  }
  if (writeCache) writeRawCache(cwd, config, fileKey, 'file.json', data);
  return persistScreens({
    token,
    cwd,
    config,
    fileKey,
    fileName,
    version: data.version ?? null,
    lastModified: data.lastModified ?? null,
    nodes: screens,
    bulkOrder: true,
    pruneMissing: true,
  });
}

async function ingestNodePayload(token, cwd, config, fileKey, nodeId, data, { writeCache = false } = {}) {
  const fileName = String(data.name ?? fileKey);
  const nodesRaw = data.nodes;
  if (!nodesRaw || typeof nodesRaw !== 'object') {
    throw new CliError(`Figma returned no node data for "${nodeId}".`);
  }
  let doc = null;
  const exact = nodesRaw[nodeId];
  if (exact && typeof exact === 'object' && exact.document && typeof exact.document === 'object') {
    doc = exact.document;
  } else {
    for (const [key, value] of Object.entries(nodesRaw)) {
      if (key.toLowerCase() === nodeId.toLowerCase() && value && value.document) {
        doc = value.document;
        break;
      }
    }
    if (!doc) {
      for (const value of Object.values(nodesRaw)) {
        if (value && value.document && typeof value.document === 'object') {
          doc = value.document;
          break;
        }
      }
    }
  }
  if (!doc) {
    throw new CliError(
      `Node "${nodeId}" was not found in Figma file "${fileKey}". Check the link.`,
    );
  }
  const screens = screenNodesFromNodeDoc(doc);
  if (writeCache) {
    writeRawCache(cwd, config, fileKey, `node-${nodeId.replace(/:/g, '-')}.json`, data);
  }
  return persistScreens({
    token,
    cwd,
    config,
    fileKey,
    fileName,
    version: data.version ?? null,
    lastModified: data.lastModified ?? null,
    nodes: screens,
    bulkOrder: false,
    pruneMissing: false,
  });
}

async function syncFile(token, cwd, config, fileKey) {
  const data = await apiGet(token, `/files/${fileKey}`);
  return ingestFilePayload(token, cwd, config, fileKey, data, { writeCache: true });
}

async function syncNode(token, cwd, config, fileKey, nodeId) {
  const data = await apiGet(token, `/files/${fileKey}/nodes`, { ids: nodeId });
  return ingestNodePayload(token, cwd, config, fileKey, nodeId, data, {
    writeCache: true,
  });
}

function printIngestReport(report) {
  const label = report.scope === 'file' ? 'file' : 'screen';
  console.log(
    `Figma ${label} "${report.fileName}" (${report.fileKey}) synced: ` +
      `${report.added.length} added, ${report.updated.length} updated, ` +
      `${report.unchanged.length} unchanged, ${report.removed.length} removed.`,
  );
  const printGroup = (title, items) => {
    if (!items.length) return;
    console.log(`${title}:`);
    for (const c of items) {
      console.log(`  - ${c.name} (${c.nodeId}, ${c.sizeLabel})`);
      console.log(`      spec: ${c.mdPath}`);
      console.log(`      png:  ${c.pngPath}`);
    }
  };
  printGroup('Added', report.added);
  printGroup('Updated', report.updated);
  printGroup('Unchanged', report.unchanged);
  if (report.removed.length) {
    console.log(`Removed: ${report.removed.join(', ')}`);
  }
  for (const w of report.imageWarnings) {
    console.error(`Warning: ${w}`);
  }
}

// ---------------------------------------------------------------------------
// Projects helpers (list / status / mark / update)
// ---------------------------------------------------------------------------

function allProjects(cwd, config) {
  const root = path.resolve(cwd, outputDirOf(config));
  if (!fs.existsSync(root)) return [];
  const result = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);
    const syncFile = path.join(dir, '.sync.json');
    if (!fs.existsSync(syncFile)) continue;
    const sync = readJson(syncFile);
    if (!sync || typeof sync !== 'object') continue;
    result.push({ dir, dirRel: relPosix(cwd, dir), fileKey: String(sync.fileKey ?? entry.name), sync });
  }
  result.sort((a, b) => {
    const c = String(a.sync.fileName || '').localeCompare(String(b.sync.fileName || ''));
    return c !== 0 ? c : a.fileKey.localeCompare(b.fileKey);
  });
  return result;
}

function saveProjectSync(project) {
  writeJson(path.join(project.dir, '.sync.json'), project.sync);
}

function findScreens(cwd, config, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const exact = [];
  const partial = [];
  for (const project of allProjects(cwd, config)) {
    for (const [nodeId, raw] of Object.entries(project.sync.screens || {})) {
      if (!raw || typeof raw !== 'object') continue;
      const name = String(raw.name || '').toLowerCase();
      const slug = String(raw.slug || '').toLowerCase();
      const match = { project, nodeId, entry: raw };
      if (nodeId.toLowerCase() === q || slug === q || name === q) exact.push(match);
      else if (name.includes(q) || slug.includes(q)) partial.push(match);
    }
  }
  return exact.length ? exact : partial;
}

function projectFilesMissing(project) {
  for (const raw of Object.values(project.sync.screens || {})) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.md && !fs.existsSync(path.join(project.dir, raw.md))) return true;
    if (raw.png && !fs.existsSync(path.join(project.dir, raw.png))) return true;
  }
  return false;
}

function screenState(entry) {
  if (entry.implementedHash != null && entry.implementedHash === entry.specHash) {
    return 'implemented';
  }
  return entry.implementedHash == null ? 'not implemented' : 'outdated';
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function usage() {
  console.log(`cirta-design-figma CLI v${VERSION}`);
  console.log('');
  console.log('Usage: node scripts/figma.mjs <command> [args]');
  console.log('');
  console.log('Commands:');
  console.log('  login <token> [--project]   Connect to Figma (verifies + stores token, downloads nothing)');
  console.log('  verify                      Show the connected Figma user');
  console.log('  fetch <link>                Download from a Figma link (file link = whole file, node link = one screen)');
  console.log('  update [link|screen]        Refresh saved specs from Figma (whole file or one screen)');
  console.log('  list                        List saved screens with spec and screenshot paths');
  console.log('  status                      Show screens not implemented / outdated');
  console.log('  mark <screen>               Mark a screen implemented for its current spec');
  console.log('  init [--stack <stack>]      Create design.config.json + .gitignore entries');
  console.log('  skills scan [--json]        Discover skills in this project + registered skills');
  console.log('  skills add <path>           Register a skill by path (folder with SKILL.md or .md file)');
  console.log('  skills add --name N --text-file F  Save pasted skill text and register it');
  console.log('  skills remove <name>        Remove a registered skill');
  console.log('  logout                      Remove the stored token (design docs are kept)');
  console.log('');
  console.log('Fetch flags: --raw <fixture.json>  --image <file.png>  --svg');
}

async function cmdLogin(args) {
  const projectFlag = args.includes('--project');
  const positional = args.filter((a) => !a.startsWith('--'));
  let token = positional[0] ? positional[0].trim() : '';
  if (!token) {
    if (!process.stdin.isTTY) {
      token = fs.readFileSync(0, 'utf8').trim();
    } else {
      process.stdout.write('Paste your Figma access token: ');
      token = (await new Promise((resolve) => {
        process.stdin.once('data', (d) => resolve(String(d)));
      })).trim();
    }
  }
  if (!token) throw new CliError('No token provided.');
  const me = await fetchMe(token);
  saveGlobalToken(token);
  const cwd = process.cwd();
  const updated = [];
  if (projectFlag) {
    saveProjectToken(cwd, token);
    updated.push(PROJECT_TOKEN_FILE);
  } else {
    for (const name of [PROJECT_TOKEN_FILE, LEGACY_TOKEN_FILE]) {
      if (fs.existsSync(path.resolve(cwd, name))) {
        saveProjectToken(cwd, token);
        updated.push(name);
      }
    }
  }
  console.log(
    `Connected to Figma as ${me.handle ?? 'unknown'} (${me.email ?? 'no email'}).`,
  );
  console.log(`Token stored in ${globalTokenFile()}.`);
  if (updated.length) {
    console.log(`Updated project token file: ${updated.join(', ')}.`);
  }
  console.log(
    'Next: run /fetch-figma with a Figma link (file link = whole file, screen link with ?node-id=... = one screen).',
  );
}

async function cmdVerify() {
  const cwd = process.cwd();
  const token = resolveToken(cwd);
  if (!token) {
    throw new CliError('Not connected to Figma. Run /connect-figma first.');
  }
  const me = await fetchMe(token);
  console.log(
    `Connected to Figma as ${me.handle ?? 'unknown'} (${me.email ?? 'no email'}).`,
  );
}

function cmdLogout() {
  const cwd = process.cwd();
  const removed = [];
  for (const f of [
    globalTokenFile(),
    path.resolve(cwd, PROJECT_TOKEN_FILE),
    path.resolve(cwd, LEGACY_TOKEN_FILE),
  ]) {
    if (fs.existsSync(f)) {
      fs.unlinkSync(f);
      removed.push(f);
    }
  }
  if (removed.length) {
    console.log('Signed out of Figma. Removed stored token(s):');
    for (const f of removed) console.log(`  - ${f}`);
  } else {
    console.log('Not connected to Figma (no stored token found).');
  }
  console.log('Design specs and screenshots were kept.');
}

async function cmdFetch(args) {
  let rawPath = null;
  let imagePath = null;
  let exportSvg = false;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--raw' && i + 1 < args.length) rawPath = args[++i];
    else if (a === '--image' && i + 1 < args.length) imagePath = args[++i];
    else if (a === '--svg') exportSvg = true;
    else positional.push(a);
  }
  const link = positional.join(' ').trim();
  if (!link) {
    throw new CliError(
      'Usage: figma fetch <figma-file-or-screen-link>\nPaste a Figma link. A file link downloads the whole file; a screen link with ?node-id=... downloads only that screen.',
    );
  }
  const target = parseLink(link);
  if (!target) {
    throw new CliError(
      'Could not parse the Figma link. Expected a URL like https://www.figma.com/design/<key>/... (optionally with ?node-id=0-667).',
    );
  }
  const cwd = process.cwd();
  const { config } = ensureConfig(cwd, { quiet: true });
  let report;
  if (rawPath) {
    const rawFile = path.resolve(cwd, rawPath);
    if (!fs.existsSync(rawFile)) throw new CliError(`Raw JSON file not found: ${rawPath}`);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(rawFile, 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
      throw new CliError(`Invalid JSON in ${rawPath}: ${e.message}`);
    }
    if (!data || typeof data !== 'object') {
      throw new CliError(`Raw Figma JSON in "${rawPath}" is not an object.`);
    }
    report = target.nodeId
      ? await ingestNodePayload(null, cwd, config, target.fileKey, target.nodeId, data)
      : await ingestFilePayload(null, cwd, config, target.fileKey, data);
    if (imagePath) {
      const img = path.resolve(cwd, imagePath);
      if (!fs.existsSync(img)) throw new CliError(`Image file not found: ${imagePath}`);
      const sync = loadSync(cwd, config, target.fileKey);
      const ids = new Set(
        [...report.added, ...report.updated, ...report.unchanged].map((c) => c.nodeId),
      );
      const bytes = fs.readFileSync(img);
      for (const id of ids) {
        const entry = sync?.screens?.[id];
        if (!entry || !entry.png) continue;
        const dest = path.join(projectDir(cwd, target.fileKey, config), entry.png);
        ensureDir(path.dirname(dest));
        fs.writeFileSync(dest, bytes);
      }
      report.imageWarnings = report.imageWarnings.filter(
        (w) => !w.includes('offline mode'),
      );
    }
  } else {
    const token = requireToken(cwd);
    report = target.nodeId
      ? await syncNode(token, cwd, config, target.fileKey, target.nodeId)
      : await syncFile(token, cwd, config, target.fileKey);
    if (exportSvg) {
      const token2 = token;
      await exportSvgAssets(token2, cwd, config, target.fileKey, report);
    }
  }
  printIngestReport(report);
  console.log(
    `Index: ${toPosix(path.join(outputDirOf(config), target.fileKey, 'INDEX.md'))}`,
  );
}

async function exportSvgAssets(token, cwd, config, fileKey, report) {
  // Best-effort: export vector icons referenced by the freshly synced screens.
  const sync = loadSync(cwd, config, fileKey);
  if (!sync) return;
  const nodeIds = new Set([
    ...report.added.map((c) => c.nodeId),
    ...report.updated.map((c) => c.nodeId),
    ...report.unchanged.map((c) => c.nodeId),
  ]);
  if (!nodeIds.size) return;
  try {
    const dir = path.join(projectDir(cwd, fileKey, config), 'assets', 'svg');
    ensureDir(dir);
    const data = await apiGet(token, `/images/${fileKey}`, {
      ids: [...nodeIds].join(','),
      format: 'svg',
      scale: '1',
    });
    if (!data.images || typeof data.images !== 'object') return;
    for (const [id, url] of Object.entries(data.images)) {
      if (typeof url !== 'string' || !url) continue;
      const res = await httpGet(url);
      if (res.status === 200 && res.bytes.length) {
        fs.writeFileSync(path.join(dir, `${id.replace(/:/g, '-')}.svg`), res.bytes);
      }
    }
    console.log(
      `SVG assets exported to ${toPosix(path.join(outputDirOf(config), fileKey, 'assets', 'svg'))}`,
    );
  } catch (e) {
    report.imageWarnings.push(`SVG export failed: ${e.message}`);
  }
}

async function cmdUpdate(args) {
  const cwd = process.cwd();
  const config = loadConfig(cwd) || makeDefaultConfig(cwd);
  const input = args.join(' ').trim();
  const token = requireToken(cwd);
  let fileKey = null;
  let nodeId = null;

  if (input) {
    const target = parseLink(input);
    if (target) {
      fileKey = target.fileKey;
      nodeId = target.nodeId;
    } else {
      const matches = findScreens(cwd, config, input);
      if (!matches.length) {
        throw new CliError(
          `No saved screen matches "${input}". Run \`list\` to see saved screens, or pass a Figma link.`,
        );
      }
      if (matches.length > 1) {
        throw new CliError(
          `Multiple screens match "${input}": ${matches.map((m) => `${m.entry.name} (${m.nodeId})`).join(', ')}. Be more specific.`,
        );
      }
      fileKey = matches[0].project.fileKey;
      nodeId = matches[0].nodeId;
    }
  } else {
    const projects = allProjects(cwd, config);
    if (!projects.length) {
      throw new CliError(
        'No saved Figma design yet. Run /fetch-figma with a Figma link first.',
      );
    }
    if (projects.length > 1) {
      throw new CliError(
        `Multiple design files are saved: ${projects.map((p) => `${p.sync.fileName} (${p.fileKey})`).join(', ')}. Pass a link or screen name to scope the update.`,
      );
    }
    fileKey = projects[0].fileKey;
  }

  if (nodeId) {
    const before = loadSync(cwd, config, fileKey);
    const oldHash = before?.screens?.[nodeId]?.specHash ?? null;
    const had = !!(before?.screens && before.screens[nodeId]);
    const report = await syncNode(token, cwd, config, fileKey, nodeId);
    const after = loadSync(cwd, config, fileKey);
    const newHash = after?.screens?.[nodeId]?.specHash ?? null;
    const changed = !had || oldHash !== newHash;
    if (changed) {
      printIngestReport(report);
    } else {
      const name = after?.screens?.[nodeId]?.name ?? nodeId;
      console.log(`Up to date: ${name} (${nodeId}) - spec unchanged since last sync.`);
      for (const w of report.imageWarnings) console.error(`Warning: ${w}`);
    }
    return;
  }

  const local = loadSync(cwd, config, fileKey);
  let canSkip = false;
  let remoteLastModified = null;
  try {
    const meta = await apiGet(token, `/files/${fileKey}`, { depth: '1' });
    const remoteVersion = meta.version != null ? String(meta.version) : null;
    remoteLastModified = meta.lastModified != null ? String(meta.lastModified) : null;
    const localVersion = local?.version != null ? String(local.version) : null;
    const localLastModified =
      local?.lastModified != null ? String(local.lastModified) : null;
    const hasScreens =
      local && local.screens && Object.keys(local.screens).length > 0;
    if (
      local &&
      hasScreens &&
      localVersion &&
      localVersion === remoteVersion &&
      localLastModified &&
      localLastModified === remoteLastModified
    ) {
      const project = {
        dir: projectDir(cwd, fileKey, config),
        fileKey,
        sync: local,
      };
      if (!projectFilesMissing(project)) canSkip = true;
    }
  } catch (e) {
    if (e instanceof CliError && e.message.includes('rate limit')) throw e;
    // otherwise fall back to full sync
  }

  if (canSkip) {
    console.log(
      `Up to date: "${local.fileName ?? fileKey} (${fileKey})" - last modified ${remoteLastModified}, nothing changed in Figma.`,
    );
    return;
  }

  const report = await syncFile(token, cwd, config, fileKey);
  if (
    !report.added.length &&
    !report.updated.length &&
    !report.removed.length &&
    report.unchanged.length
  ) {
    console.log(
      `Refreshed "${report.fileName} (${fileKey})": version metadata changed but no screen specs changed (${report.unchanged.length} screens unchanged).`,
    );
    return;
  }
  printIngestReport(report);
}

async function cmdList() {
  const cwd = process.cwd();
  const config = loadConfig(cwd) || makeDefaultConfig(cwd);
  const projects = allProjects(cwd, config);
  if (!projects.length) {
    console.log('No saved Figma designs. Run /fetch-figma with a Figma link first.');
    return;
  }
  let n = 0;
  for (const project of projects) {
    const entries = Object.entries(project.sync.screens || {})
      .filter(([, v]) => v && typeof v === 'object')
      .sort((a, b) => {
        const d = intOr(a[1].order, 0) - intOr(b[1].order, 0);
        return d !== 0 ? d : a[0].localeCompare(b[0]);
      });
    console.log(
      `Design file: ${project.sync.fileName} (${project.fileKey}) - ${entries.length} screen(s)`,
    );
    for (const [id, v] of entries) {
      n++;
      const state = screenState(v);
      console.log(
        `  ${n}. ${v.name} — node ${id} — ${fmt(v.width)}x${fmt(v.height)} — [${state}]`,
      );
      console.log(`     spec: ${project.dirRel}/${v.md}`);
      console.log(`     png:  ${project.dirRel}/${v.png}`);
    }
  }
}

async function cmdStatus() {
  const cwd = process.cwd();
  const config = loadConfig(cwd) || makeDefaultConfig(cwd);
  const projects = allProjects(cwd, config);
  if (!projects.length) {
    console.log('No saved Figma designs yet. Run /fetch-figma with a Figma link first.');
    return;
  }
  const notImplemented = [];
  const outdated = [];
  let implemented = 0;
  for (const project of projects) {
    const entries = Object.entries(project.sync.screens || {})
      .filter(([, v]) => v && typeof v === 'object')
      .sort((a, b) => {
        const d = intOr(a[1].order, 0) - intOr(b[1].order, 0);
        return d !== 0 ? d : a[0].localeCompare(b[0]);
      });
    for (const [id, v] of entries) {
      const line = `  - ${v.name} (${id}) — file ${project.sync.fileName} (${project.fileKey}) — spec: ${project.dirRel}/${v.md}`;
      const state = screenState(v);
      if (state === 'outdated') outdated.push(line);
      else if (state === 'not implemented') notImplemented.push(line);
      else implemented++;
    }
  }
  if (outdated.length) {
    console.log('Outdated (spec changed since last implementation):');
    outdated.forEach((l) => console.log(l));
    console.log('');
  }
  if (notImplemented.length) {
    console.log('Not implemented:');
    notImplemented.forEach((l) => console.log(l));
    console.log('');
  }
  if (!outdated.length && !notImplemented.length) {
    console.log('All saved screens are implemented against their current specs.');
  } else {
    console.log(`Implemented and current: ${implemented} screen(s).`);
  }
}

async function cmdMark(args) {
  const query = args.join(' ').trim();
  if (!query) throw new CliError('Usage: figma mark <screen-name-or-node-id>');
  const cwd = process.cwd();
  const { config } = ensureConfig(cwd, { quiet: true });
  const matches = findScreens(cwd, config, query);
  if (!matches.length) {
    throw new CliError(`No saved screen matches "${query}". Run \`list\` to see saved screens.`);
  }
  if (matches.length > 1) {
    throw new CliError(
      `Multiple screens match "${query}": ${matches.map((m) => `${m.entry.name} (${m.nodeId})`).join(', ')}. Be more specific.`,
    );
  }
  const match = matches[0];
  const entry = match.entry;
  entry.implementedHash = entry.specHash;
  entry.implementedAt = nowIso();
  match.project.sync.screens[match.nodeId] = entry;
  saveProjectSync(match.project);
  writeIndex(cwd, config, match.project.fileKey, match.project.sync);
  console.log(
    `Marked implemented: ${entry.name} (${match.nodeId}) — spec ${entry.specHash} at ${entry.implementedAt}.`,
  );
}

async function cmdInit(args) {
  const cwd = process.cwd();
  let stack = null;
  let force = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--stack' && i + 1 < args.length) stack = args[++i];
    else if (args[i] === '--force') force = true;
  }
  const { config, created } = ensureConfig(cwd, { stack, force });
  console.log(`Config: ${CONFIG_FILE}`);
  console.log(`Stack: ${config.stack}`);
  console.log(`Design size: ${config.designSize.width}x${config.designSize.height}`);
  console.log(`Unit strategy: ${config.unitStrategy}`);
  console.log(`Output dir: ${outputDirOf(config)}`);
  console.log('.gitignore updated for .env.figma, .figma-token and raw cache.');
  if (!created) {
    console.log('Existing config kept (pass --force to regenerate).');
  }
  console.log('Next: /fetch-figma <link>');
}

function cmdSkillsScan(args) {
  const cwd = process.cwd();
  const config = loadConfig(cwd) || makeDefaultConfig(cwd);
  const skills = discoverSkills(cwd, config);
  if (args.includes('--json')) {
    console.log(
      JSON.stringify(
        skills.map((s) => ({
          name: s.name,
          description: s.description,
          source: s.source,
          path: s.path,
          relevant: s.relevant,
          willUse: s.willUse,
          inline: s.inline,
          exists: s.exists,
        })),
        null,
        2,
      ),
    );
    return;
  }
  if (!skills.length) {
    console.log('No skills found in standard folders or design.config.json.');
    return;
  }
  console.log(`Discovered ${skills.length} skill(s):`);
  let i = 1;
  for (const s of skills) {
    const tags = [s.source];
    if (s.source === 'added') tags.push('will use');
    else tags.push(s.relevant ? 'relevant' : 'context');
    console.log(`${i++}. ${s.name} [${tags.join(', ')}]`);
    if (s.description) console.log(`   ${s.description}`);
    console.log(`   path: ${s.path}${s.exists === false ? ' (missing)' : ''}`);
    if (s.willUse) console.log('   -> will be applied automatically');
  }
  console.log('');
  console.log('Add more skills with `/add-skill <path>` or `/add-skill` and paste the text.');
}

async function cmdSkills(args) {
  const sub = args[0] || 'scan';
  const rest = args.slice(1);
  const cwd = process.cwd();
  if (sub === 'scan' || sub === 'list') {
    cmdSkillsScan(rest);
    return;
  }
  if (sub === 'add') {
    let nameFlag = null;
    let textFile = null;
    let useStdin = false;
    const positional = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '--name' && i + 1 < rest.length) nameFlag = rest[++i];
      else if (a === '--text-file' && i + 1 < rest.length) textFile = rest[++i];
      else if (a === '--stdin') useStdin = true;
      else positional.push(a);
    }
    const { config } = ensureConfig(cwd, { quiet: true });
    if (!config.skills) config.skills = { autoDiscover: true, paths: [], additional: [] };
    if (!Array.isArray(config.skills.additional)) config.skills.additional = [];
    const dir = path.join(cwd, outputDirOf(config), 'skills');
    const saveConfigFile = () => writeJson(path.join(cwd, CONFIG_FILE), config);

    if (textFile || useStdin) {
      const text = textFile
        ? fs.readFileSync(path.resolve(cwd, textFile), 'utf8')
        : fs.readFileSync(0, 'utf8');
      if (!text.trim()) throw new CliError('Skill text is empty.');
      const parsed = parseSkillMd(text, nameFlag || 'skill');
      const name = (nameFlag || parsed.name || 'skill').trim();
      const slug = slugify(name) || 'skill';
      let content = text;
      if (!/^---\r?\n/.test(content)) {
        const desc = parsed.description || firstLineOf(text) || name;
        content = `---\nname: ${name}\ndescription: ${String(desc).replace(/\r?\n/g, ' ')}\n---\n\n${content.trim()}\n`;
      }
      ensureDir(dir);
      const file = path.join(dir, `${slug}.md`);
      fs.writeFileSync(file, content.endsWith('\n') ? content : `${content}\n`);
      const rel = toPosix(path.relative(cwd, file));
      config.skills.additional = config.skills.additional.filter(
        (e) => e && String(e.name).toLowerCase() !== name.toLowerCase() && String(e.path) !== rel,
      );
      config.skills.additional.push({ name, path: rel, inline: true });
      saveConfigFile();
      console.log(`Added skill "${name}" -> ${rel}`);
      return;
    }

    if (!positional.length) {
      throw new CliError(
        'Usage: skills add <path> [--name <name>]   OR   skills add --name <name> --text-file <file>',
      );
    }
    let abs = path.resolve(cwd, expandHome(positional.join(' ')));
    if (!fs.existsSync(abs)) throw new CliError(`Skill path not found: ${positional.join(' ')}`);
    if (fs.statSync(abs).isDirectory()) {
      const candidate = path.join(abs, 'SKILL.md');
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        abs = candidate;
      } else {
        throw new CliError(`No SKILL.md found in directory: ${positional.join(' ')}`);
      }
    }
    if (!fs.statSync(abs).isFile()) {
      throw new CliError(`Skill path is not a file: ${positional.join(' ')}`);
    }
    const parsed = parseSkillMd(
      fs.readFileSync(abs, 'utf8'),
      path.basename(path.dirname(abs)) || path.basename(abs, '.md'),
    );
    const name = (nameFlag || parsed.name || path.basename(abs, '.md')).trim();
    if (!name) throw new CliError('Could not determine a skill name. Pass --name <name>.');
    const stored = toPosix(portablePath(cwd, abs));
    config.skills.additional = config.skills.additional.filter(
      (e) =>
        e &&
        String(e.name).toLowerCase() !== name.toLowerCase() &&
        String(e.path) !== stored,
    );
    config.skills.additional.push({ name, path: stored });
    saveConfigFile();
    console.log(`Added skill "${name}" (${stored})`);
    return;
  }
  if (sub === 'remove') {
    const query = rest.join(' ').trim();
    if (!query) throw new CliError('Usage: skills remove <name-or-path>');
    const { config } = ensureConfig(cwd, { quiet: true });
    const list = config.skills?.additional || [];
    const q = query.toLowerCase();
    const index = list.findIndex(
      (e) =>
        e &&
        (String(e.name).toLowerCase() === q ||
          String(e.path).toLowerCase() === q ||
          String(e.path).toLowerCase() === q.replace(/\\/g, '/')),
    );
    if (index < 0) {
      throw new CliError(`No registered skill matches "${query}".`);
    }
    const [removed] = list.splice(index, 1);
    writeJson(path.join(cwd, CONFIG_FILE), config);
    console.log(`Removed skill "${removed.name}" (${removed.path}).`);
    return;
  }
  throw new CliError(`Unknown skills subcommand "${sub}". Use scan, add, or remove.`);
}

function firstLineOf(text) {
  const line = String(text)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find((s) => s && !s.startsWith('#') && !s.startsWith('---'));
  return line ? shortText(line, 120) : '';
}

export async function main(argv) {
  if (!argv.length || argv[0] === '--help' || argv[0] === '-h') {
    usage();
    return;
  }
  if (argv[0] === '--version' || argv[0] === '-v') {
    console.log(VERSION);
    return;
  }
  const cmd = argv[0];
  const rest = argv.slice(1);
  try {
    switch (cmd) {
      case 'login':
        await cmdLogin(rest);
        break;
      case 'verify':
        await cmdVerify();
        break;
      case 'logout':
        cmdLogout();
        break;
      case 'fetch':
        await cmdFetch(rest);
        break;
      case 'update':
        await cmdUpdate(rest);
        break;
      case 'list':
        await cmdList();
        break;
      case 'status':
        await cmdStatus();
        break;
      case 'mark':
        await cmdMark(rest);
        break;
      case 'init':
        await cmdInit(rest);
        break;
      case 'skills':
        await cmdSkills(rest);
        break;
      default:
        console.error(`Unknown command "${cmd}".`);
        usage();
        process.exitCode = 64;
    }
  } catch (e) {
    if (e instanceof CliError) {
      console.error(`Error: ${e.message}`);
    } else {
      console.error(`Unexpected error: ${e?.stack || e}`);
    }
    process.exitCode = 1;
  }
}

function isMainModule() {
  try {
    const a = path.resolve(process.argv[1] || '');
    const b = fileURLToPath(import.meta.url);
    return process.platform === 'win32'
      ? a.toLowerCase() === b.toLowerCase()
      : a === b;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main(process.argv.slice(2));
}
