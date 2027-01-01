const projectAccountField = '<label>CLI 계정<select name="account"></select></label><small data-account-status class="ums" role="status"></small>';

const projectModelEffortFields = `<div class="pj-me-grid">
  <label>모델<select name="modelPick"></select><input name="model" maxlength="120" placeholder="모델 ID 직접 입력" style="display:none;margin-top:4px"></label>
  <label>추론 성능<select name="effort"></select></label>
</div><label class="row" data-fast-row hidden><input type="checkbox" name="fastMode"><span>Fast 모드 (service_tier=fast)</span></label><small data-cli-opt-hint class="ums"></small>`;

function projectServiceTier(root,agent=root.querySelector('[name=agent]')?.value) {
  const fast=root.querySelector('[name=fastMode]');
  if(agent!=='codex'||!fast||fast.disabled||root.querySelector('[name=autoModel]:checked')) return;
  return fast.checked?'fast':fast.dataset.tier==='default'?'default':undefined;
}

function projectModelMode(enabled) {
  if (!state.features?.projectAutoModel) return projectModelEffortFields;
  return `<label class="row" data-auto-row><input type="checkbox" name="autoModel" ${enabled ? 'checked' : ''}><span>AI가 작업별 모델·추론 선택</span></label>
    <small class="ums" data-auto-hint hidden>선택한 CLI와 계정 안에서 설계 AI가 카드마다 모델과 추론 수준을 고릅니다. 직접 지정한 설정이 우선합니다. 선택이 없는 카드나 재시도는 실행 전에 AI를 한 번 더 호출할 수 있습니다.</small>
    <div data-manual-model>${projectModelEffortFields}</div>`;
}

function bindProjectModelMode(dialog) {
  const box = dialog.querySelector('[name=autoModel]');
  if (!box) return;
  const agent = dialog.querySelector('[name=agent]');
  const sync = () => {
    box.disabled = !['claude','codex','agy'].includes(agent.value);
    box.closest('[data-auto-row]').hidden = box.disabled;
    const on = box.checked && !box.disabled;
    dialog.querySelector('[data-manual-model]').hidden = on;
    dialog.querySelector('[data-auto-hint]').hidden = !on;
  };
  agent.addEventListener('change',sync);
  box.addEventListener('change',sync);
  sync();
}

const FALLBACK_CLI_OPTIONS = {
  codex: {
    models: [
      { id: 'gpt-6.3-astra', label: 'GPT-6.3-Astra (gpt-6.3-astra)' },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2-Sol (gpt-6.2-sol)' },
      { id: 'gpt-6.2-astra', label: 'GPT-6.2-Astra (gpt-6.2-astra)' },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra (gpt-6.1-terra)' },
      { id: 'gpt-6.1-sol', label: 'GPT-6.1-Sol (gpt-6.1-sol)' },
      { id: 'gpt-6-astra', label: 'GPT-6-Astra (gpt-6-astra)' },
      { id: 'gpt-6-sol', label: 'GPT-6-Sol (gpt-6-sol)' },
      { id: 'gpt-6-luna', label: 'GPT-6-Luna (gpt-6-luna)' },
      { id: 'gpt-5.6-sol', label: 'GPT-5.6-Sol (gpt-5.6-sol)' },
    ],
    efforts: [
      { id: '', label: 'CLI 기본값' },
      { id: 'low', label: 'low' },
      { id: 'medium', label: 'medium' },
      { id: 'high', label: 'high' },
      { id: 'xhigh', label: 'xhigh' },
      { id: 'max', label: 'max' },
      { id: 'ultra', label: 'ultra' },
    ],
  },
  claude: {
    models: [
      { id: 'opus', label: 'Claude Opus (최신 별칭)' },
      { id: 'sonnet', label: 'Claude Sonnet (최신 별칭)' },
      { id: 'haiku', label: 'Claude Haiku (최신 별칭)' },
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (claude-opus-5-5)' },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (claude-sonnet-5-5)' },
      { id: 'claude-fable-5-2', label: 'Claude Fable 5.2 (claude-fable-5-2)' },
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6 (claude-opus-4-6)' },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6 (claude-sonnet-4-6)' },
    ],
    efforts: [
      { id: '', label: 'CLI 기본값' },
      { id: 'low', label: 'low' },
      { id: 'medium', label: 'medium' },
      { id: 'high', label: 'high' },
      { id: 'xhigh', label: 'xhigh' },
      { id: 'max', label: 'max' },
    ],
  },
  agy: {
    models: [
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)' },
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
      { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
      { id: 'gemini-helium-high', label: 'Gemini Helium (High)' },
      { id: 'gemini-helium-xhigh', label: 'Gemini Helium (XHigh)' },
      { id: 'gemini-helium-medium', label: 'Gemini Helium (Medium)' },
      { id: 'gemini-helium-low', label: 'Gemini Helium (Low)' },
      { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
      { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
      { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
      { id: 'gemini-4-argon-high', label: 'Gemini 4 Argon (High)' },
      { id: 'gemini-4-argon-medium', label: 'Gemini 4 Argon (Medium)' },
      { id: 'gemini-4-argon-low', label: 'Gemini 4 Argon (Low)' },
      { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
      { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)' },
      { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
      { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
      { id: 'gemini-pro-orchestrator-neon', label: 'Orchestrator (Neon)' },
      { id: 'gemini-pro-orchestrator', label: 'Orchestrator (Carbon)' },
      { id: 'gemini-pro-orchestrator-argon', label: 'Orchestrator (Argon)' },
      { id: 'gemini-3.8-flash-high', label: 'Gemini 3.8 Flash (High)' },
      { id: 'gemini-3.8-flash-medium', label: 'Gemini 3.8 Flash (Medium)' },
      { id: 'gemini-3.8-flash-low', label: 'Gemini 3.8 Flash (Low)' },
      { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
      { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
      { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
      { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
      { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
      { id: 'gpt-oss-120b-medium', label: 'GPT-OSS 120B (Medium)' },
    ],
    efforts: [
      { id: '', label: 'CLI 기본값' },
      { id: 'low', label: 'low' },
      { id: 'medium', label: 'medium' },
      { id: 'high', label: 'high' },
      { id: 'xhigh', label: 'xhigh' },
      { id: 'max', label: 'max' },
    ],
  },
  cursor: {
    models: [],
    efforts: [{ id: '', label: 'CLI 기본값' }],
  },
};

const EFFORT_LABELS = {
  '': 'CLI 기본값',
  minimal: 'minimal',
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
  ultra: 'ultra',
  persistent: 'persistent',
};

function fmtCtxTokens(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num >= 1000000) return `${(num / 1000000).toFixed(num % 1000000 ? 1 : 0)}M`;
  return `${Math.round(num / 1000)}K`;
}

let cliOptionsLoadedAt = 0;
let cliOptionsPending = null;
const CLI_OPTIONS_TTL_MS = 60_000;

async function loadCliOptions(force = false) {
  if (!force && state.cliOptions && (Date.now() - cliOptionsLoadedAt) < CLI_OPTIONS_TTL_MS) return state.cliOptions;
  if (cliOptionsPending && !force) return cliOptionsPending;
  cliOptionsPending = (async () => {
    try {
      const receivePrefs = beginAccountPrefsRead();
      const r = await api('/api/projects/cli-options');
      receivePrefs?.(r?.accountPrefs);
      if (r?.options) {
        state.cliOptions = r.options;
        cliOptionsLoadedAt = Date.now();
        return r.options;
      }
    } catch {}
    return state.cliOptions || FALLBACK_CLI_OPTIONS;
  })();
  try {
    return await cliOptionsPending;
  } finally {
    cliOptionsPending = null;
  }
}

const CLI_DEFAULTS_STORAGE_KEY = 'ach.cliDefaults.v1';
const ACCOUNT_PREFS_STORAGE_KEY = 'ach.accountPrefs.v1';

let syncedPrefsText, prefsWrite, lastServerPrefs;
const prefEdits = new Map();
function prefVersion(prefs, agent, account) {
  return { account:prefs?.byAccount?.[account]?.updatedAt || 0, cli:prefs?.byCli?.[agent]?.updatedAt || 0 };
}

function discardPrefEdit(agent) {
  prefEdits.get(agent)?.notice?.remove();
  prefEdits.delete(agent);
}

let prefsRead = 0, appliedPrefs = 0;
// Responses from different screens can arrive out of order, even after an edit.
function beginAccountPrefsRead() {
  if (prefsWrite) return;
  const read = ++prefsRead;
  return prefs => {
    if (!prefs || read <= appliedPrefs) return;
    appliedPrefs = read;
    syncServerAccountPrefs(prefs);
  };
}

window.addEventListener('storage', ({key}) => {
  if (!key || key === ACCOUNT_PREFS_STORAGE_KEY || key === CLI_DEFAULTS_STORAGE_KEY) syncedPrefsText = undefined;
});

function syncServerAccountPrefs(srv) {
  if (!srv || typeof srv !== 'object') return;
  try {
    const byAcc = (srv.byAccount && typeof srv.byAccount === 'object') ? srv.byAccount : {};
    const byCli = (srv.byCli && typeof srv.byCli === 'object') ? srv.byCli : {};
    const prefs = lastServerPrefs = { byAccount: byAcc, byCli };
    for (const [agent,edit] of prefEdits) {
      if (!edit.failed) continue;
      const version = prefVersion(prefs, agent, edit.account);
      if (version.account !== edit.version.account || version.cli !== edit.version.cli) discardPrefEdit(agent);
    }
    const text = JSON.stringify(prefs);
    if (syncedPrefsText === text) return;
    syncedPrefsText = undefined;
    if (typeof state !== 'undefined' && state) state.accountPrefs = prefs;
    localStorage.setItem(ACCOUNT_PREFS_STORAGE_KEY, text);
    const cliMap = readCliDefaultsMap();
    for (const cli of ['claude', 'codex', 'agy']) {
      if (byCli[cli] && typeof byCli[cli] === 'object') {
        cliMap[cli] = {
          account: String(byCli[cli].account || cliMap[cli]?.account || ''),
          model: String(byCli[cli].model ?? cliMap[cli]?.model ?? ''),
          effort: String(byCli[cli].effort ?? cliMap[cli]?.effort ?? ''),
          serviceTier: String(byCli[cli].serviceTier ?? cliMap[cli]?.serviceTier ?? ''),
        };
      }
    }
    localStorage.setItem(CLI_DEFAULTS_STORAGE_KEY, JSON.stringify(cliMap));
    syncedPrefsText = text;
  } catch {}
}

function readAccountPrefsMap() {
  if (typeof state !== 'undefined' && state?.accountPrefs?.byAccount) return state.accountPrefs;
  try {
    const o = JSON.parse(localStorage.getItem(ACCOUNT_PREFS_STORAGE_KEY) || '{}');
    return {
      byAccount: (o?.byAccount && typeof o.byAccount === 'object') ? o.byAccount : {},
      byCli: (o?.byCli && typeof o.byCli === 'object') ? o.byCli : {},
    };
  } catch { return { byAccount: {}, byCli: {} }; }
}

function normalizeAccPrefKey(account, cli) {
  const raw = String(account || '').trim();
  if (!raw || raw === '__cli__:claude') return cli === 'claude' ? 'default' : `__cli__:${cli || 'claude'}`;
  return raw;
}

function readSavedAccountPref(account, cli) {
  const prefs = readAccountPrefsMap();
  const key = normalizeAccPrefKey(account, cli);
  const edit = prefEdits.get(cli);
  const entry = edit?.account === key ? edit : prefs.byAccount?.[key] || (account ? prefs.byAccount?.[String(account).trim()] : null);
  if (entry && typeof entry === 'object') {
    return { model: String(entry.model || ''), effort: String(entry.effort || ''), serviceTier: String(entry.serviceTier || '') };
  }
  return readSavedCliDefaults(cli);
}

function saveAccountPref({ account = '', cli = 'claude', model = '', effort = '', serviceTier = '' } = {}, expected) {
  const ag = ['claude', 'codex', 'agy'].includes(cli) ? cli : 'claude';
  const tier = ag === 'codex' && ['fast', 'default', ''].includes(String(serviceTier || '')) ? String(serviceTier || '') : '';
  const key = normalizeAccPrefKey(account, ag);
  const prefs = readAccountPrefsMap();
  const nextByAcc = { ...(prefs.byAccount || {}), [key]: { agent: ag, model: String(model || ''), effort: String(effort || ''), serviceTier: tier, updatedAt: Date.now() } };
  const nextByCli = { ...(prefs.byCli || {}), [ag]: { account: key, model: String(model || ''), effort: String(effort || ''), serviceTier: tier, updatedAt: Date.now() } };
  if (typeof state !== 'undefined' && state) state.accountPrefs = { byAccount: nextByAcc, byCli: nextByCli };
  try { localStorage.setItem(ACCOUNT_PREFS_STORAGE_KEY, JSON.stringify({ byAccount: nextByAcc, byCli: nextByCli })); } catch {}
  saveCliDefaults(ag, { account: key, model, effort, serviceTier: tier });
  if (typeof api === 'function') {
    appliedPrefs = ++prefsRead;
    const body = { account: key, agent: ag, model: String(model || ''), effort: String(effort || ''), ...(ag === 'codex' ? { serviceTier: tier } : {}) };
    discardPrefEdit(ag);
    const edit = { ...body };
    prefEdits.set(ag, edit);
    const save = async () => {
      const opts = { requireOk:true, signal:AbortSignal.timeout(12000) };
      edit.version = expected || prefVersion(lastServerPrefs || prefs, ag, key);
      if (expected) {
        // Older hubs ignore the version guard, so recheck before an explicit retry.
        const fresh = await api('/api/account-prefs',opts);
        const current = prefVersion(fresh, ag, key);
        if (!fresh?.ok) throw new Error('Invalid preferences response');
        const matches = row => row?.model === body.model && row?.effort === body.effort && (row?.serviceTier || '') === tier;
        if (fresh.byCli?.[ag]?.account === key && matches(fresh.byCli[ag]) && matches(fresh.byAccount?.[key])) return fresh;
        if (expected.account !== current.account || expected.cli !== current.cli) {
          throw Object.assign(new Error('Account preferences changed'),{status:409});
        }
        if (prefEdits.get(ag) !== edit) return;
        body.expected = expected;
      }
      return api('/api/account-prefs', { ...opts, method:'POST', body });
    };
    const pending = (prefsWrite || Promise.resolve()).then(save).then(result => {
      if (!result?.ok) throw new Error('Invalid preferences response');
      if (result.byAccount && result.byCli) lastServerPrefs = result;
      if (prefEdits.get(ag) !== edit) return;
      discardPrefEdit(ag);
      if (expected) toast('저장했습니다.');
    }).catch(error => {
      if (prefEdits.get(ag) !== edit) return;
      if (error.status === 409) {
        discardPrefEdit(ag);
        toast('다른 화면에서 변경했습니다. 새로고침 후 다시 저장하세요.', 6000, 'danger');
        pending.then(() => refreshOverview());
        return;
      }
      edit.failed = true;
      edit.notice = toast(providerName(ag) + ' · 모델 설정 저장 실패', 15000, 'danger', {
        label:'다시 저장', onClick:() => {
          if (prefEdits.get(ag) === edit) saveAccountPref({ ...body, cli:ag }, edit.version);
        },
      });
    });
    prefsWrite = pending;
    pending.then(() => { if (prefsWrite === pending) prefsWrite = null; });
  }
}

function readCliDefaultsMap() {
  try {
    const o = JSON.parse(localStorage.getItem(CLI_DEFAULTS_STORAGE_KEY) || '{}');
    return o && typeof o === 'object' ? o : {};
  } catch { return {}; }
}

function readSavedCliDefaults(cli) {
  const mem = prefEdits.get(cli) || (typeof state !== 'undefined' ? state?.accountPrefs?.byCli?.[cli] : null);
  if (mem && typeof mem === 'object') {
    return { account: String(mem.account || ''), model: String(mem.model || ''), effort: String(mem.effort || ''), serviceTier: String(mem.serviceTier || '') };
  }
  const map = readCliDefaultsMap();
  const d = cli ? map[cli] : null;
  return d && typeof d === 'object'
    ? { account: String(d.account || ''), model: String(d.model || ''), effort: String(d.effort || ''), serviceTier: String(d.serviceTier || '') }
    : { account: '', model: '', effort: '', serviceTier: '' };
}

function saveCliDefaults(cli, patch = {}) {
  if (!['claude', 'codex', 'agy'].includes(cli)) return;
  const map = readCliDefaultsMap();
  const cur = map[cli] && typeof map[cli] === 'object' ? map[cli] : {};
  map[cli] = {
    account: patch.account !== undefined ? String(patch.account || '') : String(cur.account || ''),
    model: patch.model !== undefined ? String(patch.model || '') : String(cur.model || ''),
    effort: patch.effort !== undefined ? String(patch.effort || '') : String(cur.effort || ''),
    serviceTier: patch.serviceTier !== undefined ? String(patch.serviceTier || '') : String(cur.serviceTier || ''),
  };
  syncedPrefsText = undefined;
  try { localStorage.setItem(CLI_DEFAULTS_STORAGE_KEY, JSON.stringify(map)); } catch {}
}

function createCliModelEffortController({
  modelPick,
  modelIn,
  effortSel,
  fastChk = null,
  fastWrap = null,
  hintEl = null,
  project = null,
  initialKind = 'claude',
  initialModel = '',
  initialEffort = '',
  initialServiceTier = '',
  useSavedDefaults = !project,
  persistDefaults = !project,
  inheritProjectAgent = null,
  getAccount = null,
  allowCustomModel = false,
  onChange = null,
  onOptionsLoaded = null,
} = {}) {
  const modelByCli = new Map();
  const effortByCli = new Map();
  const tierByCli = new Map();
  let curKind = initialKind || 'claude';
  let cliOpts = (typeof state !== 'undefined' && state?.cliOptions) || FALLBACK_CLI_OPTIONS;
  const initAcc = typeof getAccount === 'function' ? getAccount() : '';
  const initSaved = useSavedDefaults ? (initAcc ? readSavedAccountPref(initAcc, curKind) : readSavedCliDefaults(curKind)) : { model: '', effort: '', serviceTier: '' };
  const startModel = initialModel !== '' ? initialModel : initSaved.model;
  const startEffort = initialEffort !== '' ? initialEffort : initSaved.effort;
  const startTier = initialServiceTier !== '' ? initialServiceTier : (initSaved.serviceTier || '');
  modelByCli.set(curKind, startModel || '');
  effortByCli.set(curKind, startEffort || '');
  tierByCli.set(curKind, startTier || '');

  const currentModel = () => (modelIn && modelPick?.value === '__custom__' ? modelIn.value.trim() : (modelPick?.value || modelIn?.value || '').trim());
  const currentEffort = () => (effortSel?.value || '');
  const currentTier = () => curKind === 'codex' && fastChk && !fastChk.disabled ? tierByCli.get(curKind) || '' : '';
  const findModelMeta = (cfg, id) => {
    const list = cfg?.models || [];
    const target = id || cfg?.defaultModel || '';
    return list.find((m) => m.id === target) || null;
  };
  const updateEffortAndHint = (kind, cfg, selectedModelId, wantEffort) => {
    const meta = findModelMeta(cfg, selectedModelId);
    const refAgent = typeof inheritProjectAgent === 'function' ? inheritProjectAgent() : '';
    const sameProj = project && (!refAgent || refAgent === project.agent);
    if (effortSel) {
      const effInheritLabel = project
        ? project.autoModel && sameProj ? '프로젝트 자동 조절' : `상위/Project 기본값${project.effort && sameProj ? ` (${project.effort})` : ''}`
        : ((meta?.defaultEffort || cfg.defaultEffort) ? `CLI 기본값 (${meta?.defaultEffort || cfg.defaultEffort})` : 'CLI 기본값');
      const perModel = Array.isArray(meta?.efforts) && meta.efforts.length
        ? [{ id: '', label: effInheritLabel }, ...meta.efforts.filter((id) => id && EFFORT_LABELS[id]).map((id) => ({ id, label: EFFORT_LABELS[id] }))]
        : (cfg.efforts || [{ id: '', label: effInheritLabel }]);
      const eOpts = perModel.map((e, i) => [e.id, i === 0 ? effInheritLabel : (EFFORT_LABELS[e.id] || e.label)]);
      syncOptions(effortSel, eOpts);
      const we = String(wantEffort ?? '');
      effortSel.value = eOpts.some(([id]) => id === we) ? we : '';
      if (effortSel.disabled !== (eOpts.length <= 1)) effortSel.disabled = eOpts.length <= 1;
    }
    if (fastChk) {
      const fastRow = fastWrap || fastChk.closest('[data-fast-row]');
      const showFast = kind === 'codex' && meta?.supportsFast !== false;
      if (fastRow) fastRow.hidden = !showFast;
      fastChk.disabled = !showFast;
      fastChk.checked = showFast && currentTier() === 'fast';
      fastChk.dataset.tier = currentTier();
    }
    if (hintEl) {
      const base = kind === 'codex'
        ? (document.documentElement.lang === 'en'
          ? 'Codex: -m <model> · model_reasoning_effort applies automatically to planning & task terminals.'
          : 'Codex: -m <모델> · model_reasoning_effort 설정이 계획 생성 및 작업 터미널에 자동 적용됩니다.')
        : kind === 'claude'
          ? 'Claude Code: --model · --effort 옵션이 계획 생성 및 작업 터미널에 자동 적용됩니다.'
          : kind === 'agy'
            ? 'Antigravity CLI: --model · --effort 옵션이 계획 생성 및 작업 터미널에 자동 적용됩니다.'
            : 'Cursor는 CLI 기본 모델 설정을 사용합니다.';
      const cw = fmtCtxTokens(meta?.contextWindow);
      const mcw = fmtCtxTokens(meta?.maxContextWindow);
      const ctxNote = cw ? ` · 컨텍스트 ${cw}${mcw && mcw !== cw ? ` (최대 ${mcw})` : ''}` : '';
      const launch = document.documentElement.lang === 'en' ? 'These options apply to the new session.' : '새 세션에 적용할 모델과 추론 강도를 선택하세요.';
      hintEl.textContent = (hintEl.closest('.nt-launch') ? launch : base) + ctxNote;
    }
  };

  function syncOptions(select, choices) {
    const { options } = select;
    if (options.length === choices.length &&
        choices.every(([id, label], i) => options[i].value === id && options[i].textContent === label)) return;
    select.replaceChildren(...choices.map(([id, label]) => new Option(label, id)));
  }

  const paint = (kind, wantModel, wantEffort, keepCustom = false, wantTier = undefined) => {
    curKind = kind || 'claude';
    const cfg = cliOpts[curKind] || FALLBACK_CLI_OPTIONS[curKind] || { models: [], efforts: [{ id: '', label: 'CLI 기본값' }] };
    const refAgent = typeof inheritProjectAgent === 'function' ? inheritProjectAgent() : '';
    const sameProj = project && (!refAgent || refAgent === project.agent);
    const wm = String(wantModel ?? '');
    const known = (cfg.models || []).some((m) => m.id === wm);

    if (modelPick) {
      const inheritLabel = project
        ? project.autoModel && sameProj ? '프로젝트 자동 조절' : `상위/Project 기본값${project.model && sameProj ? ` (${project.model})` : ''}`
        : (cfg.defaultModel ? `CLI 기본값 (${cfg.defaultModel})` : 'CLI 기본값');
      const mOpts = [['', inheritLabel], ...(cfg.models || []).map((m) => [m.id, m.label])];
      if (!allowCustomModel && wm && !known) mOpts.push([wm, `${wm} (저장됨)`]);
      if (allowCustomModel) mOpts.push(['__custom__', '직접 입력…']);
      syncOptions(modelPick, mOpts);
      if (keepCustom && allowCustomModel) {
        modelPick.value = '__custom__';
      } else if (!wm) {
        modelPick.value = '';
        if (modelIn) { modelIn.value = ''; modelIn.style.display = 'none'; }
      } else if (known || !allowCustomModel) {
        modelPick.value = wm;
        if (modelIn) { modelIn.value = wm; modelIn.style.display = 'none'; }
      } else {
        modelPick.value = '__custom__';
        if (modelIn) { modelIn.value = wm; modelIn.style.display = ''; }
      }
    }

    if (fastChk && curKind === 'codex' && wantTier !== undefined) tierByCli.set(curKind, wantTier);
    updateEffortAndHint(curKind, cfg, modelPick?.value === '__custom__' ? modelIn?.value?.trim() || '' : (modelPick?.value || wm), wantEffort);
  };

  let dirty = false;
  const persist = () => {
    if (!persistDefaults) return;
    const account = typeof getAccount === 'function' ? getAccount() : '';
    saveAccountPref({ account, cli: curKind, model: currentModel(), effort: currentEffort(), serviceTier: currentTier() });
  };
  const emit = (commit = true) => {
    dirty = true;
    const m = currentModel();
    const ef = currentEffort();
    const st = currentTier();
    modelByCli.set(curKind, m);
    effortByCli.set(curKind, ef);
    tierByCli.set(curKind, st);
    if (commit) persist();
    onChange?.({ kind: curKind, model: m, effort: ef, serviceTier: st });
  };

  if (modelPick) {
    modelPick.addEventListener('change', () => {
      if (modelIn) {
        if (modelPick.value === '__custom__') {
          modelIn.style.display = '';
          modelIn.focus();
        } else {
          modelIn.style.display = 'none';
          modelIn.value = modelPick.value;
        }
      }
      if (curKind === 'agy' && effortSel) {
        const sm = /^(.+)-(low|medium|high|xhigh)$/i.exec(modelPick.value || '');
        if (sm && [...effortSel.options].some((o) => o.value === sm[2].toLowerCase())) {
          effortSel.value = sm[2].toLowerCase();
        }
      }
      const cfg = cliOpts[curKind] || FALLBACK_CLI_OPTIONS[curKind] || {};
      updateEffortAndHint(curKind, cfg, modelPick.value === '__custom__' ? '' : modelPick.value, effortSel?.value || '');
      emit(modelPick.value !== '__custom__');
    });
  }
  if (modelIn) {
    modelIn.addEventListener('input', () => emit(false));
    modelIn.addEventListener('change', persist);
  }
  if (effortSel) {
    effortSel.addEventListener('change', () => {
      if (curKind === 'agy' && modelPick && modelPick.value && modelPick.value !== '__custom__') {
        const ef = (effortSel.value === 'max' ? 'xhigh' : effortSel.value) || '';
        const sm = /^(.+)-(low|medium|high|xhigh)$/i.exec(modelPick.value);
        if (ef && sm) {
          const candidate = `${sm[1]}-${ef}`;
          if ([...modelPick.options].some((o) => o.value === candidate)) {
            modelPick.value = candidate;
            if (modelIn) modelIn.value = candidate;
          }
        }
      }
      emit();
    });
  }
  if (fastChk) {
    fastChk.addEventListener('change', () => {
      fastChk.dataset.tier = fastChk.checked ? 'fast' : 'default';
      tierByCli.set(curKind, fastChk.dataset.tier);
      emit();
    });
  }

  paint(curKind, startModel, startEffort, false, startTier);
  loadCliOptions().then((opts) => {
    if (!opts) return;
    cliOpts = opts;
    if (modelPick && !modelPick.isConnected) return;
    if (!dirty && useSavedDefaults && initialModel === '' && initialEffort === '') {
      const accNow = typeof getAccount === 'function' ? getAccount() : '';
      const srv = accNow ? readSavedAccountPref(accNow, curKind) : readSavedCliDefaults(curKind);
      paint(curKind, srv.model || currentModel(), srv.effort || currentEffort(), false, srv.serviceTier || currentTier());
    } else {
      paint(curKind, currentModel(), currentEffort(), dirty && modelPick?.value === '__custom__', currentTier());
    }
    onOptionsLoaded?.();
  });

  return {
    setCli(nextKind, nextModel = undefined, nextEffort = undefined, nextTier = undefined) {
      const k = nextKind || 'claude';
      modelByCli.set(curKind, currentModel());
      effortByCli.set(curKind, currentEffort());
      tierByCli.set(curKind, currentTier());
      const savedNext = useSavedDefaults ? readSavedCliDefaults(k) : { model: '', effort: '', serviceTier: '' };
      const wm = nextModel !== undefined ? nextModel : (modelByCli.has(k) ? modelByCli.get(k) : savedNext.model);
      const we = nextEffort !== undefined ? nextEffort : (effortByCli.has(k) ? effortByCli.get(k) : savedNext.effort);
      const wt = nextTier !== undefined ? nextTier : (tierByCli.has(k) ? tierByCli.get(k) : savedNext.serviceTier);
      modelByCli.set(k, wm);
      effortByCli.set(k, we);
      tierByCli.set(k, wt);
      paint(k, wm, we, false, wt);
    },
    syncFromTerm(nextKind, nextModel = '', nextEffort = '', nextTier = '') {
      const k = nextKind || curKind || 'claude';
      const wm = String(nextModel || '');
      const we = String(nextEffort || '');
      const wt = String(nextTier || '');
      modelByCli.set(k, wm);
      effortByCli.set(k, we);
      tierByCli.set(k, wt);
      dirty = false;
      paint(k, wm, we, false, wt);
    },
    repaintProject() {
      paint(curKind, currentModel(), currentEffort(), false, currentTier());
    },
    getValues() {
      return { kind: curKind, model: currentModel(), effort: currentEffort(), serviceTier: currentTier() };
    },
  };
}

function accountDisplayLabel(row,agent='',index=0) {
  const data = typeof row === 'string' ? {label:row} : row || {};
  const clean = value => {
    if (typeof value !== 'string') return '';
    const text = value.trim().replace(/^agyswap:/i,'').replace(/\s*[(<][^()<>]*@[^()<>]*[)>]/g,'').replace(/^([^@\s]+)@[^@\s]+$/,'$1').trim();
    if (!text || text.length>96 || /[@\\/\x00-\x1f]|(?:^|\s)(?:sk-|AIza|ya29\.|eyJ|Bearer\s|__cli__|acct-|oauth[:_]|api[_-]?key[:_])|^(?:auto|default|agy-cli|local)$/i.test(text)) return '';
    if (/^(?:(?:codex|claude|chatgpt|gemini|agy|account|acc)[._:-])?(?:[a-f\d-]{8,}|[a-z\d_+.-]{24,})$/i.test(text)) return '';
    return text;
  };
  const kind = agent || data.agent || '';
  const product = ({codex:'Codex',claude:'Claude',agy:'Gemini',gemini:'Gemini'})[kind] || '';
  const fallback = (product+' '+(document.documentElement.lang==='en'?'Account':'계정')+' '+(index+1)).trim();
  const label = [data.displayName,data.name,data.label,data.email,data.account].map(clean).find(Boolean) || fallback;
  const plan = clean(data.plan);
  return plan && !label.toLowerCase().includes(plan.toLowerCase()) ? label+' · '+plan : label;
}

function addLaunchAccounts(select,rows,agent) {
  for (const [index,row] of (rows || []).entries()) {
    if (!row.id) continue;
    const label=accountDisplayLabel(row,agent,index);
    if (row.sameAsDefault) {
      select.options[0].textContent=label;
      continue;
    }
    const option=new Option(label,row.id);
    if (row.googleLogin) option.dataset.googleLogin='1';
    option.disabled=row.selectable===false;
    select.add(option);
  }
}

function structuredChoices(rows,agent,preferred) {
  const alias=rows.find(row=>row.sameAsDefault && row.id===preferred) || rows.find(row=>row.sameAsDefault);
  const visible=rows.filter(row=>!row.sameAsDefault);
  if (alias) {
    const i=visible.findIndex(row=>row.id==='default');
    if (i>=0) visible[i]={...alias,id:preferred===alias.id?alias.id:'default'};
    else visible.push(alias);
  }
  return visible.map((row,i)=>accountChoiceOption(row,agent,i));
}

function accountChoiceLabel(row, agent, index) {
  const parts = [accountDisplayLabel(row, agent, index)];
  if (row.googleLogin) parts.push(isEnUI() ? 'Google sign-in' : 'Google 로그인');
  if (row.standby) parts.push(isEnUI() ? 'Standby' : '대기');
  else if (row.active) parts.push(isEnUI() ? 'Active' : '활성');
  if (row.selectable === false && !row.standby) parts.push(isEnUI() ? 'Unavailable' : '선택 불가');
  return parts.join(' · ');
}

function accountChoiceAllowed(row) {
  return !!row.id && row.selectable !== false && !row.standby && row.usable !== false;
}

function accountChoiceOption(row, agent, index) {
  const option = new Option(accountChoiceLabel(row, agent, index), row.id);
  option.disabled = !accountChoiceAllowed(row);
  return option;
}

function selectedAccountChoice(select) {
  // A pending request locks the select without invalidating its chosen account.
  const option = select.selectedOptions[0];
  return option?.disabled ? null : option;
}

function bindProjectAccounts(dialog, selected, project, initModel = '', initEffort = '', { readDefaults = false, ignoreAgent, initServiceTier = '' } = {}) {
  const agent = dialog.querySelector('[name=agent]');
  const account = dialog.querySelector('[name=account]');
  const status = dialog.querySelector('[data-account-status]');
  const meCtl = createCliModelEffortController({
    modelPick: dialog.querySelector('[name=modelPick]'),
    modelIn: dialog.querySelector('[name=model]'),
    effortSel: dialog.querySelector('[name=effort]'),
    fastChk: dialog.querySelector('[name=fastMode]'),
    hintEl: dialog.querySelector('[data-cli-opt-hint]'),
    project,
    initialKind: agent.value || project?.agent || 'codex',
    initialModel: initModel || '',
    initialEffort: initEffort || '',
    initialServiceTier: initServiceTier || '',
    useSavedDefaults: readDefaults && !initModel && !initEffort,
    persistDefaults: false,
    inheritProjectAgent: () => agent.value,
  });

  let version = 0;
  const selectedByCli = new Map();
  let activeCli;
  if (account) {
    account.addEventListener('change', () => {
      const k = agent.value || project?.agent || 'codex';
      selectedByCli.set(k, account.value);
    });
  }

  const refresh = async () => {
    const load = ++version;
    if (ignoreAgent?.(agent.value)) return;
    const kind = agent.value || project?.agent || 'codex';
    const inherited = !!(project && kind === (project.agent || 'codex'));
    const defaults = inherited ? 'inherit' : readDefaults ? readSavedCliDefaults(kind).account : '';
    const fallback = defaults === 'default' || defaults.startsWith('__cli__:') ? '' : defaults;
    if (!activeCli) {
      selectedByCli.set(kind, selected ?? fallback);
    } else {
      selectedByCli.set(activeCli, account.value);
    }
    activeCli = kind;
    const preferred = selectedByCli.get(kind) ?? fallback;
    const options = [new Option('이 PC의 CLI 로그인', '')];
    if (inherited) options.unshift(new Option('Project 기본 계정', 'inherit'));
    const paint = (value = preferred) => {
      account.replaceChildren(...options);
      const choice = options.find(o => !o.disabled && o.value === value) || options.find(o => !o.disabled);
      account.selectedIndex = options.indexOf(choice);
    };
    paint();
    meCtl.setCli(kind);
    status.textContent = '등록 계정 불러오는 중…';
    try {
      const r = await api('/api/projects/accounts?agent=' + encodeURIComponent(kind));
      if (load !== version || !dialog.isConnected) return;
      meCtl.repaintProject();
      if (!Array.isArray(r.accounts)) throw new Error('계정 목록을 불러올 수 없습니다.');
      for (const [index, row] of r.accounts.entries()) {
        const option = accountChoiceOption(row, kind, index);
        if (row.sameAsDefault) {
          const base=options.find(o=>o.value==='');
          if (base) {
            base.textContent=option.textContent;
            if (preferred===row.id) base.value=row.id;
            continue;
          }
        }
        if (inherited && row.id === project.account && option.disabled) options[0].disabled = true;
        const i = options.findIndex(o => o.value === row.id);
        if (i >= 0) options[i] = option; else options.push(option);
      }
      paint(selectedByCli.get(kind) ?? preferred);
      status.textContent = r.accounts.length ? `등록 계정 ${r.accounts.length}개` : '등록된 추가 계정이 없어 이 PC의 CLI 로그인을 사용할 수 있습니다.';
    } catch (e) { if (load === version) status.textContent = e.message; }
  };
  agent.addEventListener('change', refresh);
  refresh();
}

function fmtPlanElapsed(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function runPlanWithProgress(hostEl, cliName, apiCall, initialStage) {
  const startedAt = Date.now();
  let curStage = initialStage || `${cliName} 실행 중…`;
  let curPct = 10;
  let curLogs = [];

  const paintProgress = () => {
    if (!hostEl || !hostEl.isConnected) return;
    const elapsed = Date.now() - startedAt;
    const autoPct = Math.min(88, Math.round(12 + (elapsed / 1000) * 1.6));
    const pct = Math.max(curPct, autoPct);
    const logsHTML = curLogs.length
      ? `<div class="pj-plan-log">${curLogs.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`
      : '';
    hostEl.innerHTML = `<div class="pj-plan-prog">
      <div class="pj-plan-prog-top">
        <span class="pj-plan-stage"><span class="dot busy"></span><b>${esc(cliName)}</b> · ${esc(curStage)}</span>
        <span class="pj-plan-time mono">${fmtPlanElapsed(elapsed)} · ${pct}%</span>
      </div>
      <div class="pj-plan-bar"><i style="width:${pct}%"></i></div>
      ${logsHTML}
    </div>`;
  };

  paintProgress();
  const tickTimer = setInterval(paintProgress, 500);
  const pollTimer = setInterval(async () => {
    try {
      const st = await api('/api/projects/plan/status');
      if (st?.active) {
        if (st.stage) curStage = st.stage;
        if (typeof st.pct === 'number') curPct = Math.max(curPct, st.pct);
        if (Array.isArray(st.logs)) curLogs = st.logs;
        paintProgress();
      }
    } catch {}
  }, 700);

  try {
    const r = await apiCall();
    return { r, elapsedMs: Date.now() - startedAt };
  } finally {
    clearInterval(tickTimer);
    clearInterval(pollTimer);
  }
}

function projectTaskSizeField(size) {
  return `<label class="pj-task-size" title="세부 분해는 카드당 최대 12개 항목으로 나눕니다. 파일 단독 검증은 테스트와 함께 시작하며, 검토 요청은 설정한 동시 한도를 따릅니다.">작업 크기<select name="taskSize">
    <option value="detailed">세부 분해 · 병렬 검증</option>
    <option value="auto"${size === 'auto' ? ' selected' : ''}>결과별 자동</option>
    <option value="single"${size === 'single' ? ' selected' : ''}>한 카드</option>
    <option value="parallel"${size === 'parallel' ? ' selected' : ''}>독립 작업 우선</option>
  </select></label>`;
}

function projectDependencyCycle(tasks) {
  const byId = new Map(tasks.map(t => [t.id,t]));
  const seen = new Set(), path = new Set();
  function visit(id) {
    if (path.has(id)) {
      const chain = [...path];
      return chain.slice(chain.indexOf(id)).concat(id).map(key => byId.get(key).title || key).join(' → ');
    }
    if (seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    path.add(id);
    for (const dep of byId.get(id).after || []) {
      const cycle = visit(dep);
      if (cycle) return cycle;
    }
    path.delete(id);
  }
  for (const task of tasks) {
    const cycle = visit(task.id);
    if (cycle) return cycle;
  }
}

function projectPlanSummary(tasks, limit) {
  const cycle = projectDependencyCycle(tasks);
  if (cycle) return '<p class="err" role="alert">선행 작업 순환 · ' + esc(cycle) + '</p>';
  const first = tasks.filter(t => !t.after.length && !t.planTarget);
  const ready = first.length;
  const names = new Map(), waits = [];
  const key = path => path.replaceAll('\\', '/').replace(/\/+$/, '').normalize('NFC').toLowerCase() + '/';
  for (const t of first) {
    if (!t.writePaths) continue;
    const files = t.writePaths.map(key);
    const owner = [...names].find(([file]) => files.some(f => file.startsWith(f) || f.startsWith(file)));
    if (owner) waits.push(esc(owner[1].title) + ' → ' + esc(t.title) + ' · ' + esc(owner[0].slice(0, -1)));
    else for (const file of files) names.set(file, t);
  }
  const missing = first.filter(t => !t.writePaths).length;
  const checks = tasks.reduce((n, t) => n + (t.checks?.length || 0), 0);
  if (!ready && !checks) return '';
  const blocked = tasks.filter(t => t.after.length).length;
  const count = ready - waits.length - missing;
  return `<p class="ums">${checks ? `세부 검증 ${checks}개 · ` : ''}선행 조건 없는 새 작업 ${ready}개 · 선행 작업 필요 ${blocked}개</p>`
    + (first.length > 1 ? `<p class="ums">경로가 독립적인 후보 ${count}개${missing ? ` · 담당 미지정 ${missing}개` : ''} · 실제 배정은 작업 폴더와 동시 한도에 따릅니다.</p>` : '')
    + (typeof projectRoundComparison === 'function' ? projectRoundComparison(tasks, limit) : '')
    + (waits.length ? `<details><summary>담당 경로 겹침 · 순차 실행 ${waits.length}개</summary><ul>${waits.map(s => '<li>' + s + '</li>').join('')}</ul></details>` : '');
}

function projectPlanSelection(tasks, selectedIds) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const selected = new Set(selectedIds);
  const needed = new Set(selected);
  for (const id of needed) {
    for (const prerequisite of byId.get(id)?.after || []) needed.add(prerequisite);
  }
  return {
    selected: tasks.filter(task => selected.has(task.id)),
    missing: tasks.filter(task => needed.has(task.id) && !selected.has(task.id)),
  };
}

function renderProjectPlanChanges(preview, tasks, previousSelection, limit) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const restored = previousSelection && new Set(previousSelection);
  preview.removeAttribute('role');
  preview.innerHTML = `<strong tabindex="-1">카드 변경 초안 · ${tasks.length}개</strong>
    <div data-plan-comparison></div>
    <p>적용할 카드를 선택하세요. 새 카드는 등록만 합니다.</p>
    <p data-plan-selection role="status" tabindex="-1"></p>
    <button type="button" class="btn-sm" data-plan-prerequisites hidden>필요한 선행 카드 함께 선택</button>
    <ol>${tasks.map(task => {
      const target = task.planTarget;
      const checked = restored ? restored.has(task.id) : !target;
      return `<li><label class="pj-plan-choice"><input type="checkbox" name="planTask" value="${esc(task.id)}"${checked ? ' checked' : ''}>
        <b>${target ? '기존 카드 수정' : '새 카드'} · ${esc(task.title)}</b></label>
        <details><summary>작업 내용 보기</summary><p>${esc(task.detail)}</p></details>
        ${projectAISelection(task.aiChoice)}${projectChecksHTML(task)}
        ${target ? `<details><summary>수정 전 내용 보기</summary><b>${esc(target.title)}</b><p>${esc(target.detail)}</p></details>` : ''}
        ${task.after.length ? `<small>선행 제안 · ${task.after.map(id => esc(byId.get(id)?.title || id)).join(', ')}</small>` : ''}</li>`;
    }).join('')}</ol>`;
  const inputs = [...preview.querySelectorAll('[name=planTask]')];
  const status = preview.querySelector('[data-plan-selection]');
  const button = preview.querySelector('[data-plan-prerequisites]');
  const getSelection = () => projectPlanSelection(tasks, inputs.filter(input => input.checked).map(input => input.value));
  const updateSelection = () => {
    const { selected, missing } = getSelection();
    const edits = selected.filter(task => task.planTarget).length;
    const count = selected.length ? `선택 · 새 카드 ${selected.length - edits}개 · 수정 ${edits}개` : '적용할 카드를 하나 이상 선택하세요.';
    const text = missing.length ? `${count}. 필요한 선행 카드 · ${missing.map(task => task.title).join(', ')}` : count;
    if (status.textContent !== text) status.textContent = text;
    button.hidden = !missing.length;
    const summary = preview.querySelector('[data-plan-comparison]');
    summary.innerHTML = missing.length ? '' : projectPlanSummary(selected, limit);
  };
  const notifySelection = () => {
    updateSelection();
    preview.dispatchEvent(new Event('project-plan-selection-change'));
  };
  inputs.forEach(input => input.addEventListener('change', notifySelection));
  button.onclick = () => {
    const missingIds = new Set(getSelection().missing.map(task => task.id));
    inputs.forEach(input => { if (missingIds.has(input.value)) input.checked = true; });
    notifySelection();
    status.focus();
  };
  updateSelection();
  preview.querySelector('strong').focus();
}

function applyProjectPlanChanges(latest, tasks, selectedIds, version) {
  const ids = new Set(selectedIds);
  const proposed = new Map(tasks.map(task => [task.id, task]));
  const selected = tasks.filter(task => ids.has(task.id));
  if (!selected.length) throw new Error('적용할 카드를 하나 이상 선택하세요.');
  const cycle = projectDependencyCycle(selected);
  if (cycle) throw new Error('선행 작업 순환 · ' + cycle);
  const edits = new Map(), additions = [];
  for (const { planTarget, ...task } of selected) {
    const missing = task.after.find(id => !ids.has(id));
    if (missing) throw new Error(`「${task.title}」의 선행 제안 「${proposed.get(missing)?.title || missing}」도 선택하세요.`);
    if (planTarget) {
      const current = latest.tasks.find(item => item.id === planTarget.id);
      if (!current || current.stage !== 'planned' || current.termId || current.lastRun || (current.version || '') !== version
        || current.title !== planTarget.title || current.detail !== planTarget.detail
         || JSON.stringify(current.writePaths) !== JSON.stringify(planTarget.writePaths)
        || JSON.stringify(current.checks) !== JSON.stringify(planTarget.checks)) return null;
      edits.set(current.id, { ...current, aiChoice:task.aiChoice, title: task.title, detail: task.detail, ...(task.checks && { checks: task.checks }),
        ...(task.writePaths && { writePaths: task.writePaths }) });
    } else {
      additions.push({ ...task, version, autoExclude: true, after: task.after.map(id => proposed.get(id)?.planTarget?.id || id) });
    }
  }
  return [...latest.tasks.map(task => edits.get(task.id) || task), ...additions];
}

async function previewProjectPlan(dialog, draft, showPreview, limit) {
  const preview = dialog.querySelector('[data-plan-preview]');
  if (!draft.goal.trim()) throw new Error('목표·완료 기준을 먼저 입력하세요.');
  const agent = draft.execution?.plan?.agent || draft.agent;
  if (agent==='cursor' || draft.reviewChanges || draft.execution?.plan) {
    const status = await api('/api/projects/plan/status', { requireOk: true });
    if(agent==='cursor' && !status.cursorPlan) {
      const panel=dialog.querySelector('[data-project-execution]');
      if(panel)panel.open=true;
      const options=dialog.querySelector('.pj-project-options');
      if(options)options.open=true;
      throw Error('이 서버에서 Cursor 설계를 사용할 수 없습니다. 실행 설정에서 설계용 CLI 또는 API를 지정하세요.');
    }
    if (draft.execution?.plan && !status.executionTargets) throw new Error('실행기 지정은 최신 Hub 서버에서 사용할 수 있습니다.');
    if ((draft.reviewChanges && !status.reviewChanges) || (draft.newVersionPlan && !status.newVersionPlan) || (draft.sourceVersion && !status.sourceVersionPlan)) {
      throw new Error('카드 변경 초안은 최신 Hub 서버가 실행된 후에 사용할 수 있습니다.');
    }
  }

  const cliName = typeof projectApiName === 'function' ? projectApiName(agent) : providerName(agent);
  try {
    preview.setAttribute('role', 'status');
    const { r, elapsedMs } = await runPlanWithProgress(
      preview,
      cliName,
      () => api('/api/projects/plan', { method: 'POST', body: draft }),
      `${cliName} 실행 중…`,
    );
    if (!Array.isArray(r.tasks) || !r.tasks.length) throw new Error(r.error || '작업 흐름을 불러올 수 없습니다.');
    if (!showPreview) {
      preview.innerHTML = `<div class="pj-plan-prog done"><div class="pj-plan-prog-top"><span class="pj-plan-stage"><b>✓ 작업 ${r.tasks.length}개 생성 완료</b> · 저장 중…</span><span class="pj-plan-time mono">${fmtPlanElapsed(elapsedMs)} · 100%</span></div><div class="pj-plan-bar"><i style="width:100%"></i></div></div>`;
      return r.tasks;
    }
    if (draft.reviewChanges) renderProjectPlanChanges(preview, r.tasks, null, limit);
    else preview.innerHTML = `<strong tabindex="-1">작업 흐름 초안 · ${r.tasks.length}개</strong>${projectPlanSummary(r.tasks, limit)}<ol>${r.tasks.map(t => `<li><details><summary>${esc(t.title)}</summary><p>${esc(t.detail)}</p></details>${projectAISelection(t.aiChoice)}${projectChecksHTML(t)}${t.after.length ? `<small>선행 작업 · ${t.after.map(id => esc(r.tasks.find(x => x.id === id)?.title)).join(', ')}</small>` : ''}</li>`).join('')}</ol>`;
    if (r.autoSelection) {
      const info = document.createElement('p');
      info.className = 'ums';
      info.textContent = r.autoSelection.available ? 'AI가 작업별 모델과 추론 수준을 선택했습니다.' : '모델 목록이 없습니다. 실행 전 CLI를 확인하거나 카드에서 직접 지정하세요.';
      preview.prepend(info);
    }
    preview.scrollIntoView({ block: 'nearest' });
    return r.tasks;
  } catch (e) {
    preview.textContent = '';
    throw e;
  }
}
