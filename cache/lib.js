// Shared by the cache and gradle actions. Each cache entry runs the cisquare-cache helper twice: `restore` in
// the main step and `post` in the post step. The helper keeps its own step state (key, matched key, manifest)
// in GITHUB_STATE under fixed names, so every entry gets a private state file here and its values are stored
// under the entry's name; the post step hands them back. That lets one action hold several entries.
//
// Where the grant comes from:
//   - on a CI Squared VM the helper is baked into the image and reads the job's grant from instance metadata;
//   - anywhere else (GitHub-hosted or any Linux runner) the helper is downloaded, checksum-verified, and trades
//     the job's GitHub Actions OIDC token for a grant at the CI Squared endpoint. The job needs
//     `permissions: id-token: write`.
'use strict';
const { createHash, randomBytes } = require('node:crypto');
const { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const VM_HELPER = '/usr/local/bin/cisquare-cache';
const DEFAULT_ENDPOINT = 'https://api.cisq.strise.ai';
const DEFAULT_AUDIENCE = 'cisquared';
const MANIFEST = join(__dirname, 'helper.json');
// The helper's state names (core/cmd/cisquare-cache/main.go).
const HELPER_STATE = ['CISQUARE_CACHE_KEY', 'CISQUARE_CACHE_MATCHED_KEY', 'CISQUARE_CACHE_MANIFEST'];

const input = (env, name) => (env[`INPUT_${name.toUpperCase()}`] || '').trim();
const inputVar = (name) => `INPUT_${name.toUpperCase()}`;
const stateName = (entry, key) => `CISQUARED_${entry.toUpperCase()}_${key}`;

function delimited(key, value) {
  const delimiter = `ghadelimiter_${randomBytes(12).toString('hex')}`;
  if (String(value).includes(delimiter)) throw new Error('delimiter collision');
  return `${key}<<${delimiter}\n${value}\n${delimiter}\n`;
}

// Parses a GITHUB_STATE or GITHUB_OUTPUT file: `k=v` lines and `k<<DELIM` blocks.
function parseCommandFile(text) {
  const out = {};
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heredoc = /^([^=<]+)<<(.+)$/.exec(line);
    if (heredoc) {
      const [, key, delimiter] = heredoc;
      const value = [];
      for (i++; i < lines.length && lines[i] !== delimiter; i++) value.push(lines[i]);
      out[key] = value.join('\n');
    } else if (line.includes('=')) {
      out[line.slice(0, line.indexOf('='))] = line.slice(line.indexOf('=') + 1);
    }
  }
  return out;
}

const arch = () => ({ x64: 'amd64', arm64: 'arm64' })[process.arch];

function sha256(file) { return createHash('sha256').update(readFileSync(file)).digest('hex'); }

async function download(url, file) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`download ${url}: HTTP ${response.status}`);
  writeFileSync(file, Buffer.from(await response.arrayBuffer()), { mode: 0o755 });
}

// Finds or fetches the helper. Returns { path, mode: 'vm' | 'oidc' }.
async function resolveHelper(env, log = console.log) {
  if (existsSync(VM_HELPER) && !input(env, 'helper-path')) return { path: VM_HELPER, mode: 'vm' };
  const local = input(env, 'helper-path');
  if (local) {
    if (!existsSync(local)) throw new Error(`helper-path ${local} does not exist`);
    return { path: local, mode: 'oidc' };
  }
  if (process.platform !== 'linux') throw new Error(`runs on Linux only (this runner is ${process.platform})`);
  const a = arch();
  if (!a) throw new Error(`no helper for ${process.arch}`);
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const custom = input(env, 'helper-url');
  const url = (custom || manifest.url).replaceAll('{version}', manifest.version).replaceAll('{arch}', a);
  const want = (input(env, 'helper-sha256') || (custom ? '' : manifest.sha256[a] || '')).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) {
    throw new Error(custom ? 'helper-url needs helper-sha256' : `the helper ${manifest.version} for ${a} is not published yet; set helper-path, or helper-url and helper-sha256`);
  }
  const dir = join(env.RUNNER_TOOL_CACHE || tmpdir(), 'cisquare-cache', want.slice(0, 16));
  const file = join(dir, 'cisquare-cache');
  if (existsSync(file) && sha256(file) === want) return { path: file, mode: 'oidc' };
  mkdirSync(dir, { recursive: true });
  const partial = `${file}.${process.pid}.part`;
  log(`Downloading the cisquare-cache helper ${manifest.version} (${a})`);
  try {
    await download(url, partial);
    const got = sha256(partial);
    if (got !== want) throw new Error(`helper checksum ${got} does not match ${want}`);
    chmodSync(partial, 0o755);
    renameSync(partial, file);
  } finally {
    rmSync(partial, { force: true });
  }
  return { path: file, mode: 'oidc' };
}

function helperEnv(env, helper, inputs) {
  const out = { ...env };
  for (const [name, value] of Object.entries(inputs)) out[inputVar(name)] = value;
  if (helper.mode === 'oidc') {
    out.CISQUARE_CACHE_ENDPOINT = input(env, 'endpoint') || DEFAULT_ENDPOINT;
    out.CISQUARE_CACHE_AUDIENCE = input(env, 'audience') || DEFAULT_AUDIENCE;
  }
  return out;
}

function scratch(name) {
  const file = join(tmpdir(), `cisquared-${name}-${process.pid}-${randomBytes(6).toString('hex')}`);
  writeFileSync(file, '');
  return file;
}

// Restores one entry. inputs are the helper's inputs (path, key, restore-keys, ...). With outputs, the
// helper's cache-hit, cache-primary-key and cache-matched-key also go to the step's outputs. Resolves to
// { code, outputs }: the helper's exit code and the outputs it set.
async function restoreEntry(env, entry, inputs, { outputs = false, log = console.log, warn = (m) => console.log(`::warning::${m}`) } = {}) {
  const state = (key, value) => env.GITHUB_STATE && appendFileSync(env.GITHUB_STATE, delimited(stateName(entry, key), value));
  const publish = (values) => {
    if (!outputs || !env.GITHUB_OUTPUT) return;
    for (const [key, value] of Object.entries(values)) appendFileSync(env.GITHUB_OUTPUT, delimited(key, value));
  };
  state('INPUTS', JSON.stringify(inputs));
  let helper;
  try {
    helper = await resolveHelper(env, log);
  } catch (error) {
    warn(`cisquare-cache: not restoring ${entry}: ${error.message}`);
    publish({ 'cache-primary-key': inputs.key || '' });
    return { code: inputs['fail-on-cache-miss'] === 'true' ? 1 : 0, outputs: {} };
  }
  state('HELPER', JSON.stringify(helper));
  const stateFile = scratch('state');
  const outputFile = scratch('output');
  try {
    const r = spawnSync(helper.path, ['restore'], { stdio: 'inherit', env: { ...helperEnv(env, helper, inputs), GITHUB_STATE: stateFile, GITHUB_OUTPUT: outputFile } });
    const values = parseCommandFile(readFileSync(stateFile, 'utf8'));
    for (const key of HELPER_STATE) if (values[key] !== undefined) state(key, values[key]);
    const set = parseCommandFile(readFileSync(outputFile, 'utf8'));
    publish(set);
    return { code: r.status === null ? 1 : r.status, outputs: set };
  } finally {
    rmSync(stateFile, { force: true });
    rmSync(outputFile, { force: true });
  }
}

// Saves one entry in the post step, unless its primary key was restored or it is read-only.
function saveEntry(env, entry, { warn = (m) => console.log(`::warning::${m}`) } = {}) {
  const saved = (key) => env[`STATE_${stateName(entry, key)}`];
  if (!saved('INPUTS') || !saved('HELPER')) return 0; // restore never ran or had no helper: nothing to save
  const inputs = JSON.parse(saved('INPUTS'));
  const helper = JSON.parse(saved('HELPER'));
  if (!existsSync(helper.path)) { warn(`cisquare-cache: helper ${helper.path} is gone; not saving ${entry}`); return 0; }
  const childEnv = helperEnv(env, helper, inputs);
  for (const key of HELPER_STATE) childEnv[`STATE_${key}`] = saved(key) || '';
  delete childEnv.GITHUB_STATE;
  const r = spawnSync(helper.path, ['post'], { stdio: 'inherit', env: childEnv });
  return r.status === null ? 1 : r.status;
}

module.exports = { DEFAULT_AUDIENCE, DEFAULT_ENDPOINT, input, parseCommandFile, resolveHelper, restoreEntry, saveEntry, stateName, delimited };
