// ---------- account switch drawer (accessible via session/terminal ⋯ menu) ----------
document.addEventListener('click', (e) => {
  const mt = e.target.closest('[data-mermaid-toggle]');
  if (mt) {
    e.stopPropagation();
    const card = mt.closest('.mermaid-card');
    const host = card?.querySelector('.mermaid-host');
    const srcEl = card?.querySelector('.mermaid-src');
    if (host && srcEl) {
      const showSrc = srcEl.hidden;
      srcEl.hidden = !showSrc;
      host.hidden = showSrc;
      mt.textContent = showSrc ? '다이어그램 보기' : '코드 보기';
    }
    return;
  }
  const pc = e.target.closest('[data-preview-code]');
  if (pc) {
    e.stopPropagation();
    const blk = pc.closest('.codeblk');
    const host = blk?.querySelector('.mermaid-host');
    const pre = blk?.querySelector('.mermaid-src') || blk?.querySelector('.mdpre');
    const code = host ? (host.dataset.mermaidSrc || '') : (pre?.textContent || '');
    const lang = pc.dataset.previewCode || 'html';
    if (code) window.ACH_PREVIEW?.openCode({ lang, code });
    return;
  }
  const cb = e.target.closest('[data-copy-code]');
  if (cb) {
    e.stopPropagation();
    const blk = cb.closest('.codeblk');
    const pre = blk?.querySelector('.mermaid-src') || blk?.querySelector('.mdpre');
    if (pre) copyText(pre.textContent);
  }
}, true);
async function runSwitchRequest(payload) {
  let res = await api('/api/switch', { method: 'POST', body: payload });
  if (res.busy && confirm('세션이 작업 중입니다. 중단(Esc)하고 전환할까요?')) {
    res = await api('/api/switch', { method: 'POST', body: { ...payload, interrupt: true } });
  }
  if (res.stuck && confirm(res.error)) {
    res = await api('/api/switch', { method: 'POST', body: { ...payload, interrupt: true, force: true } });
  }
  return res;
}

const recommendedSwitches = new Set();
async function switchRecommended(sid, termId = '', button = null) {
  const key = sid || `term:${termId}`;
  if (recommendedSwitches.has(key)) return;
  recommendedSwitches.add(key);
  const before = button?.innerHTML;
  if (button) { button.disabled = true; button.textContent = '추천 계정 확인 중…'; }
  try {
    const res = await runSwitchRequest({ sessionId: sid || undefined, termId: termId || undefined,
      account: 'auto', sameAgentOnly: true, cont: true });
    if (!res.ok) {
      if (res.busy) return;
      toast(res.error || '계정을 전환하지 못했습니다.', 6000, 'danger');
      return;
    }
    await refreshOverview();
    if (res.term) select({ kind: 'term', id: res.term.id });
    if (res.followUpSubmitted === false) {
      toast(`계정은 전환됐지만 작업 재개 입력은 확인하지 못했습니다: ${res.deliveryError || '터미널을 확인하세요.'}`, 8000, 'danger');
      return;
    }
    toast(`${res.account?.label || '추천 계정'} 계정으로 전환하고 작업을 이어갑니다.`);
  } catch (e) { toast(e.message || '계정 전환 요청에 실패했습니다.', 6000, 'danger'); }
  finally {
    recommendedSwitches.delete(key);
    if (button?.isConnected) { button.disabled = false; button.innerHTML = before; }
  }
}

async function openSwitch(sid, termId = '', { workHandoff = false, artifactPath = '' } = {}) {
  const d = openDrawer({
    title: workHandoff ? '다른 CLI로 이어하기' : '다른 계정 · 에이전트로 이어하기',
    bodyHTML: '<div id="swBody">AI 사용량 및 계정 확인 중…</div>',
    footerHTML: '<button data-drw-close>취소</button><button class="primary" id="swGo" disabled>이어하기</button>',
    width: 520,
  });
  const r = await api(`/api/switch/candidates?id=${encodeURIComponent(sid)}${termId ? `&term=${encodeURIComponent(termId)}` : ''}`).catch((e) => ({ error: e.message }));
  if (r?.accountPrefs && typeof syncServerAccountPrefs === 'function') syncServerAccountPrefs(r.accountPrefs);
  const body = $('#swBody', d);
  if (!d.isConnected) return;
  if (r.error || !r.candidates) { body.innerHTML = `<div class="err">${esc(r.error || '후보를 불러오지 못함')}</div>`; return; }
  const s = state.live.find((x) => x.sessionId === sid);
  const srcAgent = r.sourceAgent || 'claude';
  const agentName = (a) => (a === 'codex' ? 'Codex' : a === 'agy' ? 'Antigravity / Gemini' : 'Claude Code');
  const pct = (v) => (v === null || v === undefined ? '<span class="up">?</span>' : `${bar(v, true)}<span class="up ${level(v)}">${Math.max(0, Math.round(100 - v))}%</span>`);
  const rowHTML = (c) => `<label class="swrow${c.usable && !c.current ? '' : ' dis'}" data-agent="${esc(c.agent || 'claude')}">
        <input type="radio" name="acc" value="${esc(c.id)}" data-agent="${esc(c.agent || 'claude')}" ${c.best ? 'checked' : ''} ${c.usable && !c.current ? '' : 'disabled'}>
        <span class="swl" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${agentIcon(c.agent || 'claude')}
          <span>${esc(c.label)}</span>
          ${c.current ? `<span class="badge">${c.sameAccount ? '현재와 같은 계정' : '현재 실행 중'}</span>` : (c.active ? '<span class="badge ok">● AGY 활성</span>' : '')}
          ${c.best ? '<span class="badge c">가장 여유</span>' : ''}
        </span>
        <span class="swm">5h ${pct(c.fiveH)}</span><span class="swm">주 ${pct(c.weekly)}</span></label>`;
  const samePlat = workHandoff ? [] : r.candidates.filter((c) => !c.agent || c.agent === srcAgent);
  const crossPlat = r.candidates.filter((c) => c.agent && c.agent !== srcAgent);
  if (workHandoff && !crossPlat.some(c => c.usable && !c.current)) {
    body.textContent = '이어갈 수 있는 다른 CLI 계정이 없습니다.';
    return;
  }
  const meFieldsHTML = `<div class="pj-me-grid" style="margin:8px 0 2px">
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)">모델
      <select name="modelPick"></select>
      <input name="model" maxlength="120" placeholder="모델 ID 직접 입력" style="display:none;margin-top:4px">
    </label>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)">추론 성능
      <select name="effort"></select>
    </label>
  </div><small data-cli-opt-hint class="ums" style="margin:0 0 4px"></small>`;
  body.innerHTML = `
    ${s?.limit ? `<div class="err" style="padding:0 0 6px">${esc(s.limit.text)}</div>` : ''}
    ${workHandoff ? `<p>마지막 요청과 작업 폴더의 Git 변경을 전달합니다.${artifactPath ? ' 열린 산출물도 함께 전달합니다.' : ''}</p>` : '<div class="empty" style="padding:0 0 4px">숫자는 남은 한도(%) 기준입니다. 같은 플랫폼은 그대로 재개하고, 다른 플랫폼은 직전 맥락(handoff)을 자동 인계합니다.</div>'}
    <div class="swlist">
      ${samePlat.length ? `<div class="swgrp-hd">같은 플랫폼 · 즉시 재개</div>${samePlat.map(rowHTML).join('')}` : ''}
      ${crossPlat.length ? `<div class="swgrp-hd">다른 플랫폼 · 맥락 교차 인계</div>${crossPlat.map(rowHTML).join('')}` : ''}
    </div>
    ${meFieldsHTML}
    ${workHandoff ? '' : `<div class="row" style="gap:14px;padding:6px 0 2px;flex-wrap:wrap">
      <span class="ums" style="font-weight:600;color:var(--text)">열기 위치:</span>
      <label class="row" style="gap:5px"><input type="radio" name="swMode" value="dashboard" checked> 대시보드 터미널</label>
      <label class="row" style="gap:5px"><input type="radio" name="swMode" value="external"> 외부 Windows 콘솔 창</label>
    </div>
    <label class="row"><input type="checkbox" id="swCont" checked> 전환 후 즉시 “계속 진행해” 자동 실행 (교차 플랫폼은 미체크여도 맥락 파일은 항상 전달)</label>
    <label class="row" id="swSkipRow"><input type="checkbox" id="swSkip" checked> YOLO 모드 자동 승인으로 실행 (Claude · Codex · Antigravity)</label>`}
    <div id="swHint" class="empty" style="padding:4px 0 0"></div>`;
  const goBtn = $('#swGo', d);
  if (workHandoff && !$('input[name=acc]:checked:enabled', d)) $('input[name=acc]:enabled', d).checked = true;
  if (goBtn) goBtn.disabled = !r.candidates.some((c) => c.best);
  const initSelAcc = $('input[name=acc]:checked', d);
  const initSelAgent = initSelAcc?.dataset.agent || srcAgent;
  const swMeCtl = typeof createCliModelEffortController === 'function'
    ? createCliModelEffortController({
      modelPick: d.querySelector('[name=modelPick]'),
      modelIn: d.querySelector('[name=model]'),
      effortSel: d.querySelector('[name=effort]'),
      hintEl: d.querySelector('[data-cli-opt-hint]'),
      initialKind: initSelAgent,
      getAccount: () => $('input[name=acc]:checked', d)?.value || '',
    })
    : null;
  const updateHint = () => {
    const sel = $('input[name=acc]:checked', d);
    if (goBtn) goBtn.disabled = !sel;
    const targetAgent = sel?.dataset.agent || srcAgent;
    const accSaved = (sel?.value && typeof readSavedAccountPref === 'function') ? readSavedAccountPref(sel.value, targetAgent) : null;
    if (accSaved) swMeCtl?.setCli(targetAgent, accSaved.model, accSaved.effort);
    else swMeCtl?.setCli(targetAgent);
    const mode = $('input[name=swMode]:checked', d)?.value || 'dashboard';
    const whereTxt = mode === 'external' ? '새 Windows 외부 콘솔 창' : '대시보드 터미널';
    const skipRow = $('#swSkipRow', d);
    if (skipRow) skipRow.style.display = (targetAgent === 'claude' || targetAgent === 'agy') ? 'flex' : 'none';
    const hint = $('#swHint', d);
    if (!hint) return;
    if (targetAgent !== srcAgent) {
      hint.innerHTML = isEnUI()
        ? `<b>${esc(agentName(srcAgent))} → ${esc(agentName(targetAgent))} handoff:</b> Saves recent conversation context to <code>handoff.md</code>, then starts a ${esc(agentName(targetAgent))} session in ${whereTxt} with it.`
        : `<b>${esc(agentName(srcAgent))} → ${esc(agentName(targetAgent))} 교차 이동:</b> 최근 대화 맥락을 요약 파일(<code>handoff.md</code>)로 저장한 뒤 ${whereTxt}에서 ${esc(agentName(targetAgent))} 세션을 시작하여 자동으로 전달합니다.`;
    } else if (r.fresh) {
      hint.textContent = isEnUI()
        ? `This terminal has no conversation yet; starting fresh in the same folder (${whereTxt}) with the selected account.`
        : `아직 대화가 없는 터미널이라, 같은 폴더(${whereTxt})에서 고른 계정으로 새로 시작합니다.`;
    } else if (r.live) {
      hint.textContent = isEnUI()
        ? `Closes the running session (${r.where || 'no window'}) and continues the same conversation in ${whereTxt}.`
        : `실행 중인 세션(${r.where || '창 없음'})을 종료한 뒤 ${whereTxt}에서 같은 대화를 이어갑니다.`;
    } else {
      hint.textContent = isEnUI()
        ? `Continues this conversation with the selected account in ${whereTxt}.${r.stale ? ' · Usage data may be stale' : ''}`
        : `선택한 계정으로 ${whereTxt}에서 대화를 이어 실행합니다.${r.stale ? ' · 사용량 값이 오래됐을 수 있음' : ''}`;
    }
  };
  d.querySelectorAll('input[name=acc], input[name=swMode]').forEach((el) => (el.onchange = updateHint));
  updateHint();
  $('#swGo', d).onclick = async () => {
    const acc = $('input[name=acc]:checked', d)?.value;
    if (!acc) return;
    const openMode = $('input[name=swMode]:checked', d)?.value || 'dashboard';
    const meVals = swMeCtl ? swMeCtl.getValues() : { model: '', effort: '' };
    const targetAg = $('input[name=acc]:checked', d)?.dataset.agent || srcAgent;
    if (typeof saveAccountPref === 'function') saveAccountPref({ account: acc, cli: targetAg, model: meVals.model, effort: meVals.effort });
    else if (typeof saveCliDefaults === 'function') saveCliDefaults(targetAg, { account: acc, model: meVals.model, effort: meVals.effort });
    const go = $('#swGo', d); go.disabled = true; go.textContent = '전환 중…';
    const payload = {
      sessionId: sid || undefined,
      termId: termId || undefined,
      account: acc,
      model: meVals.model,
      effort: meVals.effort,
      cont: workHandoff || $('#swCont', d).checked,
      skip: workHandoff ? false : ($('#swSkip', d)?.checked ?? true),
      ...(workHandoff && { workHandoff, artifactPath }),
      openMode,
    };
    let res;
    try { res = workHandoff ? await api('/api/switch', { method: 'POST', body: payload }) : await runSwitchRequest(payload); }
    catch (e) { res = { ok: false, error: e.message }; }
    if (!res.ok) { go.disabled = false; go.textContent = '이어하기'; if (!res.busy) body.insertAdjacentHTML('afterbegin', `<div class="err" style="padding:0 0 8px">${esc(res.error)}</div>`); return; }
    d.close();
    await refreshOverview();
    const shortLabel = (res.account?.label || acc).replace(/@.*/, '');
    if (res.external) {
      toast(`${shortLabel} 계정으로 외부 콘솔 창에서 이어서 실행했습니다`);
    } else if (res.term) {
      select({ kind: 'term', id: res.term.id });
      if (workHandoff && res.followUpSubmitted === false) {
        toast(res.deliveryError || '이어하기 요청의 전달을 확인하지 못했습니다.', 8000, 'danger');
        return;
      }
      toast(`${shortLabel}${res.crossPlatform ? ' (교차 인계)' : ''} 계정으로 이어서 실행`);
    }
  };
}

// ---------- GPU / resource queue ----------
const fmtMB = (m) => (m >= 1024 ? `${(m / 1024).toFixed(1)}G` : `${Math.round(m)}M`);
async function refreshGpu() {
  try { state.gpu = await api('/api/gpu'); } catch { return; }
  for (const el of document.querySelectorAll('[data-gpu-job-metrics]')) {
    const id = el.dataset.gpuJobMetrics;
    const t = [...(state.gpu.active || []), ...(state.gpu.waiting || [])].find((job) => job.id === id);
    if (t) el.innerHTML = gpuJobMetricsHTML(t, t.status === 'waiting');
  }
  renderSide();
  refreshHomeWidgets();
  if (state.sel.kind === 'gpu') paintGpu();
}

function gpuJobDevice(key, q) {
  const [host, index] = String(key || '').split(':');
  if (!host || host === 'any') return '이 PC에서 자동 배정';
  if (host === 'auto') return '로컬·원격 자동 배정';
  const device = (q.gpus || []).find((g) => g.key === key);
  const name = device?.server || (q.servers || []).find((s) => s.id === host)?.name || (host === 'local' ? '이 PC' : host);
  return [name, /^\d+$/.test(index) ? `GPU ${index}` : '', device?.name].filter(Boolean).join(' · ');
}

function assignedGpu(t, q) {
  const d = t.device;
  return d ? [d.host === 'local' ? '이 PC' : d.server, `GPU ${d.index}`, d.name].filter(Boolean).join(' · ') : gpuJobDevice(t.gpu, q);
}

function gpuJobPhase(t) {
  const phases = {
    staging: '입력 전송', launching: '실행 준비', running: '실행', fetching: '결과 회수',
    fetchFailed: '결과 회수 실패', completed: '완료', failed: '작업 실패',
  };
  return phases[t.phase] || (t.status === 'waiting' ? '대기' : t.status === 'granted' ? '실행' : t.status === 'cancelled' ? '취소됨' : '해제됨');
}

function gpuCleanup(t) {
  switch (t.cleanupStatus) {
    case 'retained': return `${'임시 데이터 보관 중'} · ${new Date(t.retainUntil).toLocaleString(uiLocale())}까지`;
    case 'pending': return '임시 데이터 정리 대기';
    case 'cleaned': return '임시 데이터 정리 완료';
    case 'cleanupFailed': return `${'임시 데이터 정리 실패'} · ${t.cleanupError || ''}`;
    case 'unconfirmed': return '원격 종료 미확인 · 임시 데이터 보관';
    case 'unmanaged': return '원격 작업 폴더 유지';
    default: return '';
  }
}

function gpuJobMetricsHTML(t, isWaiting) {
  const q = state.gpu || {};
  const device = (q.gpus || []).find((g) => g.key === t.gpu);
  const keys = isWaiting && t.lanes?.length ? t.lanes : [t.gpu];
  const reservation = t.exclusive ? '전용 사용' : t.memMB > 0 ? fmtMB(t.memMB) : '미지정';
  const usage = Number.isFinite(t.jobVramMB) ? fmtMB(t.jobVramMB) : '미측정';
  return `<div class="drw-kv"><span>요청한 장치</span><b>${esc(gpuJobDevice(t.asked || t.gpu, q))}</b></div>
    <div class="drw-kv"><span>${isWaiting ? '배정 후보' : '배정 GPU'}</span><b>${esc(isWaiting ? keys.map(key => gpuJobDevice(key, q)).join(' / ') : assignedGpu(t, q))}</b></div>
    <div class="drw-kv"><span>작업 단계</span><b>${esc(gpuJobPhase(t))}</b></div>
    <div class="drw-kv"><span>예약 VRAM</span><b>${reservation}</b></div>
    ${isWaiting ? '' : `<div class="drw-kv"><span>작업 실측 VRAM</span><b>${usage}</b></div>
      <div class="drw-kv"><span>GPU 전체 메모리</span><b>${device?.totalMB > 0 && Number.isFinite(device.usedMB) ? `${fmtMB(device.usedMB)} / ${fmtMB(device.totalMB)}` : '미측정'}</b></div>`}`;
}
function openGpuHelpDrawer() {
  const body = `
    <div class="empty" style="padding:0">세션·에이전트에서 GPU 대기열을 통해 작업을 안전하게 예약/실행합니다.</div>
    <pre class="mdpre">ccd gpu run --mem 20G --label exp-003 -- python train.py   # 차례가 되면 실행, 끝나면 자동 해제
ccd gpu run --exclusive -- python big_job.py              # GPU 전체를 혼자 사용
ccd gpu request --mem 8G --wait  →  ccd gpu release &lt;id&gt;  # 직접 잡고 놓기
ccd gpu                                                  # 상태·대기열 (GPU별 줄)
ccd gpu plan --mem 12G --est 2h                          # GPU별 시작·종료 예상</pre>
    <div class="empty" style="padding:0"><b>끼워넣기(Backfill):</b> 맨 앞 작업의 예상 시작 시각 전에 끝나거나 자리를 남기는 작업만 먼저 실행합니다. 예상 시간은 행의 시계 버튼 또는 <code>--est 90m</code>으로 설정하세요.</div>`;
  openDrawer({ title: 'GPU 대기열 CLI 사용법', bodyHTML: body, width: 540 });
}
function openGpuJobDrawer(t, isWaiting) {
  if (!t) return;
  const mins = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  const who = t.requester?.title || (t.requester?.pid ? `pid ${t.requester.pid}` : '알 수 없음');
  const body = `
    <div>
      <div class="drw-kv"><span>상태</span><b>${isWaiting ? `대기 중 (${t.position}번째 · ${mins(t.waitedMs)})` : `사용 중 (${mins(Date.now() - t.grantedAt)})`}</b></div>
      <div data-gpu-job-metrics="${esc(t.id)}">${gpuJobMetricsHTML(t, isWaiting)}</div>
      <div class="drw-kv"><span>요청 세션</span><b>${esc(who)}</b></div>
      ${t.expectedStart ? `<div class="drw-kv"><span>예상 시작</span><b>${esc(new Date(t.expectedStart).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }))}</b></div>` : ''}
      ${!isWaiting ? `<div class="drw-kv"><span>시작 시각</span><b>${t.startedAt || (!t.phase && t.grantedAt) ? esc(new Date(t.startedAt || t.grantedAt).toLocaleTimeString(uiLocale())) : '미측정'}</b></div>
        <div class="drw-kv"><span>예상 종료</span><b>${t.expectedEnd ? esc(new Date(t.expectedEnd).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })) : '미측정'}${t.expectedEnd && t.estSource === 'learned' ? ' (학습됨)' : ''}</b></div>` : ''}
      ${t.adopted ? '<div class="drw-kv"><span>감지 방식</span><b>대기열 밖 프로세스 자동 등록</b></div>' : ''}
      ${t.backfilled ? '<div class="drw-kv"><span>배정</span><b>끼워넣기(Backfill)</b></div>' : ''}
    </div>
    ${t.command ? `<div class="drw-sec"><div class="drw-lbl">실행 명령</div><pre class="mdpre">${esc(t.command)}</pre></div>` : ''}`;
  const foot = `
    <button class="danger ghost" data-dg="release">${t.adopted ? '등록 해제' : isWaiting ? '대기 취소' : '예약 해제'}</button>
    <span class="sp"></span>
    ${isWaiting && t.position > 1 ? '<button data-dg="top">맨 앞으로</button>' : ''}
    <button class="primary" data-dg="est">${ICO.clock} 예상 시간</button>`;
  const d = openDrawer({ title: t.label || t.id, bodyHTML: body, footerHTML: foot, width: 460 });
  d.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-dg]')?.dataset.dg;
    if (!a) return;
    if (a === 'est') {
      d.close();
      return openEstimateDialog({
        title: '예상 시간 설정',
        onSubmit: async (v) => {
          const r = await api('/api/gpu/est', { method: 'POST', body: /^\d{1,2}:\d{2}$/.test(v) ? { id: t.id, until: v } : { id: t.id, est: v } });
          toast(r.ok ? `예상 ${r.estMin}분으로 설정` : r.error, 4000, r.ok ? 'default' : 'danger');
          refreshGpu();
        },
      });
    }
    if (a === 'release' && !confirm('대기열에서 빼시겠어요? 실행 중인 프로세스는 종료되지 않습니다.')) return;
    d.close();
    await api(a === 'top' ? '/api/gpu/priority' : '/api/gpu/release', { method: 'POST', body: { id: t.id, byUser: true } });
    refreshGpu();
  });
}

function openGpuDeviceDrawer(g) {
  if (!g) return;
  const ext = Math.max(0, g.usedMB - g.leasedMB), freeMB = Math.max(0, g.totalMB - g.usedMB);
  const memPct = g.totalMB ? Math.round((g.usedMB / g.totalMB) * 100) : 0;
  const seg = (mb, cls) => g.totalMB ? `<i class="${cls}" style="width:${(mb / g.totalMB) * 100}%"></i>` : '';
  const procList = (g.activeProcs?.length ? g.activeProcs : g.procs) || [];
  const clkInfo = [g.pstate ? `${g.pstate}${/^P[358]$/i.test(g.pstate) ? ' (절전 유휴)' : ''}` : '', g.clockMHz ? `${g.clockMHz}${g.maxClockMHz ? '/' + g.maxClockMHz : ''} MHz` : ''].filter(Boolean).join(' · ');
  const body = `
    <div class="um"><div class="umt"><span>GPU 코어 사용률</span><span class="up ${level(g.util)}">${g.util}%</span></div>${bar(g.util)}</div>
    <div class="um"><div class="umt"><span>VRAM · ${fmtMB(g.usedMB)} / ${fmtMB(g.totalMB)} (여유 ${fmtMB(freeMB)})</span><span class="up ${level(memPct)}">${memPct}%</span></div>
      ${g.leasedMB > 0
        ? `<span class="ubar gstack">${seg(Math.min(g.leasedMB, g.usedMB), 'lease')}${seg(ext, 'ext')}</span>
           <div class="ums"><span class="lg lease"></span>대기열 예약 ${fmtMB(g.leasedMB)} · <span class="lg ext"></span>기타 ${fmtMB(ext)}</div>`
        : bar(memPct)}</div>
    <div>
      ${Number.isFinite(g.cpuPct) ? `<div class="drw-kv"><span>서버 CPU</span><b>${g.cpuPct}% (${g.cpuCores}코어, load ${g.cpuLoad})${Number.isFinite(g.ramTotalMB) && !g.unified ? ` · RAM ${(g.ramUsedMB / 1024).toFixed(0)}/${(g.ramTotalMB / 1024).toFixed(0)} GB` : ''}</b></div>` : ''}
      ${Number.isFinite(g.tempC) ? `<div class="drw-kv"><span>온도</span><b>${g.tempC}°C${g.hot ? ' (과열 — 배정 보류)' : ''}</b></div>` : ''}
      ${g.powerW != null ? `<div class="drw-kv"><span>소비 전력</span><b>${g.powerW}W${g.powerLimitW ? ` / ${g.powerLimitW}W` : ''}</b></div>` : ''}
      ${clkInfo ? `<div class="drw-kv"><span>클럭 상태</span><b>${esc(clkInfo)}</b></div>` : ''}
    </div>
    <div class="drw-sec">
      <div class="drw-lbl">활성 GPU 프로세스 (${procList.length})</div>
      ${procList.length ? procList.map((p) => `<div class="drw-kv"><span>${esc(p.name)}</span><b>${p.sm ? `${p.sm}%` : p.memMB ? fmtMB(p.memMB) : '실행 중'}</b></div>`).join('') : '<div class="empty" style="padding:0">활성 프로세스 없음</div>'}
    </div>`;
  openDrawer({ title: `${g.server ? g.server + ' · ' : ''}GPU ${g.index} · ${g.name}`, bodyHTML: body, footerHTML: '<button data-drw-close>닫기</button>', width: 460 });
}

function viewGpu() {
  setBar('');
  $('#view')._lastGpuHtml = '';
  $('#view').onclick = async (e) => {
    const sysTab = e.target.closest('[data-systab]');
    if (sysTab) return activateSystemTab(sysTab);
    if (e.target.closest('#btnGpuHelp')) return openGpuHelpDrawer();
    const gr = e.target.closest('#btnGpuRefresh');
    if (gr) {
      gr.disabled = true;
      await refreshGpu();
      if (gr.isConnected) gr.disabled = false;
      toast('GPU 대기열 및 장치 상태를 갱신했습니다');
      return;
    }
    const tabBtn = e.target.closest('[data-gtab]');
    if (tabBtn) {
      state.gpuTab = tabBtn.dataset.gtab;
      paintGpu();
      return $(`[role="tab"][data-gtab="${state.gpuTab}"]`)?.focus({ preventScroll: true });
    }
    const hostTabBtn = e.target.closest('[data-ghost-tab]');
    if (hostTabBtn) {
      state.gpuHostTab = hostTabBtn.dataset.ghostTab;
      paintGpu();
      return $(`[role="tab"][data-ghost-tab="${CSS.escape(state.gpuHostTab)}"]`)?.focus({ preventScroll: true });
    }
    if (e.target.closest('[data-gpu-add-srv]')) {
      return openGpuServerDrawer();
    }
    const editSrv = e.target.closest('[data-gpu-edit-srv]');
    if (editSrv) {
      e.stopPropagation();
      const srv = (state.gpu?.servers || []).find((x) => x.id === editSrv.dataset.gpuEditSrv);
      if (srv) return openGpuServerDrawer(srv);
    }
    const probeSrv = e.target.closest('[data-gpu-probe-srv]');
    if (probeSrv) {
      e.stopPropagation();
      const id = probeSrv.dataset.gpuProbeSrv;
      probeSrv.disabled = true;
      try {
        const r = await api('/api/gpu/servers', { method: 'POST', body: { action: 'probe', id } });
        toast(r.reachable ? `${id} 연결 및 자원 측정 완료` : `${id}: ${r.error || '연결 실패'}`, 4000, r.reachable ? 'default' : 'danger');
        await refreshGpu();
      } finally {
        if (probeSrv.isConnected) probeSrv.disabled = false;
      }
      return;
    }
    const goProj = e.target.closest('[data-gpu-go-proj]');
    if (goProj) {
      e.stopPropagation();
      return select({ kind: 'projects', id: goProj.dataset.gpuGoProj, tab: 'resources' });
    }
    const goGrp = e.target.closest('[data-gpu-go-grp]');
    if (goGrp) {
      e.stopPropagation();
      const gid = goGrp.dataset.gpuGoGrp;
      await select({ kind: 'home' });
      setTimeout(() => document.querySelector(`[data-home-grp-card="${CSS.escape(gid)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
      return;
    }
    const rcliProbe = e.target.closest('[data-rcli-probe]');
    if (rcliProbe) {
      e.stopPropagation();
      const id = rcliProbe.dataset.rcliProbe;
      rcliProbe.disabled = true;
      try {
        const r = await api('/api/remote-cli/probe', { method: 'POST', body: { id, force: true } });
        state.remoteCliProbes = state.remoteCliProbes || {};
        state.remoteCliProbes[id] = r;
        toast(r?.ok ? `${id} 원격 CLI 상태 확인 완료` : `${id}: ${r?.error || '연결 실패'}`, 4000, r?.ok ? 'default' : 'danger');
        if (typeof viewGpu === 'function') viewGpu();
      } finally {
        if (rcliProbe.isConnected) rcliProbe.disabled = false;
      }
      return;
    }
    const rcliInstall = e.target.closest('[data-rcli-install]');
    if (rcliInstall) {
      e.stopPropagation();
      const id = rcliInstall.dataset.rcliHost;
      const cli = rcliInstall.dataset.rcliInstall;
      rcliInstall.disabled = true;
      const origTxt = rcliInstall.textContent;
      rcliInstall.textContent = '설치 중…';
      try {
        const r = await api('/api/remote-cli/install', { method: 'POST', body: { id, cli } });
        state.remoteCliProbes = state.remoteCliProbes || {};
        if (r?.probe) state.remoteCliProbes[id] = r.probe;
        toast(r?.ok ? `${id}에 ${cli} 설치 완료` : `${cli} 설치 실패: ${r?.error || '알 수 없는 오류'}`, 5000, r?.ok ? 'default' : 'danger');
        if (typeof viewGpu === 'function') viewGpu();
      } finally {
        if (rcliInstall.isConnected) { rcliInstall.disabled = false; rcliInstall.textContent = origTxt; }
      }
      return;
    }
    const delSrv = e.target.closest('[data-gpu-del-srv]');
    if (delSrv) {
      e.stopPropagation();
      const id = delSrv.dataset.gpuDelSrv;
      if (!confirm(`원격 서버 '${id}'를 목록에서 삭제할까요?`)) return;
      await api('/api/gpu/servers', { method: 'POST', requireOk: true, body: { action: 'delete', id } });
      if (state.gpuHostTab === id) state.gpuHostTab = 'overview';
      toast(`원격 서버 '${id}'를 삭제했습니다`);
      return refreshGpu();
    }
    const tg = e.target.closest('[data-gtoggle]');
    if (tg) {
      e.stopPropagation();
      const on = tg.dataset.on !== '1';
      const offMsg = isEnUI()
        ? `Turn ${tg.dataset.gtoggle} OFF? No new jobs will be assigned; running jobs will continue.`
        : `${tg.dataset.gtoggle}을(를) OFF로 바꿀까요? 새 작업을 배정하지 않습니다. 이미 실행 중인 작업은 그대로 계속됩니다.`;
      if (!on && !confirm(offMsg)) return;
      await api('/api/gpu/toggle', { method: 'POST', body: { key: tg.dataset.gtoggle, enabled: on } });
      toast(`${tg.dataset.gtoggle} → ${on ? 'ON (사용 가능)' : 'OFF (배정 중지)'}`);
      return refreshGpu();
    }
    const b = e.target.closest('[data-gact]');
    if (b) {
      e.stopPropagation();
      const { gact, id } = b.dataset;
      if (gact === 'fetch') {
        b.disabled = true;
        const result = await api('/api/gpu/fetch', { method: 'POST', body: { id } }).catch(error => ({ error: error.message }));
        toast(result.error || '결과 회수를 다시 시작했습니다', 4000, result.error ? 'danger' : 'default');
        if (b.isConnected) b.disabled = false;
        return refreshGpu();
      }
      if (gact === 'est') {
        return openEstimateDialog({
          title: '예상 시간 설정',
          onSubmit: async (v) => {
            const r = await api('/api/gpu/est', { method: 'POST', body: /^\d{1,2}:\d{2}$/.test(v) ? { id, until: v } : { id, est: v } });
            toast(r.ok ? `예상 ${r.estMin}분으로 설정` : r.error, 4000, r.ok ? 'default' : 'danger');
            refreshGpu();
          },
        });
      }
      if (gact === 'release' && !confirm('대기열에서 빼시겠어요? 실행 중인 프로세스는 종료되지 않습니다. 자동 등록된 작업은 다시 등록되지 않습니다.')) return;
      await api(gact === 'top' ? '/api/gpu/priority' : '/api/gpu/release', { method: 'POST', body: { id, byUser: true } });
      return refreshGpu();
    }
    const jRow = e.target.closest('[data-gjob]');
    if (jRow) {
      const q = state.gpu || {};
      const id = jRow.dataset.gjob;
      const act = (q.active || []).find((x) => String(x.id) === id);
      if (act) return openGpuJobDrawer(act, false);
      const wait = (q.waiting || []).find((x) => String(x.id) === id);
      if (wait) return openGpuJobDrawer(wait, true);
    }
    const dCard = e.target.closest('[data-gdev]');
    if (dCard) {
      const g = (state.gpu?.gpus || []).find((x) => String(x.key || x.index) === dCard.dataset.gdev);
      if (g) openGpuDeviceDrawer(g);
    }
  };
  paintGpu();
}
function paintGpu() {
  const q = state.gpu;
  const sysTop = systemTopHTML('gpu', `<button class="ghost btn-sm" id="btnGpuHelp">${ICO.help} CLI 사용법</button><button class="btn-sm" id="btnGpuRefresh" title="GPU 대기열 및 장치 상태 지금 갱신">${ICO.refresh} 새로고침</button>`);
  if (!q) return replaceTabbedContent($('#view'), `<div class="sys-shell">${sysTop}<div class="sys-body"><div class="page-wrap"><div class="empty">불러오는 중…</div></div></div></div>`);
  const tab = state.gpuTab || 'queue';
  const mins = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  const sw = (key, on) => `<button class="sw ${on ? 'on' : ''}" data-gtoggle="${esc(key)}" data-on="${on ? 1 : 0}" title="사용 가능 여부"><i></i>${on ? 'ON' : 'OFF'}</button>`;

  const ram = q.ram?.totalMB ? q.ram : null;
  const ramUsed = ram ? Math.max(0, ram.totalMB - ram.freeMB) : 0;
  const ramPct = ram ? Math.round((ramUsed / ram.totalMB) * 100) : 0;
  const cpuUtil = q.cpu?.util ?? 0;
  const active = q.active || [], waiting = q.waiting || [], history = q.history || [];
  const validGpus = (q.gpus || []).filter((g) => g.index >= 0);

  const gpuTab = (id, label, shortLabel, count) => `<button role="tab" data-gtab="${id}" aria-selected="${tab === id}" tabindex="${tab === id ? 0 : -1}" class="${tab === id ? 'on' : ''}" title="${label}"><span class="sys-lbl-full">${label}</span><span class="sys-lbl-sm">${shortLabel}</span> <span class="badge" style="margin-left:4px">${count}</span></button>`;
  const tabs = `<div class="tablist gpu-tabs" role="tablist" data-keyboard-tabs aria-label="GPU 대기열 보기">
    ${gpuTab('queue', '작업 대기열', '대기열', active.length + waiting.length)}
    ${gpuTab('devices', 'GPU · 서버 장치', '장치', validGpus.length + (q.servers?.length || 0))}
    ${gpuTab('history', '최근 기록', '기록', history.length)}
  </div>`;

  let content = '';
  if (tab === 'queue') {
    const qRow = (t, isWaiting) => `<div class="m-row" data-gjob="${esc(t.id)}">
      <span class="dot ${isWaiting ? 'busy' : 'idle'}"></span>
      <div class="m-row-main">
        <div class="m-row-t">${esc(t.label || t.id)}</div>
        <div class="m-row-s">${esc(gpuJobPhase(t))} · ${esc(isWaiting ? gpuJobDevice(t.gpu, q) : assignedGpu(t, q))}</div>
        <div class="m-row-s">${t.exclusive ? '전용' : t.memMB > 0 ? `${'예약 VRAM'} ${fmtMB(t.memMB)}` : 'VRAM 예약 미지정'}${!isWaiting ? ` · ${'작업 실측 VRAM'} ${Number.isFinite(t.jobVramMB) ? fmtMB(t.jobVramMB) : '미측정'}` : ''} · ${isWaiting ? `대기 ${mins(t.waitedMs)}` : `사용 ${mins(Date.now() - t.grantedAt)}`}</div>
      </div>
      <div class="m-row-end">
        <button class="ghost icon-btn btn-sm" data-gact="est" data-id="${esc(t.id)}" aria-label="예상 시간 설정" title="예상 시간 설정">${ICO.clock}</button>
        <button class="danger ghost btn-sm" data-gact="release" data-id="${esc(t.id)}">${t.adopted ? '등록 해제' : isWaiting ? '취소' : '해제'}</button>
      </div>
    </div>`;
    content = !active.length && !waiting.length ? `<div class="h-empty-card">
      <h2>GPU 작업이 없습니다</h2>
      <span>${validGpus.length ? `감지된 GPU ${validGpus.length}개 · 사용 가능 ${validGpus.filter((g) => g.enabled !== false).length}개` : '감지된 GPU가 없습니다'}</span>
      <button type="button" class="btn-sm" data-gtab="devices">GPU · 서버 장치 보기</button>
    </div>` : `<h1 class="sr-only">GPU 대기열</h1>
      <section class="sheet">
        <div class="sheet-hd"><h2>사용 중 <span class="badge c">${active.length}</span></h2><span class="ums" style="margin:0">항목 클릭 시 상세 정보</span></div>
        ${active.map((t) => qRow(t, false)).join('') || '<div class="empty" style="padding:20px 16px">현재 GPU를 사용 중인 작업이 없습니다.</div>'}
      </section>
      <section class="sheet">
        <div class="sheet-hd"><h2>대기 중 <span class="badge">${waiting.length}</span></h2></div>
        ${waiting.map((t) => qRow(t, true)).join('') || '<div class="empty" style="padding:20px 16px">대기 중인 작업이 없습니다.</div>'}
      </section>`;
  } else if (tab === 'devices') {
    const serverList = q.servers || [];
    const activeHost = serverList.some((s) => s.id === state.gpuHostTab) ? state.gpuHostTab : 'overview';
    const hostTabBtn = (id, label, dotCls = '') => `<button role="tab" data-ghost-tab="${esc(id)}" aria-selected="${activeHost === id}" tabindex="${activeHost === id ? 0 : -1}" class="${activeHost === id ? 'on' : ''}">${dotCls ? `<span class="dot ${dotCls}" style="margin-right:5px"></span>` : ''}${esc(label)}</button>`;
    const hostTabs = `<div class="row gpu-host-bar" style="align-items:center;gap:8px;margin:8px 0">
      <div class="tablist gpu-host-tabs" role="tablist" data-keyboard-tabs aria-label="컴퓨터별 자원 보기">
        ${hostTabBtn('overview', '전체 · 이 PC')}
        ${serverList.map((s) => hostTabBtn(s.id, s.name || s.id, s.reachable == null ? 'dead' : s.reachable ? 'idle' : 'busy')).join('')}
      </div>
    </div>`;
    const addRemoteRow = `<div class="row" style="justify-content:flex-end;margin:6px 0 12px"><button type="button" class="primary btn-sm" data-gpu-add-srv>${ICO.plus || '+'} 원격 GPU 서버 추가</button></div>`;

    const shortModel = (name) => String(name || 'GPU').replace(/NVIDIA |GeForce /gi, '').trim();
    const gpuListHTML = (list) => {
      if (!list.length) return '';
      return `<div class="gpu-list">${list.map((g) => {
        const memPct = g.totalMB ? Math.round((g.usedMB / g.totalMB) * 100) : 0;
        const dotCls = g.error ? 'dead' : g.util >= 80 ? 'busy' : 'idle';
        const sub = g.error
          ? `<span class="ums" style="color:var(--danger);margin:0">${esc(g.error)}</span>`
          : `<span class="ums" style="margin:0">VRAM ${fmtMB(g.usedMB)}/${fmtMB(g.totalMB)}${Number.isFinite(g.tempC) ? ` · ${g.tempC}°C${g.hot ? ' · 과열' : ''}` : ''}</span>`;
        const bars = g.error ? '' : `<div class="gpu-list-bars">
          <div class="gpu-list-bar"><span class="gpu-list-lbl">코어</span>${bar(g.util, true)}<span class="up ${level(g.util)}">${g.util}%</span></div>
          <div class="gpu-list-bar"><span class="gpu-list-lbl">VRAM</span>${bar(memPct, true)}<span class="up ${level(memPct)}">${memPct}%</span></div>
        </div>`;
        return `<div class="gpu-list-row" data-gdev="${esc(g.key || g.index)}" role="button" tabindex="0">
          <span class="dot ${dotCls}"></span>
          <div class="gpu-list-main">
            <div class="gpu-list-top"><b>GPU ${g.index} · ${esc(shortModel(g.name))}</b>${sub}</div>
            ${bars}
          </div>
          <div class="gpu-list-end">${g.host === 'local' ? sw(g.key, g.enabled !== false) : ''}<span class="ico">${ICO.chevRight}</span></div>
        </div>`;
      }).join('')}</div>`;
    };

    if (activeHost === 'overview') {
      const cpuCard = q.cpu ? `<div class="ucard compact">
        <div class="uh">${ICO.gpu}<b>CPU</b><span class="up ${level(cpuUtil)}" style="width:auto;font-size:14px;font-weight:700">${cpuUtil}%</span></div>
        ${bar(cpuUtil)}
        <div class="ums">${esc(q.cpu.model || '로컬 프로세서')}</div>
      </div>` : '';
      const ramCard = ram ? `<div class="ucard compact">
        <div class="uh">${ICO.gpu}<b>RAM</b><span class="up ${level(ramPct)}" style="width:auto;font-size:14px;font-weight:700">${ramPct}%</span></div>
        ${bar(ramPct)}
        <div class="ums">${fmtMB(ramUsed)} / ${fmtMB(ram.totalMB)} (여유 ${fmtMB(ram.freeMB)})</div>
      </div>` : '';
      const localGpus = validGpus.filter((g) => g.host === 'local');
      const localGroup = `<section class="sheet" style="margin-bottom:14px">
        <div class="sheet-hd">
          <div><h2>이 PC <span class="badge c">로컬</span></h2></div>
          <span class="ums" style="margin:0">${localGpus.length ? `GPU ${localGpus.length}개` : '로컬 GPU 없음'}</span>
        </div>
        ${(cpuCard || ramCard) ? `<div style="padding:12px 16px"><div class="ugrid-sys" style="margin:0">${cpuCard}${ramCard}</div></div>` : ''}
        ${gpuListHTML(localGpus) || `<div style="padding:12px 16px"><div class="err" style="margin:0">${esc(q.error || 'GPU를 찾지 못함 (nvidia-smi)')}</div></div>`}
      </section>`;

      const groupsForHost = (hid) => ((state.sessionGroups?.groups) || []).filter((g) => Array.isArray(g.resources) && g.resources.some((r) => r.hostId === hid));
      const projectsForHost = (hid) => (state.projects || []).filter((p) => Array.isArray(p.resources) && p.resources.some((r) => r.hostId === hid));
      const linkedProjBadges = (hid) => {
        const gList = groupsForHost(hid);
        const pList = projectsForHost(hid);
        if (!gList.length && !pList.length) return '';
        const gHtml = gList.map((g) => `<button type="button" class="badge c" data-gpu-go-grp="${esc(g.id)}" style="cursor:pointer" title="홈에서 세션 그룹 리소스 보기"><span style="width:7px;height:7px;border-radius:50%;background:${esc(g.color || 'var(--accent)')};display:inline-block;margin-right:4px"></span>${esc(g.name)} ↗</button>`).join('');
        const pHtml = pList.map((p) => `<button type="button" class="badge" data-gpu-go-proj="${esc(p.id)}" style="cursor:pointer" title="프로젝트 리소스 보기">${esc(p.name)} ↗</button>`).join('');
        return `<div class="row" style="gap:5px;flex-wrap:wrap;margin-top:4px;align-items:center"><span class="ums" style="margin:0;font-size:11.5px">사용 중:</span>${gHtml}${pHtml}</div>`;
      };
      const remoteGroups = serverList.map((v) => {
        const srvGpus = validGpus.filter((g) => g.host === v.id);
        const hs = v.hostStats || srvGpus[0] || {};
        const pathCnt = (v.workdir ? 1 : 0) + (Array.isArray(v.remotePaths) ? v.remotePaths.length : 0);
        const quickStats = [
          Number.isFinite(hs.cpuPct) ? `CPU ${hs.cpuPct}%` : '',
          hs.ramTotalMB ? `RAM ${fmtMB(hs.ramUsedMB)}/${fmtMB(hs.ramTotalMB)}` : '',
          srvGpus.length ? `GPU ${srvGpus.length}개` : '',
          pathCnt ? `경로 ${pathCnt}개` : '',
        ].filter(Boolean).join(' · ');
        return `<section class="sheet" style="margin-bottom:14px">
          <div class="sheet-hd">
            <div style="min-width:0">
              <h2 style="display:flex;align-items:center;gap:7px;flex-wrap:wrap"><span class="dot ${v.reachable == null ? 'dead' : v.reachable ? 'idle' : 'busy'}"></span>${esc(v.name)} <span class="badge">${esc(v.ssh || v.id)}</span>${v.remoteCliEnabled !== false ? '<span class="badge c">원격 CLI</span>' : ''}</h2>
              <div class="ums" style="margin:3px 0 0">${v.reachable == null ? '확인 중' : v.reachable ? (quickStats || '연결됨') : `연결 안 됨${v.error ? `: ${esc(v.error)}` : ''}`}</div>
              ${linkedProjBadges(v.id)}
            </div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="button" class="ghost btn-sm" data-ghost-tab="${esc(v.id)}">상세</button>
              <button type="button" class="ghost btn-sm" data-gpu-edit-srv="${esc(v.id)}">수정</button>
              ${sw(v.id, v.enabled)}
            </div>
          </div>
          ${gpuListHTML(srvGpus) || `<div class="empty" style="padding:12px 16px">${v.reachable === false ? esc(v.error || '서버에 연결할 수 없습니다.') : '감지된 GPU가 없습니다.'}</div>`}
        </section>`;
      }).join('');

      const emptyRemote = !serverList.length ? `<section class="sheet"><div class="sheet-hd"><h2>원격 SSH 서버</h2></div><div class="empty" style="padding:16px">등록된 원격 GPU 서버가 없습니다. 상단 “+ 원격 GPU 서버 추가” 버튼으로 SSH 서버를 연결할 수 있습니다.</div></section>` : '';
      content = `<h1 class="sr-only">GPU · 서버 장치</h1>${hostTabs}${addRemoteRow}${localGroup}${remoteGroups}${emptyRemote}`;
    } else {
      const srv = serverList.find((s) => s.id === activeHost);
      const srvGpus = validGpus.filter((g) => g.host === srv.id);
      const hs = srv.hostStats || srvGpus[0] || {};
      const rCpuPct = Number.isFinite(hs.cpuPct) ? hs.cpuPct : null;
      const rRamTotal = Number(hs.ramTotalMB) || 0;
      const rRamUsed = Number(hs.ramUsedMB) || 0;
      const rRamPct = rRamTotal ? Math.round((rRamUsed / rRamTotal) * 100) : null;
      const rCpuCard = `<div class="ucard compact">
        <div class="uh">${ICO.gpu}<b>${esc(srv.name || srv.id)} CPU</b><span class="up ${rCpuPct != null ? level(rCpuPct) : ''}" style="width:auto;font-size:14px;font-weight:700">${rCpuPct != null ? `${rCpuPct}%` : '측정 대기'}</span></div>
        ${rCpuPct != null ? bar(rCpuPct) : ''}
        <div class="ums">${[hs.cpuCores ? `${hs.cpuCores}코어` : '', Number.isFinite(hs.cpuLoad) ? `Load ${hs.cpuLoad}` : '', Number.isFinite(hs.cpuTemp) ? `${hs.cpuTemp}°C` : ''].filter(Boolean).join(' · ') || 'SSH 연결 후 자동 측정'}</div>
      </div>`;
      const rRamCard = `<div class="ucard compact">
        <div class="uh">${ICO.gpu}<b>${esc(srv.name || srv.id)} RAM</b><span class="up ${rRamPct != null ? level(rRamPct) : ''}" style="width:auto;font-size:14px;font-weight:700">${rRamPct != null ? `${rRamPct}%` : '측정 대기'}</span></div>
        ${rRamPct != null ? bar(rRamPct) : ''}
        <div class="ums">${rRamTotal ? `${fmtMB(rRamUsed)} / ${fmtMB(rRamTotal)} (여유 ${fmtMB(Math.max(0, rRamTotal - rRamUsed))})` : '메모리 정보 대기 중'}</div>
      </div>`;
      const disks = Array.isArray(hs.disks) ? hs.disks : [];
      const diskCards = disks.map((d) => `<div class="ucard compact">
        <div class="uh">${ICO.folder || ICO.gpu}<b style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(d.fs)}">${esc(d.mount)}</b><span class="up ${level(d.pct)}" style="width:auto;font-size:14px;font-weight:700">${d.pct}%</span></div>
        ${bar(d.pct)}
        <div class="ums">${d.usedGB} GB / ${d.totalGB} GB (여유 ${d.availGB} GB)</div>
      </div>`).join('');
      const rp = state.remoteCliProbes?.[srv.id];
      const rPaths = [srv.workdir, ...(Array.isArray(srv.remotePaths) ? srv.remotePaths : [])].filter(Boolean);
      const rCliStrip = (() => {
        if (srv.remoteCliEnabled === false) {
          return `<div style="padding:10px 16px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--muted)"><span>원격 CLI 실행 비활성 (수정에서 켤 수 있음)</span></div>`;
        }
        const clis = rp?.clis || {};
        const hubTmux = Array.isArray(rp?.tmuxSessions) ? rp.tmuxSessions.filter((s) => /^hub-(claude|codex)-/.test(s)) : [];
        const allTmux = Array.isArray(rp?.tmuxSessions) ? rp.tmuxSessions : [];
        const procs = Array.isArray(rp?.processes) ? rp.processes : [];
        const procSummary = procs.length
          ? Object.entries(procs.reduce((m, pr) => { m[pr.comm] = (m[pr.comm] || 0) + 1; return m; }, {})).map(([k, n]) => `${k}(${n})`).join(', ')
          : '';
        const statusTxt = !rp
          ? 'CLI 상태 미확인 (우측 버튼으로 확인)'
          : !rp.ok
            ? `확인 실패: ${rp.error || 'SSH 오류'}`
            : `Claude ${clis.claude ? '✓' : '미설치'} · Codex ${clis.codex ? '✓' : '미설치'} · tmux ${clis.tmux ? `✓ (${allTmux.length})` : '없음'} · Hub 세션 ${hubTmux.length}`;
        const installBtns = rp?.ok && clis.npm
          ? `${!clis.claude ? `<button type="button" class="btn-sm primary" data-rcli-host="${esc(srv.id)}" data-rcli-install="claude">Claude 설치</button>` : ''}${!clis.codex ? `<button type="button" class="btn-sm primary" data-rcli-host="${esc(srv.id)}" data-rcli-install="codex">Codex 설치</button>` : ''}`
          : '';
        const srvGroups = ((state.sessionGroups?.groups) || []).filter((g) => Array.isArray(g.resources) && g.resources.some((r) => r.hostId === srv.id));
        const srvProjects = (state.projects || []).filter((p) => Array.isArray(p.resources) && p.resources.some((r) => r.hostId === srv.id));
        return `<div style="padding:10px 16px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px">
          <div style="min-width:0;display:flex;flex-direction:column;gap:3px">
            <div><b>원격 CLI</b> <span style="color:var(--muted)">· ${esc(statusTxt)} · Hub 계정 격리</span></div>
            ${procSummary ? `<div class="ums" style="margin:0">실행 중 프로세스: <code>${esc(procSummary)}</code></div>` : ''}
            ${rPaths.length ? `<div class="ums" style="margin:0">경로: ${rPaths.map((p) => `<code>${esc(p)}</code>`).join(' ')}</div>` : ''}
            ${(srvGroups.length || srvProjects.length) ? `<div class="row" style="gap:5px;flex-wrap:wrap;align-items:center"><span class="ums" style="margin:0">사용 중:</span>${srvGroups.map((g) => `<button type="button" class="badge c" data-gpu-go-grp="${esc(g.id)}" style="cursor:pointer"><span style="width:7px;height:7px;border-radius:50%;background:${esc(g.color || 'var(--accent)')};display:inline-block;margin-right:4px"></span>${esc(g.name)} ↗</button>`).join('')}${srvProjects.map((p) => `<button type="button" class="badge" data-gpu-go-proj="${esc(p.id)}" style="cursor:pointer">${esc(p.name)} ↗</button>`).join('')}</div>` : ''}
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <button type="button" class="ghost btn-sm" data-rcli-probe="${esc(srv.id)}">CLI 확인</button>
            ${installBtns}
          </div>
        </div>`;
      })();
      content = `<h1 class="sr-only">${esc(srv.name || srv.id)} 상세 자원</h1>${hostTabs}${addRemoteRow}
        <section class="sheet" style="margin-bottom:14px">
          <div class="sheet-hd">
            <div>
              <h2>${esc(srv.name || srv.id)} <span class="badge">${esc(srv.id)}</span></h2>
              <div class="ums" style="margin:3px 0 0">${esc(srv.ssh || '')}${srv.port ? `:${srv.port}` : ''}${srv.workdir ? ` · ${esc(srv.workdir)}` : ''} · ${srv.reachable ? '연결됨' : `연결 안 됨${srv.error ? ` (${esc(srv.error)})` : ''}`}</div>
            </div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="button" class="ghost btn-sm" data-gpu-probe-srv="${esc(srv.id)}">${ICO.refresh} 지금 측정</button>
              <button type="button" class="ghost btn-sm" data-gpu-edit-srv="${esc(srv.id)}">수정</button>
              <button type="button" class="danger ghost btn-sm" data-gpu-del-srv="${esc(srv.id)}">삭제</button>
              ${sw(srv.id, srv.enabled)}
            </div>
          </div>
          ${rCliStrip}
        </section>
        <section class="sheet" style="margin-bottom:14px">
          <div class="sheet-hd"><h2>CPU · 메모리</h2></div>
          <div style="padding:12px 16px"><div class="ugrid-sys" style="margin:0">${rCpuCard}${rRamCard}</div></div>
        </section>
        <section class="sheet" style="margin-bottom:14px">
          <div class="sheet-hd"><h2>디스크 · 드라이브 <span class="badge">${disks.length}</span></h2></div>
          <div style="padding:12px 16px">${diskCards ? `<div class="ugrid" style="margin:0">${diskCards}</div>` : '<div class="empty" style="padding:12px 0">측정된 디스크 정보가 없습니다. “지금 측정”을 눌러 갱신하세요.</div>'}</div>
        </section>
        <section class="sheet">
          <div class="sheet-hd"><h2>GPU 장치 <span class="badge">${srvGpus.length}</span></h2></div>
          ${gpuListHTML(srvGpus) || `<div style="padding:12px 16px"><div class="err" style="margin:0">${esc(srv.error || '이 서버에서 감지된 GPU가 없습니다.')}</div></div>`}
        </section>`;
    }
  } else {
    const histRows = history.map((t) => `<div class="m-row" style="cursor:default">
      <span class="dot ${t.status === 'released' ? 'idle' : 'dead'}"></span>
      <div class="m-row-main">
        <div class="m-row-t">${esc(t.label || t.id)} · ${esc(gpuJobPhase(t))}</div>
        <div class="m-row-s">${'요청한 장치'} ${esc(gpuJobDevice(t.asked || t.gpu, q))}</div>
        ${t.grantedAt ? `<div class="m-row-s">${esc(assignedGpu(t, q))} · ${'예약 VRAM'} ${t.exclusive ? '전용' : t.memMB > 0 ? fmtMB(t.memMB) : '미지정'} · ${'작업 실측 VRAM'} ${Number.isFinite(t.jobVramMB) ? fmtMB(t.jobVramMB) : '미측정'}</div>` : ''}
        ${t.grantedAt ? `<div class="m-row-s">${'시작 시각'} ${t.startedAt || !t.phase ? esc(new Date(t.startedAt || t.grantedAt).toLocaleTimeString(uiLocale())) : '미측정'}</div>` : ''}
        <div class="m-row-s">${esc(t.endReason || '')}${t.fetchStatus === 'ok' ? ` · ${'결과 회수 완료'}` : ''}${t.fetchError ? ` · ${esc(t.fetchError)}` : ''}</div>
        ${t.cleanupStatus ? `<div class="m-row-s">${esc(gpuCleanup(t))}</div>` : ''}
        ${t.canRetryFetch && !t.retryFromHub ? `<div class="m-row-s"><code>ccd gpu fetch ${esc(t.id)}</code></div>` : ''}
      </div>
      ${t.canRetryFetch && t.retryFromHub ? `<button type="button" class="btn-sm" data-gact="fetch" data-id="${esc(t.id)}">결과 회수 재시도</button>` : ''}
      <span class="ums" style="margin:0">${esc(new Date(t.endedAt).toLocaleTimeString(uiLocale()))}</span>
    </div>`).join('');
    content = `<h1 class="sr-only">GPU 최근 기록</h1><section class="sheet"><div class="sheet-hd"><h2>최근 작업 기록</h2></div>${histRows || '<div class="empty" style="padding:20px 16px">최근 기록이 없습니다.</div>'}</section>`;
  }
  const fullHtml = `<div class="sys-shell" data-gpu-view="1">${sysTop}<div class="sys-body"><div class="page-wrap">${tabs}${content}</div></div></div>`;
  const viewEl = $('#view');
  if (viewEl._lastGpuHtml === fullHtml && viewEl.querySelector('[data-gpu-view]')) return;
  viewEl._lastGpuHtml = fullHtml;
  replaceTabbedContent(viewEl, fullHtml);
}

function openGpuServerDrawer(existing = null) {
  const isEdit = !!existing?.id;
  const pwdPlaceholder = existing?.hasPassword ? '저장됨 (변경 시에만 입력)' : '비밀번호 방식일 때 입력';
  const drw = openDrawer({
    title: isEdit ? `원격 GPU 서버 수정 · ${existing.name || existing.id}` : '원격 GPU 서버 추가 (SSH)',
    width: 480,
    focus: true,
    bodyHTML: `<div class="ops-stack">
      <p class="ums" style="margin:0">SSH 키 또는 비밀번호로 접속 가능한 리눅스 GPU 서버를 등록하면 재시작 없이 즉시 CPU·RAM·GPU를 측정합니다.</p>
      <p class="ums">Hub PC에서 대기열 작업을 실행할 때 등록한 비밀번호나 SSH 키를 사용할 수 있습니다.</p>
      <label style="display:flex;flex-direction:column;gap:4px"><span>표시 이름</span>
        <input type="text" data-gsrv-in="name" placeholder="예: 학습 서버 (A100)" value="${esc(existing?.name || '')}">
      </label>
      <label style="display:flex;flex-direction:column;gap:4px"><span>SSH 접속 (user@host)</span>
        <input type="text" data-gsrv-in="ssh" placeholder="예: ubuntu@10.10.20.93" value="${esc(existing?.ssh || '')}">
      </label>
      <div class="row" style="gap:8px">
        <label style="flex:1;display:flex;flex-direction:column;gap:4px"><span>SSH 포트 (선택)</span>
          <input type="number" data-gsrv-in="port" placeholder="22" value="${esc(existing?.port || '')}">
        </label>
        <label style="flex:2;display:flex;flex-direction:column;gap:4px"><span>SSH 비밀번호 (선택)</span>
          <input type="password" data-gsrv-in="password" placeholder="${pwdPlaceholder}" autocomplete="new-password">
        </label>
      </div>
      <label style="display:flex;flex-direction:column;gap:4px"><span>SSH 키 경로 (선택 · 키 방식일 때)</span>
        <input type="text" data-gsrv-in="key" placeholder="C:\\Users\\...\\.ssh\\id_ed25519" value="${esc(existing?.key || '')}">
      </label>
      <label style="display:flex;flex-direction:column;gap:4px"><span>원격 작업 폴더 (기본 경로 · 선택)</span>
        <input type="text" data-gsrv-in="workdir" placeholder="/home/user/work" value="${esc(existing?.workdir || '')}">
      </label>
      <details style="border:1px solid var(--line);border-radius:8px;padding:8px 10px">
        <summary style="cursor:pointer;font-size:12.5px;font-weight:600">원격 CLI 설정 (Claude · Codex)</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
          <label class="row" style="gap:8px;align-items:center;cursor:pointer">
            <input type="checkbox" data-gsrv-rcli ${existing?.remoteCliEnabled !== false ? 'checked' : ''}>
            <span>새 세션에서 이 서버로 원격 CLI 실행 허용</span>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px"><span>자주 쓰는 원격 저장소 경로 (줄바꿈 구분 · 선택)</span>
            <textarea rows="3" data-gsrv-in="remotePaths" placeholder="/home/user/repo-a&#10;/data/project-b">${esc(Array.isArray(existing?.remotePaths) ? existing.remotePaths.join('\n') : '')}</textarea>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px"><span>추가 PATH (nvm · conda 등 · 선택)</span>
            <input type="text" data-gsrv-in="remoteExtraPath" placeholder="$HOME/.nvm/versions/node/v20/bin" value="${esc(existing?.remoteExtraPath || '')}">
          </label>
          <label class="row" style="gap:8px;align-items:center;cursor:pointer">
            <input type="checkbox" data-gsrv-vault ${existing?.syncVault !== false ? 'checked' : ''}>
            <span>AGENTS.md · CLAUDE.md 자동 동기화 (Hub 계정 격리)</span>
          </label>
        </div>
      </details>
      <label style="display:flex;flex-direction:column;gap:4px"><span>Python 실행 경로 (선택)</span>
        <input type="text" data-gsrv-in="python" placeholder="/home/user/venv/bin/python" value="${esc(existing?.python || '')}">
      </label>
      <label class="row" style="gap:8px;align-items:center;cursor:pointer">
        <input type="checkbox" data-gsrv-auto ${existing?.auto ? 'checked' : ''}>
        <span><code>--gpu auto</code> 요청 시 자동 배정 대상에 포함</span>
      </label>
    </div>`,
    footerHTML: `<button type="button" data-drw-close>취소</button><button type="button" class="primary" data-gsrv-save>저장 및 연결 테스트</button>`,
  });
  const saveBtn = $('[data-gsrv-save]', drw);
  if (saveBtn) {
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = '연결 확인 중…';
      const payload = { action: 'save', ...(isEdit ? { id: existing.id } : {}) };
      drw.querySelectorAll('[data-gsrv-in]').forEach((el) => {
        const k = el.dataset.gsrvIn;
        const v = k === 'password' ? el.value : el.value.trim();
        if (k !== 'password' || v !== '') payload[k] = v;
      });
      payload.auto = !!$('[data-gsrv-auto]', drw)?.checked;
      payload.remoteCliEnabled = !!$('[data-gsrv-rcli]', drw)?.checked;
      payload.syncVault = !!$('[data-gsrv-vault]', drw)?.checked;
      try {
        const r = await api('/api/gpu/servers', { method: 'POST', requireOk: true, body: payload });
        state.gpuHostTab = r.id;
        drw.close();
        toast(r.reachable ? `서버 '${r.id}' 연결 완료` : `서버 '${r.id}' 저장됨 (${r.error || '연결 확인 필요'})`, 4500, r.reachable ? 'default' : 'warn');
        await refreshGpu();
      } catch (err) {
        saveBtn.disabled = false;
        saveBtn.textContent = '저장 및 연결 테스트';
        toast(err.message, 5000, 'danger');
      }
    };
  }
}

async function mountOperatorSettings(host) {
  if (!host) return;
  const render = (data, cliOpts, localServers) => {
    const t = data.term, apiChat = data.apiChat;
    const optsMap = cliOpts?.options || {};
    const agents = [['claude', 'Claude Code'], ['codex', 'Codex CLI'], ['agy', 'Antigravity (AGY)'], ...(localServers.length ? [['local', '로컬 LLM API']] : [])].filter(([k]) => k !== 'agy' || state.features?.agy !== false);
    const fillModels = (agent, selectedModel, selectedEffort) => {
      const o = optsMap[agent] || {};
      const models = o.models || [];
      const efforts = o.efforts || [];
      const modelHtml = [`<option value="">CLI 기본 모델</option>`,
        ...models.map((m) => `<option value="${esc(m.id)}"${m.id === selectedModel ? ' selected' : ''}>${esc(m.label || m.id)}</option>`)].join('');
      const effortHtml = [`<option value="">기본 추론</option>`,
        ...efforts.map((ef) => `<option value="${esc(ef.id)}"${ef.id === selectedEffort ? ' selected' : ''}>${esc(ef.label || ef.id)}</option>`)].join('');
      return { modelHtml, effortHtml };
    };
    const { modelHtml, effortHtml } = fillModels(data.agent, data.model, data.effort);
    const statusBadge = apiChat ? '<span class="badge ok">API 관제 연결됨</span>' : t
      ? `<span class="badge ok">실행 중 · t:${esc(t.id)} (${esc(t.agent || data.agent)})</span>`
      : '<span class="badge">실행 중 아님</span>';
    const badgeHost = document.getElementById('opStatusBadgeSlot');
    if (badgeHost) badgeHost.innerHTML = statusBadge;
    host.innerHTML = `<div class="op-settings-body">
      <div class="ums" style="margin:0">PC 환경·GPU·계정 한도·디스크를 점검하고 다른 세션에 공지를 전달하는 관제 세션의 CLI와 주기를 설정합니다.</div>
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
        <span class="ums" style="margin:0">작업 폴더: <code class="mono">${esc(data.dir || '')}</code></span>
        ${t || apiChat ? `<button type="button" class="btn-sm" id="opOpenTerm">관제 ${apiChat ? '대화' : '터미널'} 열기 ↗</button><button type="button" class="btn-sm danger ghost" id="opStop">중지</button>` : ''}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">
        <label style="display:flex;flex-direction:column;gap:5px">
          <span class="ums" style="margin:0">관제 실행 방식</span>
          <select id="opAgent">${agents.map(([id, lbl]) => `<option value="${id}"${data.agent === id ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}</select>
        </label>
        <label style="display:flex;flex-direction:column;gap:5px">
          <span class="ums" style="margin:0">모델</span>
          <select id="opModel">${modelHtml}</select>
        </label>
        <label style="display:flex;flex-direction:column;gap:5px">
          <span class="ums" style="margin:0">추론 성능</span>
          <select id="opEffort">${effortHtml}</select>
        </label>
        <label data-op-server hidden>로컬 LLM 서버 <select id="opServer"></select></label>
        <label style="display:flex;flex-direction:column;gap:5px">
          <span class="ums" style="margin:0">정기 점검 주기 (분, 0=끔)</span>
          <input type="number" id="opInterval" min="0" max="1440" value="${esc(String(data.checkEveryMin ?? 180))}">
        </label>
      </div>
      <div class="row" style="gap:16px;flex-wrap:wrap">
        <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="opEnabled"${data.enabled ? ' checked' : ''}><span>허브 시작 시 관제 세션 자동 실행</span></label>
        <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="opSkipPerms"${data.skipPermissions ? ' checked' : ''}><span>권한 확인 건너뛰기(yolo)</span></label>
        <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="opNoticeDeliver"${data.noticeDeliver ? ' checked' : ''}><span>공지를 실행·대기 중인 터미널(Claude·Codex·AGY)에 자동 입력</span></label>
      </div>
      ${data.hasCustomCommand ? '<div class="ums" style="margin:0;color:var(--warn)">현재 config.json의 사용자 지정 command가 적용 중입니다. 저장하면 선택한 CLI 설정으로 전환됩니다.</div>' : ''}
      <div class="row" style="gap:8px;justify-content:flex-end">
        <button type="button" id="opSaveOnly">설정만 저장</button>
        <button type="button" class="primary" id="opSaveRestart">${t || apiChat ? '저장 후 관제 세션 재시작' : '저장 후 관제 세션 시작'}</button>
      </div>
    </div>`;

    host.onclick = async (e) => {
      if (e.target.closest('#opOpenTerm')) {
        if (apiChat) return select({ kind: 'structured', id: apiChat.id });
        if (t) return select({ kind: 'term', id: t.id });
      }
      if (e.target.closest('#opStop')) {
        await api('/api/operator', { method: 'POST', body: { action: 'stop' } });
        toast('관제 세션을 중지했습니다.');
        await refreshOverview();
        return mountOperatorSettings(host);
      }
      const saveBtn = e.target.closest('#opSaveOnly');
      const restartBtn = e.target.closest('#opSaveRestart');
      if (saveBtn || restartBtn) {
        const btn = saveBtn || restartBtn;
        btn.disabled = true;
        try {
          const body = {
            action: restartBtn ? 'restart' : 'save',
            agent: $('#opAgent', host)?.value || 'claude',
            model: $('#opModel', host)?.value || '',
            ...($('#opAgent', host)?.value === 'local' ? { serverId: $('#opServer', host)?.value || '' } : {}),
            effort: $('#opEffort', host)?.value || '',
            checkEveryMin: Number($('#opInterval', host)?.value ?? 180),
            enabled: !!$('#opEnabled', host)?.checked,
            skipPermissions: !!$('#opSkipPerms', host)?.checked,
            noticeDeliver: !!$('#opNoticeDeliver', host)?.checked,
          };
          const r = await api('/api/operator', { method: 'POST', body });
          if (r.error) throw new Error(r.error);
          toast(restartBtn ? `관제 세션을 ${body.agent}로 시작했습니다.` : '관제 세션 설정을 저장했습니다.');
          await refreshOverview();
          return mountOperatorSettings(host);
        } catch (err) {
          toast(err.message || '관제 세션 설정에 실패했습니다.', 5000, 'danger');
          if (btn.isConnected) btn.disabled = false;
        }
      }
    };
    const agSel = $('#opAgent', host), server = $('#opServer', host);
    const model = $('#opModel', host), effort = $('#opEffort', host);
    server.replaceChildren(...localServers.map(item => new Option(item.label || item.id, item.id)));
    if (localServers.some(item => item.id === data.serverId)) server.value = data.serverId;
    const sync = (selectedModel, selectedEffort) => {
      const local = agSel.value === 'local';
      $('[data-op-server]', host).hidden = !local;
      effort.disabled = local;
      $('#opSkipPerms', host).disabled = local;
      if (local) {
        const models = localServers.find(item => item.id === server.value)?.models || [];
        model.replaceChildren(...models.map(id => new Option(id, id)));
        if (models.includes(selectedModel)) model.value = selectedModel;
        effort.replaceChildren(new Option('자동', ''));
      } else {
        const values = fillModels(agSel.value, selectedModel, selectedEffort);
        model.innerHTML = values.modelHtml;
        effort.innerHTML = values.effortHtml;
      }
    };
    agSel.onchange = () => sync();
    server.onchange = () => sync();
    sync(data.model, data.effort);
  };
  const [data, cliOpts, localData] = await Promise.all([
    api('/api/operator'),
    api('/api/projects/cli-options').catch(() => ({})),
    api('/api/local-llm/servers').catch(() => ({})),
  ]);
  if (!host.isConnected) return;
  render(data, cliOpts, (localData.servers || []).filter(item => item.models?.length));
}
window.mountOperatorSettings = mountOperatorSettings;
window.viewOperator = () => viewAppearance({ focusSection: 'operator' });
