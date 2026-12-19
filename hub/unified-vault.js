// Shared Skills / MCP / Harness · Rules Vault across Claude Code, Codex CLI, and Antigravity
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  ALL_CLIS,
  BUNDLED_SYSTEM_SKILLS,
  safeName,
  readJsonSafe,
  writeJsonAtomic,
  isSymlinkOrJunction,
  pointsInside,
  moveDirSafe,
  backupSkillDir,
  parseSkillFrontmatter,
  parseCodexMcpToml,
  serializeCodexMcpBlock,
  stripManagedTomlSections,
  upsertManagedMarkdownBlock,
  getCliPaths,
} = require('./vault-formats');
const { createVaultCliOps } = require('./vault-cli-ops');
const vaultTargets = [...ALL_CLIS, 'local'];
const {mergePairs,validateFile}=require('./vault-edit');
const review=require('./vault-target-review');

/** Create a Unified Vault manager for skills, MCP servers, shared harness, and CLI rules. */
function createUnifiedVault({ repoRoot, homeDir = os.homedir(), vaultDir = '', configPath = '',detectCli }) {
  const checks=new Map();
  let currentVaultDir = path.resolve(vaultDir || path.join(repoRoot, 'vault'));

  const layout = () => ({
    root: currentVaultDir,
    skillsDir: path.join(currentVaultDir, 'skills'),
    mcpFile: path.join(currentVaultDir, 'mcp', 'servers.json'),
    harnessDir: path.join(currentVaultDir, 'harness'),
    sharedHarnessFile: path.join(currentVaultDir, 'harness', 'shared.md'),
    rulesDir: path.join(currentVaultDir, 'harness', 'rules'),
    manifestFile: path.join(currentVaultDir, 'manifest.json'),
    backupDir: path.join(currentVaultDir, '.sync-backups'),
  });

  const cliPaths = () => getCliPaths(homeDir);

  const ensureVaultDirs = () => {
    const l = layout();
    fs.mkdirSync(l.skillsDir, { recursive: true });
    fs.mkdirSync(path.dirname(l.mcpFile), { recursive: true });
    fs.mkdirSync(l.rulesDir, { recursive: true });
    if (!fs.existsSync(l.sharedHarnessFile)) {
      const template = path.join(repoRoot, 'guidance', 'shared-harness.md');
      fs.writeFileSync(
        l.sharedHarnessFile,
        fs.existsSync(template)
          ? fs.readFileSync(template, 'utf8').trim().replace(/^(# .+\r?\n)\s*/, '$1\n<!-- hub-workflows:begin -->\n') + '\n<!-- hub-workflows:end -->\n'
          : '# 공통 에이전트 하네스 (Agent CLI Hub Vault)\n',
        'utf8'
      );
    }
    if (!fs.existsSync(l.mcpFile)) writeJsonAtomic(l.mcpFile, {});
    if (!fs.existsSync(l.manifestFile)) {
      writeJsonAtomic(l.manifestFile, { skills: {}, rules: {}, autoLoad: true, lastGatherAt: 0, lastSyncAt: 0, lastSyncSummary: null });
    }
    return l;
  };

  const readManifest = () => {
    const l = ensureVaultDirs();
    const m = readJsonSafe(l.manifestFile, {});
    return {
      skills: m?.skills && typeof m.skills === 'object' ? m.skills : {},
      removedSkills: Array.isArray(m?.removedSkills) ? m.removedSkills.filter(name => typeof name === 'string') : [],
      rules: m?.rules && typeof m.rules === 'object' ? m.rules : {},
      autoLoad: m?.autoLoad !== false,
      lastGatherAt: Number(m?.lastGatherAt || 0),
      lastSyncAt: Number(m?.lastSyncAt || 0),
      lastSyncSummary: m?.lastSyncSummary || null,
    };
  };

  const writeManifest = (m) => writeJsonAtomic(layout().manifestFile, m);

  const slashSkillExclusions = (cli) => {
    const { skills, removedSkills } = readManifest();
    const excluded = Object.entries(skills).filter(([, skill]) =>
      skill?.enabled === false || (Array.isArray(skill?.targets) && !skill.targets.includes(cli)));
    return new Set([...removedSkills, ...excluded.map(([name]) => name)].map(name => name.toLowerCase()));
  };

  const readMcps = () => {
    const l = ensureVaultDirs();
    const raw = readJsonSafe(l.mcpFile, {});
    return raw && typeof raw === 'object' ? raw : {};
  };

  const writeMcps = (obj) => writeJsonAtomic(layout().mcpFile, obj);

  const countLocalSkillsInDirs = (dirs, vaultSkillsDir) => {
    const seen = new Set();
    for (const dir of (Array.isArray(dirs) ? dirs : [dirs])) {
      if (!dir || !fs.existsSync(dir)) continue;
      try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if (BUNDLED_SYSTEM_SKILLS.has(e.name) || e.name.startsWith('.')) continue;
          if (!e.isDirectory() && !e.isSymbolicLink()) continue;
          const full = path.join(dir, e.name);
          if (vaultSkillsDir && isSymlinkOrJunction(full) && pointsInside(full, path.join(vaultSkillsDir, e.name))) continue;
          seen.add(e.name);
        }
      } catch {}
    }
    return seen.size;
  };

  const readRawCliMcps = (cliKey, p) => {
    const cfg = p[cliKey];
    if (!cfg) return {};
    if (cliKey === 'codex') {
      return fs.existsSync(cfg.mcpFile) ? parseCodexMcpToml(fs.readFileSync(cfg.mcpFile, 'utf8')) : {};
    }
    if (cliKey === 'claude') {
      return readJsonSafe(cfg.mcpFile, {})?.mcpServers || {};
    }
    const merged = {};
    for (const mf of [cfg.mcpFile, ...(cfg.extraMcpFiles || [])]) {
      const s = readJsonSafe(mf, {})?.mcpServers || {};
      for (const [k, v] of Object.entries(s)) {
        if (!merged[k]) merged[k] = v;
      }
    }
    return merged;
  };

  const maskMcpForView = (name, cfg, extra = {}) => {
    const masked=map=>Object.fromEntries(Object.keys(map||{}).map(k=>[k,'••••••']));
    const env=masked(cfg.env), headers=masked(cfg.headers);
    const url = cfg.url || cfg.httpUrl || cfg.serverUrl || '';
    return {
      name,
      transport: url ? 'http' : 'stdio',
      command: cfg.command || '',
      args: Array.isArray(cfg.args) ? cfg.args : [],
      url,
      hasBearerToken: !!cfg.bearer_token,
      env,
      headers,
      ...extra,
    };
  };

  const getCliStatus = () => {
    const l = layout();
    const p = cliPaths();
    const vaultMcps = readMcps();
    const countLocalMcps = (rawMap) => Object.keys(rawMap).filter((n) => !vaultMcps[n]).length;
    const claudeMcp = readRawCliMcps('claude', p);
    const codexMcp = readRawCliMcps('codex', p);
    const agyMcp = readRawCliMcps('agy', p);
    return {
      claude: { label: p.claude.label, skillsCount: countLocalSkillsInDirs(p.claude.skillDirs, l.skillsDir), mcpCount: countLocalMcps(claudeMcp), hasHarness: fs.existsSync(p.claude.harnessFile), skillDir: p.claude.skillDirs[0], mcpFile: p.claude.mcpFile, harnessFile: p.claude.harnessFile },
      codex: { label: p.codex.label, skillsCount: countLocalSkillsInDirs(p.codex.skillDirs, l.skillsDir), mcpCount: countLocalMcps(codexMcp), hasHarness: fs.existsSync(p.codex.harnessFile), skillDir: p.codex.skillDirs[0], mcpFile: p.codex.mcpFile, harnessFile: p.codex.harnessFile },
      agy: { label: p.agy.label, skillsCount: countLocalSkillsInDirs(p.agy.skillDirs, l.skillsDir), mcpCount: countLocalMcps(agyMcp), hasHarness: fs.existsSync(p.agy.harnessFile) || fs.existsSync(path.join(p.agy.rulesDir, 'hub-vault-harness.md')), skillDir: p.agy.skillDirs[0], mcpFile: p.agy.mcpFile, harnessFile: p.agy.harnessFile },
    };
  };

  const listSkills = () => {
    const l = ensureVaultDirs();
    const manifest = readManifest();
    const out = [];
    for (const ent of fs.readdirSync(l.skillsDir, { withFileTypes: true })) {
      if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
      const skillPath = path.join(l.skillsDir, ent.name);
      const mdPath = path.join(skillPath, 'SKILL.md');
      const hasMd = fs.existsSync(mdPath);
      const meta = parseSkillFrontmatter(hasMd ? fs.readFileSync(mdPath, 'utf8') : '');
      const m = manifest.skills[ent.name] || {};
      out.push({
        name: ent.name,
        displayName: meta.name || ent.name,
        description: meta.description || '',
        hasSkillMd: hasMd,
        enabled: m.enabled !== false,
        targets: Array.isArray(m.targets) ? m.targets.filter(x => vaultTargets.includes(x)) : [...ALL_CLIS],
        sources: Array.isArray(m.sources) ? m.sources : [],
        requiredMcps: Array.isArray(m.requiredMcps) ? m.requiredMcps : [],
        path: skillPath,
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  };

  const listRules = () => {
    const l = ensureVaultDirs();
    const manifest = readManifest();
    const out = [];
    for (const ent of fs.readdirSync(l.rulesDir, { withFileTypes: true })) {
      if (!ent.isFile() || !/\.(md|rules|txt)$/i.test(ent.name)) continue;
      const content = fs.readFileSync(path.join(l.rulesDir, ent.name), 'utf8');
      const m = manifest.rules[ent.name] || {};
      out.push({
        name: ent.name,
        content,
        size: Buffer.byteLength(content, 'utf8'),
        enabled: m.enabled !== false,
        targets: Array.isArray(m.targets) ? m.targets.filter((x) => ALL_CLIS.includes(x)) : [...ALL_CLIS],
        source: m.source || 'vault',
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  };

  const maskedMcps = () => {
    return Object.entries(readMcps()).map(([name, cfg]) => maskMcpForView(name, cfg, {
      enabled: cfg.enabled !== false,
      targets: Array.isArray(cfg.targets) ? cfg.targets.filter(x => vaultTargets.includes(x)) : [...ALL_CLIS],
      source: cfg.source || 'vault',
      cliOnly: !!cfg.cliOnly,
      autoEnable: cfg.autoEnable === true,
      lazy: cfg.lazy === true,
      check:checks.get(name),
      sessionIsolation: cfg.sessionIsolation || (cfg.url ? 'shared' : 'per-session'),
    })).sort((a, b) => a.name.localeCompare(b.name));
  };

  const getState = () => {
    const l = ensureVaultDirs();
    const manifest = readManifest();
    return review({
      rulesDir:l.rulesDir,
      vaultDir: l.root,
      autoLoad: manifest.autoLoad !== false,
      clis: getCliStatus(),
      skills: listSkills(),
      mcps: maskedMcps(),
      sharedHarness: fs.readFileSync(l.sharedHarnessFile, 'utf8'),
      rules: listRules(),
      lastGatherAt: manifest.lastGatherAt,
      lastSyncAt: manifest.lastSyncAt,
      lastSyncSummary: manifest.lastSyncSummary,
    },{cliPaths,readRawCliMcps,readMcps,detectCli});
  };

  const saveSkill = ({ name, content, enabled = true, targets = ALL_CLIS, requiredMcps,createOnly,baseContent }) => {
    if (createOnly || baseContent!==undefined) validateFile(ensureVaultDirs().skillsDir,name,{content,createOnly,baseContent,skill:true});
    const clean = safeName(name);
    if (!clean) throw new Error('스킬 이름을 입력하세요.');
    const manifest = readManifest();
    if (requiredMcps !== undefined) {
      const registered = readMcps();
      const prior = manifest.skills[clean]?.requiredMcps || [];
      if (!Array.isArray(requiredMcps) || requiredMcps.some((id) => typeof id !== 'string'
        || (!Object.hasOwn(registered, id) && (baseContent!==undefined || createOnly || !prior.includes(id))))) {
        throw new Error('Vault에 등록된 필수 MCP를 선택하세요.');
      }
    }
    const dir = path.join(ensureVaultDirs().skillsDir, clean);
    fs.mkdirSync(dir, { recursive: true });
    if (content !== undefined) fs.writeFileSync(path.join(dir, 'SKILL.md'), String(content), 'utf8');
    else if (!fs.existsSync(path.join(dir, 'SKILL.md'))) {
      fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${clean}\ndescription: Shared skill in Agent CLI Hub Vault\n---\n\n# ${clean}\n`, 'utf8');
    }
    manifest.skills[clean] = {
      ...(manifest.skills[clean] || {}),
      enabled: enabled !== false,
      targets: Array.isArray(targets) ? targets.filter(x => vaultTargets.includes(x)) : [...ALL_CLIS],
      ...(requiredMcps === undefined ? {} : { requiredMcps: [...new Set(requiredMcps)] }),
    };
    manifest.removedSkills = manifest.removedSkills.filter(name => name.toLowerCase() !== clean.toLowerCase());
    writeManifest(manifest);
    return getState();
  };

  const deleteSkill = (name) => {
    const clean = safeName(name);
    if (!clean || clean.startsWith('.') || BUNDLED_SYSTEM_SKILLS.has(clean)) throw new Error('삭제할 스킬 이름이 필요합니다.');
    const l = ensureVaultDirs();
    const skDir = path.join(l.skillsDir, clean);
    const p = cliPaths();
    const dirs = [...ALL_CLIS.flatMap(cli => p[cli].skillDirs),
      path.join(l.root, '.runtime', 'claude', '.claude', 'skills')];
    for (const sdir of dirs) {
      const dst = path.join(sdir, clean);
      if (isSymlinkOrJunction(dst) && pointsInside(dst, skDir)) fs.unlinkSync(dst);
    }
    if (isSymlinkOrJunction(skDir)) fs.unlinkSync(skDir);
    else if (fs.existsSync(skDir)) backupSkillDir(skDir, path.join(l.backupDir, 'deleted'));
    const manifest = readManifest();
    delete manifest.skills[clean];
    if (!manifest.removedSkills.includes(clean.toLowerCase())) manifest.removedSkills.push(clean.toLowerCase());
    writeManifest(manifest);
    return getState();
  };

  const saveMcp = ({ name, command = '', args = [], url = '', env = null, headers = null, bearer_token = '', enabled = true, targets = ALL_CLIS, autoEnable, lazy, sessionIsolation,keepEnv,keepHeaders,createOnly }) => {
    const clean = String(name || '').trim().slice(0, 80);
    if (!clean || clean!==String(name).trim() || /[\r\n\0]/.test(clean) || ['__proto__','prototype','constructor'].includes(clean)) throw new Error('MCP 서버 이름을 입력하세요.');
    const isoMode = ['per-session', 'shared-isolated', 'shared'].includes(String(sessionIsolation || ''))
      ? String(sessionIsolation)
      : (String(url || '').trim() ? 'shared' : 'per-session');
    let finalUrl = String(url || '').trim();
    if (!finalUrl && isoMode === 'shared-isolated') {
      if (clean === 'sequential-thinking') finalUrl = 'http://127.0.0.1:4789/mcp/sequential-thinking';
      else if (clean === 'chatgpt-dot') finalUrl = 'http://127.0.0.1:4789/mcp';
    }
    if (!String(command || '').trim() && !finalUrl) {
      throw new Error('실행 명령(command) 또는 URL 중 하나를 입력하세요.');
    }
    const mcps = readMcps();
    if (createOnly && Object.keys(mcps).some(k=>k.toLowerCase()===clean.toLowerCase())) throw Error('이미 등록된 이름입니다. 기존 항목을 수정하세요.');
    const prev = mcps[clean] || {};
    const nextEnv = mergePairs(prev.env,env,keepEnv);
    const nextHeaders = mergePairs(prev.headers,headers,keepHeaders);
    if(finalUrl && !/^https?:\/\/[^\s]+$/i.test(finalUrl)) throw Error('HTTP 서버 주소를 확인하세요.');
    checks.delete(clean);
    mcps[clean] = {
      ...(finalUrl
        ? { url: finalUrl, ...(nextHeaders ? { headers: nextHeaders } : {}), ...(bearer_token ? { bearer_token: String(bearer_token) } : (prev.bearer_token ? { bearer_token: prev.bearer_token } : {})) }
        : { command: String(command).trim(), args: Array.isArray(args) ? args.map(String) : String(args || '').split(/\s+/).filter(Boolean), ...(nextEnv ? { env: nextEnv } : {}) }),
      enabled: enabled !== false,
      autoEnable: (autoEnable ?? prev.autoEnable) === true,
      lazy: (lazy ?? prev.lazy) === true,
      sessionIsolation: finalUrl ? (isoMode==='shared-isolated'?'shared-isolated':'shared'):'per-session',
      targets: Array.isArray(targets) ? targets.filter(x => (prev.cliOnly ? ALL_CLIS : vaultTargets).includes(x)) : [...ALL_CLIS],
      source: prev.source || 'vault', ...(prev.cliOnly ? { cliOnly: true } : {}),
      managed: true,
    };
    writeMcps(mcps);
    return getState();
  };

  const checkSavedMcp=async name=>{
    const mcps=readMcps();
    if(!Object.hasOwn(mcps,name)) throw Error('등록된 MCP 서버를 선택하세요.');
    const ok=await require('./vault-mcp-check').checkMcp(mcps[name],{cwd:repoRoot,env:process.env});
    if(JSON.stringify(readMcps()[name])!==JSON.stringify(mcps[name])) throw Error('검사 중 설정이 변경되었습니다.');
    const result={ok,at:Date.now()};
    checks.set(name,result);
    return result;
  };
  const updateMcpTargets=({name,enabled,targets})=>{
    const map=readMcps();
    if(!Object.hasOwn(map,name)||!Array.isArray(targets))throw Error('등록된 MCP 서버를 선택하세요.');
    const cfg=map[name];
    cfg.enabled=enabled!==false;
    cfg.targets=targets.filter(t=>cfg.cliOnly ? t===cfg.source : vaultTargets.includes(t));
    writeMcps(map);
    return getState();
  };

  const deleteMcp = (name) => {
    checks.delete(name);
    const mcps = readMcps();
    delete mcps[String(name || '').trim()];
    writeMcps(mcps);
    return getState();
  };

  const saveHarness = ({ shared }) => {
    fs.writeFileSync(ensureVaultDirs().sharedHarnessFile, String(shared ?? ''), 'utf8');
    return getState();
  };

  const saveRule = ({ name, content, enabled = true, targets = ALL_CLIS,createOnly,baseContent }) => {
    if(createOnly || baseContent!==undefined)validateFile(ensureVaultDirs().rulesDir,name,{content,createOnly,baseContent});
    let clean = safeName(name);
    if (!clean) throw new Error('규칙 파일 이름을 입력하세요.');
    if (!/\.(md|rules|txt)$/i.test(clean)) clean += '.md';
    const l = ensureVaultDirs();
    if (content !== undefined) fs.writeFileSync(path.join(l.rulesDir, clean), String(content), 'utf8');
    const manifest = readManifest();
    manifest.rules[clean] = {
      ...(manifest.rules[clean] || {}),
      enabled: enabled !== false,
      targets: Array.isArray(targets) ? targets.filter((x) => ALL_CLIS.includes(x)) : [...ALL_CLIS],
    };
    writeManifest(manifest);
    return getState();
  };

  const deleteRule = (name) => {
    const clean = safeName(name);
    const fp = path.join(ensureVaultDirs().rulesDir, clean);
    if (fs.existsSync(fp)) fs.rmSync(fp, { force: true });
    const manifest = readManifest();
    delete manifest.rules[clean];
    writeManifest(manifest);
    return getState();
  };

  const setVaultDir = (newDir) => {
    const raw = String(newDir || '').trim();
    if (!raw || !path.isAbsolute(raw)) throw new Error('볼트 경로는 절대 경로여야 합니다.');
    const prior=currentVaultDir;
    currentVaultDir = path.resolve(raw);
    try {
      ensureVaultDirs();
    if (configPath) {
      const cfg = readJsonSafe(configPath, {}) || {};
      cfg.vaultDir = currentVaultDir;
      writeJsonAtomic(configPath, cfg);
    }
    checks.clear();
    return getState();
    }catch(error){currentVaultDir=prior;throw error;}
  };

  const readSkillContent = (name) => {
    const clean = safeName(name);
    if (!clean) throw new Error('스킬 이름이 필요합니다.');
    const mdPath = path.join(ensureVaultDirs().skillsDir, clean, 'SKILL.md');
    return fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : '';
  };

  const setAutoLoad = (enabled) => {
    const manifest = readManifest();
    manifest.autoLoad = enabled !== false;
    writeManifest(manifest);
    return getState();
  };

  const ops = createVaultCliOps({
    repoRoot, homeDir, cliPaths, ensureVaultDirs,
    readManifest, writeManifest, readMcps, writeMcps,
    readRawCliMcps, maskMcpForView, listSkills, listRules, getState,
  });

  return {
    getState,
    localResources() {
      const { removedSkills } = readManifest();
      const skills = listSkills().filter(skill => skill.hasSkillMd && skill.enabled && skill.targets.includes('local') &&
        !removedSkills.includes(skill.name.toLowerCase()) && !isSymlinkOrJunction(skill.path) &&
        !isSymlinkOrJunction(path.join(skill.path, 'SKILL.md')));
      const mcps = Object.entries(readMcps()).filter(([, cfg]) => cfg && !cfg.cliOnly && cfg.enabled !== false &&
        Array.isArray(cfg.targets) && cfg.targets.includes('local'));
      return { skills, mcps, root: layout().skillsDir };
    },
    getVaultDir: () => currentVaultDir,
    isSkillEnabled: name => readManifest().skills[name]?.enabled !== false &&
      fs.existsSync(path.join(layout().skillsDir,name)),
    inspectCli: ops.inspectCli,
    importFromCli: ops.importFromCli,
    gatherFromClis: ops.gatherFromClis,
    syncToClis: ops.syncToClis,
    prepareLaunch: ops.prepareLaunch,
    setAutoLoad,
    slashSkillExclusions,
    readSkillContent,
    saveSkill,
    deleteSkill,
    saveMcp,
    checkSavedMcp,
    updateMcpTargets,
    deleteMcp,
    saveHarness,
    saveRule,
    deleteRule,
    setVaultDir,
  };
}

module.exports = {
  createUnifiedVault,
  moveDirSafe,
  parseCodexMcpToml,
  serializeCodexMcpBlock,
  stripManagedTomlSections,
  upsertManagedMarkdownBlock,
  parseSkillFrontmatter,
};
