'use strict';

const $ = (id) => document.getElementById(id);

function setNotice(text, isError = false) {
  const el = $('runNotice');
  if (!text) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = text;
  el.style.borderColor = isError ? 'rgba(231, 76, 60, 0.5)' : 'var(--border)';
  el.classList.remove('hidden');
}

function makeChip(label, ok, detail) {
  const span = document.createElement('span');
  span.className = `badge ${ok ? 'badge-ok' : 'badge-warn'}`;
  span.textContent = `${ok ? '✓' : '!'} ${label}${detail ? `: ${detail}` : ''}`;
  return span;
}

async function api(pathname, options) {
  const res = await fetch(pathname, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

async function refreshStatus() {
  try {
    const data = await api('/api/status');
    const env = data.env;

    const badge = $('gwBadge');
    if (data.installing) {
      badge.className = 'badge badge-warn';
      badge.textContent = '설치/준비 중';
    } else if (env.gatewayHealthy) {
      badge.className = 'badge badge-ok';
      badge.textContent = `실행 중 (:${env.gatewayPort})`;
    } else if (data.process?.alive) {
      badge.className = 'badge badge-warn';
      badge.textContent = '초기화 중';
    } else {
      badge.className = 'badge badge-idle';
      badge.textContent = '중지됨';
    }

    const isInstalled = env.execMode === 'docker' ? env.dockerRepoReady : env.openclaw.found && env.nodeCompatible;
    $('btnInstall').classList.toggle('hidden', Boolean(isInstalled) && !data.installing);
    $('btnInstall').disabled = Boolean(data.installing) || Boolean(isInstalled);
    $('btnInstall').textContent = data.installing ? '설치 중...' : '설치/준비';
    $('btnStart').disabled = env.gatewayHealthy || !env.readyToStart || Boolean(data.installing);
    $('btnStop').disabled = !env.gatewayHealthy && !data.process?.alive;
    $('btnOpenOrigin').href = env.gatewayUrl;
    $('btnOpenOrigin').classList.toggle('hidden', !env.gatewayHealthy);

    const chips = $('envChips');
    chips.innerHTML = '';
    chips.append(
      makeChip('실행 모드', true, env.execMode === 'docker' ? 'Docker 격리' : '로컬 직접 실행'),
      makeChip(
        'OpenClaw',
        env.openclaw.found,
        env.openclaw.found ? `${env.openclaw.version || '설치됨'} (${env.openclaw.source})` : '미설치'
      )
    );
    if (env.execMode === 'docker') {
      chips.append(
        makeChip('Docker', env.dockerOk, env.dockerOk ? '실행 중' : '미실행'),
        makeChip('저장소', env.dockerRepoReady, env.dockerRepoReady ? '확인됨' : '미준비')
      );
    } else {
      chips.append(makeChip('Node 24.16+', env.nodeCompatible, env.nodeVersion || '미확인'));
    }

    $('envHint').textContent = env.missing.length
      ? `준비 필요: ${env.missing.join(' · ')}`
      : env.execMode === 'docker'
        ? `Docker 작업 경로: ${env.dockerRepoDir}`
        : `OpenClaw 경로: ${env.openclaw.entry || env.openclaw.bin}`;
  } catch (err) {
    setNotice(err.message, true);
  }
}

async function refreshLogs() {
  try {
    const data = await api('/api/openclaw/logs?lines=100');
    $('logBox').textContent = data.log || '(아직 기록된 로그가 없습니다)';
  } catch (err) {
    $('logBox').textContent = err.message;
  }
}

$('btnInstall').addEventListener('click', async () => {
  try {
    setNotice('OpenClaw 설치/준비를 시작했습니다. 아래 로그를 확인하세요.');
    await api('/api/openclaw/install', { method: 'POST' });
    await Promise.all([refreshStatus(), refreshLogs()]);
  } catch (err) {
    setNotice(err.message, true);
  }
});

$('btnStart').addEventListener('click', async () => {
  try {
    setNotice('OpenClaw Gateway를 시작하는 중입니다...');
    await api('/api/openclaw/start', { method: 'POST' });
    setNotice('Gateway 시작 요청을 전송했습니다.');
    await Promise.all([refreshStatus(), refreshLogs()]);
  } catch (err) {
    setNotice(err.message, true);
  }
});

$('btnStop').addEventListener('click', async () => {
  try {
    await api('/api/openclaw/stop', { method: 'POST' });
    setNotice('Gateway를 중지했습니다.');
    await Promise.all([refreshStatus(), refreshLogs()]);
  } catch (err) {
    setNotice(err.message, true);
  }
});

$('btnRefresh').addEventListener('click', () => {
  refreshStatus();
  refreshLogs();
});

$('btnLogs').addEventListener('click', refreshLogs);

$('btnSkills').addEventListener('click', async () => {
  try {
    $('skillsBox').textContent = '조회 중...';
    const data = await api('/api/openclaw/skills');
    $('skillsBox').textContent = data.output || '(등록된 스킬이 없습니다)';
  } catch (err) {
    $('skillsBox').textContent = err.message;
  }
});

async function refreshOutputs() {
  try {
    const data = await api('/api/openclaw/outputs');
    $('outputsBox').textContent = data.outputs?.length
      ? data.outputs.map((o) => `${o.name} (${o.size}B)\n  ${o.path}`).join('\n')
      : '(저장된 산출물이 없습니다)';
  } catch (err) {
    $('outputsBox').textContent = err.message;
  }
}

$('btnOutputs').addEventListener('click', refreshOutputs);

$('promptForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const prompt = $('promptInput').value.trim();
  if (!prompt) return;
  const rawExtra = $('dataInput').value.trim();
  let dataPayload = undefined;
  let files = [];
  if (rawExtra) {
    if (rawExtra.startsWith('{') || rawExtra.startsWith('[')) {
      try { dataPayload = JSON.parse(rawExtra); } catch { dataPayload = rawExtra; }
    } else if (rawExtra.includes('\\') || rawExtra.includes('/')) {
      files = rawExtra.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    } else {
      dataPayload = rawExtra;
    }
  }
  try {
    $('btnRun').disabled = true;
    setNotice('OpenClaw 비서에게 작업을 실행 중입니다...');
    let res = await fetch('/api/openclaw/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt, files, data: dataPayload }),
    });
    let data = await res.json().catch(() => ({}));
    if (res.status === 409 && data.approvalRequired) {
      if (!window.confirm(`${data.error}\n\n계속 실행할까요?`)) {
        setNotice('고위험 작업 실행을 취소했습니다.');
        return;
      }
      res = await fetch('/api/openclaw/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, files, data: dataPayload, confirmed: true }),
      });
      data = await res.json().catch(() => ({}));
    }
    if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
    $('outputBox').textContent = data.output || '(출력 없음)';
    setNotice(data.outputFile ? `작업 완료 (산출물 저장: ${data.outputName})` : '작업 실행이 완료되었습니다.');
    await refreshOutputs();
  } catch (err) {
    setNotice(err.message, true);
  } finally {
    $('btnRun').disabled = false;
  }
});

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('promptInput').value = btn.getAttribute('data-preset') || '';
    $('promptInput').focus();
  });
});

$('btnCopyCli').addEventListener('click', async () => {
  const text = $('cliSnippet').textContent;
  await navigator.clipboard?.writeText(text).catch(() => {});
  setNotice('세션 호출 명령어를 복사했습니다.');
});

let vaultState = { skills: [], mcps: [], enabledSkills: new Set(), enabledMcps: new Set() };

function updateBindingMeta() {
  const el = $('vaultBindingMeta');
  if (el) el.textContent = `스킬 ${vaultState.enabledSkills.size} · MCP ${vaultState.enabledMcps.size}`;
}

function renderVaultBindings() {
  const q = ($('vaultSearch')?.value || '').trim().toLowerCase();
  const sBox = $('vaultSkillList');
  const mBox = $('vaultMcpList');
  if (!sBox || !mBox) return;

  const renderGroup = (box, items, selectedSet, emptyMsg) => {
    box.innerHTML = '';
    const filtered = items.filter((it) => {
      const name = String(it?.name || it?.id || '').toLowerCase();
      const desc = String(it?.description || '').toLowerCase();
      return !q || name.includes(q) || desc.includes(q);
    });
    if (!filtered.length) {
      box.textContent = emptyMsg;
      return;
    }
    for (const it of filtered) {
      const key = String(it.name || it.id || '');
      if (!key) continue;
      const lbl = document.createElement('label');
      lbl.className = 'vault-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedSet.has(key);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedSet.add(key);
        else selectedSet.delete(key);
        updateBindingMeta();
      });
      const textWrap = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'vault-item-title';
      title.textContent = key;
      textWrap.appendChild(title);
      if (it.description) {
        const desc = document.createElement('div');
        desc.className = 'vault-item-desc';
        desc.textContent = String(it.description).slice(0, 70);
        textWrap.appendChild(desc);
      }
      lbl.append(cb, textWrap);
      box.appendChild(lbl);
    }
  };

  renderGroup(sBox, vaultState.skills, vaultState.enabledSkills, '표시할 스킬이 없습니다.');
  renderGroup(mBox, vaultState.mcps, vaultState.enabledMcps, '표시할 MCP가 없습니다.');
  updateBindingMeta();
}

async function refreshVaultBindings() {
  try {
    const d = await api('/api/assistant/vault-options');
    vaultState.skills = Array.isArray(d.skills) ? d.skills : [];
    vaultState.mcps = Array.isArray(d.mcps) ? d.mcps : [];
    vaultState.enabledSkills = new Set(Array.isArray(d.enabledSkills) ? d.enabledSkills : []);
    vaultState.enabledMcps = new Set(Array.isArray(d.enabledMcps) ? d.enabledMcps : []);
    renderVaultBindings();
    if (!d.hubReachable) setNotice('Hub 서버에 연결되지 않아 기존 볼트 목록을 불러오지 못했습니다.');
  } catch (err) {
    if ($('vaultSkillList')) $('vaultSkillList').textContent = err.message;
  }
}

$('vaultSearch')?.addEventListener('input', renderVaultBindings);

$('btnSaveBindings')?.addEventListener('click', async () => {
  const btn = $('btnSaveBindings');
  btn.disabled = true;
  try {
    await api('/api/assistant/bindings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        enabledSkills: [...vaultState.enabledSkills],
        enabledMcps: [...vaultState.enabledMcps],
      }),
    });
    setNotice(`비서용 스킬 ${vaultState.enabledSkills.size}개, MCP ${vaultState.enabledMcps.size}개를 저장했습니다.`);
  } catch (err) {
    setNotice(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

refreshStatus();
refreshLogs();
refreshOutputs();
refreshVaultBindings();
setInterval(refreshStatus, 4000);
