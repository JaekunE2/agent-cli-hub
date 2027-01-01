// ---------- account switch drawer (accessible via session/terminal ⋯ menu) ----------
document.addEventListener('click', (e) => {
  const fold = e.target.closest('[data-fold-code]');
  if (fold) {
    const pre = fold.closest('.codeblk')?.querySelector('pre');
    if (!pre) return;
    pre.hidden = !pre.hidden;
    fold.setAttribute('aria-expanded', String(!pre.hidden));
    fold.textContent = pre.hidden ? '펼치기' : '접기';
    if (!pre.hidden) window.hubStyleFx?.rewrite?.(pre,true);
    return;
  }
  const mt = e.target.closest('[data-mermaid-toggle]');
  if (mt) {
    e.stopPropagation();
    const card = mt.closest('.mermaid-card');
    const host = card?.querySelector('.mermaid-host');
    const srcEl = card?.querySelector('.mermaid-src');
    if (host && srcEl) window.showDiagramView(host,srcEl.hidden?'source':'diagram');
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
    const open = pc.closest('.drw-panel,dialog[open]') ? window.ACH_PREVIEW?.openCodeModal : window.ACH_PREVIEW?.openCode;
    if (code) open?.({ lang, code });
    return;
  }
  const cb = e.target.closest('[data-copy-code]');
  if (cb) {
    e.stopPropagation();
    const blk = cb.closest('.codeblk');
    const pre = blk?.querySelector('.mermaid-src') || blk?.querySelector('.mdpre');
    if (pre) copyText(pre.textContent, cb);
  }
}, true);
async function runSwitchRequest(payload) {
  let res = await api('/api/switch', { method: 'POST', body: payload });
  if (res.busy && await confirmHubMessage('진행 중인 작업을 중단하고 설정을 변경할까요? 취소하면 현재 작업을 계속합니다.')) {
    res = await api('/api/switch', { method: 'POST', body: { ...payload, interrupt: true } });
  }
  if (res.stuck && await confirmHubMessage(res.error)) {
    res = await api('/api/switch', { method: 'POST', body: { ...payload, interrupt: true, force: true } });
  }
  if (res.restored && res.term?.id && state.sel?.kind === 'term' && String(state.sel.id) === String(payload.termId)) {
    await refreshOverview();
    if (state.sel?.kind === 'term' && String(state.sel.id) === String(payload.termId)) select({kind:'term',id:res.term.id});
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
    toast(`${res.account ? accountDisplayLabel(res.account, res.account.agent, 0) : '추천 계정'} 계정으로 전환하고 작업을 이어갑니다.`);
  } catch (e) { toast(e.message || '계정 전환 요청에 실패했습니다.', 6000, 'danger'); }
  finally {
    recommendedSwitches.delete(key);
    if (button?.isConnected) { button.disabled = false; button.innerHTML = before; }
  }
}

async function openSwitch(sid, termId = '', { workHandoff = false, artifactPath = '', brief = '' } = {}) {
  const d = openDrawer({
    focus:true, title: workHandoff ? '다른 CLI로 이어하기' : '다른 계정 · 에이전트로 이어하기',
    bodyHTML: '<div id="swBody">AI 사용량 및 계정 확인 중…</div>',
    footerHTML: '<button data-drw-close>취소</button><button class="primary" id="swGo" disabled>이어하기</button>',
    width: 520,
  });
  const live = state.terms?.find(t=>t.exited===null && t.sessionId===sid && (!termId || String(t.id)===String(termId)));
  const expected = live?.startedAt && sid ? { termId:String(live.id), expectedSessionId:sid, expectedStartedAt:live.startedAt } : {};
  if (!usageReadOnly()) {
    const add = document.createElement('button'); add.type='button'; add.textContent='계정 추가';
    add.onclick = () => openAccounts(() => {
      if (d.isConnected) { d.close(); openSwitch(sid,termId,{workHandoff,artifactPath,brief}); }
    },live?.agent || 'codex');
    $('#swGo',d).before(add);
  }
  const receivePrefs = window.beginAccountPrefsRead?.();
  const r = await api(`/api/switch/candidates?id=${encodeURIComponent(sid)}${termId ? `&term=${encodeURIComponent(termId)}` : ''}`).catch((e) => ({ error: e.message }));
  receivePrefs?.(r?.accountPrefs);
  const body = $('#swBody', d);
  if (!d.isConnected) return;
  if (r.error || !r.candidates) { body.innerHTML = `<div class="err">${esc(r.error || '후보를 불러오지 못함')}</div>`; return; }
  const s = state.live.find((x) => x.sessionId === sid);
  const srcAgent = r.sourceAgent || 'claude';
  const agentName = (a) => (a === 'codex' ? 'Codex' : a === 'agy' ? 'Antigravity / Gemini' : 'Claude Code');
  const pct = (v) => (v === null || v === undefined ? '<span class="up">?</span>' : `${bar(v, true)}<span class="up ${level(v)}">${Math.max(0, Math.round(100 - v))}%</span>`);
  const indices = new Map();
  const candidates = r.candidates.map(c => {
    const agent = c.agent || srcAgent, index = indices.get(agent) || 0;
    indices.set(agent, index + 1);
    return { ...c, agent, name: accountChoiceLabel(c, agent, index),
      enabled: c.usable && accountChoiceAllowed(c) && !c.current && !c.sameAccount };
  });
  const current = candidates.find(c=>c.current && c.agent===srcAgent && !c.sameAccount);
  const best = candidates.find(c=>c.best && c.enabled && (!workHandoff || c.agent!==srcAgent));
  const remaining = v=>v==null?'—':Math.max(0,Math.round(100-v))+'%';
  const rowHTML = (c) => `<label class="swrow${c.enabled ? '' : ' dis'}" data-agent="${esc(c.agent)}">
        <input type="radio" name="acc" value="${esc(c.id)}" data-agent="${esc(c.agent)}" ${c === best ? 'checked' : ''} ${c.enabled ? '' : 'disabled'}>
        <span class="swl" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;white-space:normal">
          ${agentIcon(c.agent)}
          <span>${esc(c.name)}</span>
          ${c.current ? `<span class="badge">${c.sameAccount ? '현재와 같은 계정' : '현재 실행 중'}</span>` : ''}
          ${c === best ? '<span class="badge c">가장 여유</span>' : ''}
        </span>
        <span class="swm">5h ${pct(c.fiveH)}</span><span class="swm">주 ${pct(c.weekly)}</span></label>`;
  const samePlat = workHandoff ? [] : candidates.filter(c => c.agent === srcAgent);
  const crossPlat = candidates.filter(c => c.agent !== srcAgent);
  const canSwitch = samePlat.some(c => c.enabled) || crossPlat.some(c => c.enabled);
  const meFieldsHTML = `<div class="pj-me-grid" style="margin:8px 0 2px">
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)">모델
      <select name="modelPick"></select>
      <input name="model" maxlength="120" placeholder="모델 ID 직접 입력" style="display:none;margin-top:4px">
    </label>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)">추론 성능
      <select name="effort"></select>
    </label>
    <label data-sw-fast-wrap hidden style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);grid-column:1/-1"><input type="checkbox" name="serviceTier"><span>Codex Fast 모드</span></label>
  </div><small data-cli-opt-hint class="ums" style="margin:0 0 4px"></small>`;
  body.innerHTML = `
    <div class="account-current">
      <b>${esc(agentName(srcAgent))} · ${esc(current?.name || (s?.accountLabel ? accountDisplayLabel({ id:s.account, label:s.accountLabel }, srcAgent, 0) : '현재 계정'))}</b>
      ${best ? `<span>추천 · ${esc(best.name)} · 5h ${remaining(best.fiveH)} · 주 ${remaining(best.weekly)}</span>` : ''}
    </div>
    ${s?.limit ? `<div class="err" style="padding:0 0 6px">${esc(s.limit.text)}</div>` : ''}
    ${workHandoff ? `<p>마지막 요청과 작업 폴더의 Git 변경을 전달합니다.${artifactPath ? ' 열린 산출물도 함께 전달합니다.' : ''}</p>` : '<div class="empty" style="padding:0 0 4px">숫자는 남은 한도(%) 기준입니다. 같은 플랫폼은 그대로 재개하고, 다른 플랫폼은 직전 맥락(handoff)을 자동 인계합니다.</div>'}
    ${canSwitch && workHandoff && brief ? `<label><input type="checkbox" data-include-brief> 아래 작업을 전환 후 즉시 실행</label><label>인계 메모<textarea data-work-brief rows="3" maxlength="4000" style="width:100%">${esc(brief.slice(0,4000))}</textarea></label>` : ''}
    <div class="swlist">
      ${samePlat.length ? `<div class="swgrp-hd">같은 플랫폼 · 즉시 재개</div>${samePlat.map(rowHTML).join('')}` : ''}
      ${crossPlat.length ? `<div class="swgrp-hd">다른 플랫폼 · 맥락 교차 인계</div>${crossPlat.map(rowHTML).join('')}` : ''}
    </div>
    ${canSwitch ? meFieldsHTML : ''}
    ${workHandoff || !canSwitch ? '' : `<label class="row"><input type="checkbox" id="swCont" checked> 전환 후 즉시 “계속 진행해” 자동 실행 (교차 플랫폼은 미체크여도 맥락 파일은 항상 전달)</label>
    <label class="row" id="swSkipRow"><input type="checkbox" id="swSkip" checked> YOLO 모드 자동 승인으로 실행 (Claude · Codex · Antigravity)</label>`}
    <div id="swHint" class="empty" style="padding:4px 0 0"></div>`;
  const goBtn = $('#swGo', d);
  goBtn.closest('.drw-foot').prepend($('#swHint',d));
  const selected = () => $('input[name=acc]:checked:enabled', d);
  const first = $('input[name=acc]:enabled', d);
  if (!first) {
    $('#swHint',d).textContent = workHandoff ? '이어갈 수 있는 다른 CLI 계정이 없습니다.' : '사용할 계정이 없습니다.';
    return;
  }
  if (workHandoff && !selected()) first.checked = true;
  const initSelAcc = selected();
  const initSelAgent = initSelAcc?.dataset.agent || srcAgent;
  const swMeCtl = typeof createCliModelEffortController === 'function'
    ? createCliModelEffortController({
      modelPick: d.querySelector('[name=modelPick]'),
      modelIn: d.querySelector('[name=model]'),
      effortSel: d.querySelector('[name=effort]'),
      fastChk: d.querySelector('[name=serviceTier]'),
      fastWrap: d.querySelector('[data-sw-fast-wrap]'),
      hintEl: d.querySelector('[data-cli-opt-hint]'),
      initialKind: initSelAgent,
      getAccount: () => selected()?.value || '',
    })
    : null;
  const updateHint = () => {
    const sel = selected();
    if (goBtn) goBtn.disabled = !sel;
    const targetAgent = sel?.dataset.agent || srcAgent;
    const accSaved = (sel?.value && typeof readSavedAccountPref === 'function') ? readSavedAccountPref(sel.value, targetAgent) : null;
    swMeCtl?.setCli(targetAgent, accSaved?.model, accSaved?.effort, accSaved?.serviceTier);
    const whereTxt = '대시보드 터미널';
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
  d.querySelectorAll('input[name=acc]').forEach((el) => (el.onchange = updateHint));
  updateHint();
  $('#swGo', d).onclick = async () => {
    const sel = selected(), acc = sel?.value;
    if (!acc) return;
    const openMode = 'dashboard';
    const meVals = swMeCtl ? swMeCtl.getValues() : { model: '', effort: '', serviceTier: '' };
    const targetAg = sel.dataset.agent || srcAgent;
    const go = $('#swGo', d); go.disabled = true; go.textContent = '전환 중…';
    const payload = {
      sessionId: sid || undefined,
      termId: termId || undefined, ...expected,
      account: acc, requestedAgent: targetAg,
      model: meVals.model,
      effort: meVals.effort,
      ...(targetAg === 'codex' && meVals.serviceTier ? { serviceTier: meVals.serviceTier } : {}),
      cont: workHandoff || $('#swCont', d).checked,
      skip: workHandoff ? false : ($('#swSkip', d)?.checked ?? true),
      ...(workHandoff && { workHandoff, artifactPath, ...($('[data-include-brief]',d)?.checked && {followUp:$('[data-work-brief]',d).value.trim()}) }),
      openMode,
    };
    let res;
    try { res = workHandoff ? await api('/api/switch', { method: 'POST', body: payload }) : await runSwitchRequest(payload); }
    catch (e) { res = { ok: false, error: e.message }; }
    if (!res.ok) { go.disabled = false; go.textContent = '이어하기'; if (!res.busy) body.insertAdjacentHTML('afterbegin', `<div class="err" style="padding:0 0 8px">${esc(res.error)}</div>`); return; }
    if (typeof saveAccountPref === 'function') saveAccountPref({ account: acc, cli: targetAg, model: meVals.model, effort: meVals.effort, serviceTier: meVals.serviceTier || '' });
    else if (typeof saveCliDefaults === 'function') saveCliDefaults(targetAg, { account: acc, model: meVals.model, effort: meVals.effort });
    d.close();
    await refreshOverview();
    const shortLabel = candidates.find(c => c.agent === targetAg && c.id === acc)?.name || accountDisplayLabel(res.account || { id:acc }, targetAg, 0);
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
// Compare server markup so focus, switches and their live state stay intact.
function patchWidgetReadings(root, previous, html) {
  const owner = root.firstElementChild;
  if (!previous || !owner) return false;
  const parse = source => {
    const template = document.createElement('template');
    template.innerHTML = source;
    return template.content;
  };
  function patch(live, old, next) {
    if (old.isEqualNode(next)) return true;
    if (!live || old.nodeName !== next.nodeName || (live !== root && live.nodeName !== next.nodeName)) return false;
    if (next.nodeType === 3) {
      live.data = next.data;
      return true;
    }
    // A different device, control or measurement layout needs the normal render.
    if (old.childNodes.length !== next.childNodes.length ||
        live.childNodes.length !== next.childNodes.length ||
        old.attributes?.length !== next.attributes?.length) return false;
    const safeAttrs = new Set(['class','style','value','vram','title','aria-label','aria-pressed','aria-expanded','data-label','hidden']);
    for (const attr of next.attributes || []) {
      if (old.getAttribute(attr.name) === attr.value) continue;
      if (!safeAttrs.has(attr.name)) return false;
      live.setAttribute(attr.name, attr.value);
    }
    for (const attr of old.attributes || []) {
      if (!next.hasAttribute(attr.name)) {
        if (!safeAttrs.has(attr.name)) return false;
        live.removeAttribute(attr.name);
      }
    }
    return Array.from(next.childNodes).every((node,i) => patch(live.childNodes[i],old.childNodes[i],node));
  }
  const old = owner._widgetSource?.html === previous ? owner._widgetSource.tree : parse(previous);
  const tree = parse(html);
  if (!patch(root, old, tree)) return false;
  owner._widgetSource = {html, tree};
  return true;
}

let gpuRequest = 0, gpuApplied = 0;
async function refreshGpu() {
  const request = ++gpuRequest;
  let next;
  try { next = await api('/api/gpu', { requireOk:true }); } catch { return false; }
  if (request < gpuApplied) return;
  gpuApplied = request;
  const waitingChanged = (state.gpu?.waiting?.length || 0) !== (next.waiting?.length || 0);
  state.gpu = next;
  for (const el of document.querySelectorAll('[data-gpu-device]')) {
    const device = state.gpu.gpus?.find(g => String(g.key ?? g.index) === el.dataset.gpuDevice);
    const html = gpuDeviceBody(device);
    if (el._metrics !== html) {
      if (!patchWidgetReadings(el, el._metrics, html)) el.innerHTML = html;
      el._metrics = html;
    }
  }
  for (const el of document.querySelectorAll('[data-gpu-job-metrics]')) {
    const id = el.dataset.gpuJobMetrics;
    const t = [...(state.gpu.active || []), ...(state.gpu.waiting || [])].find((job) => job.id === id);
    if (t && t.status===el.dataset.queueState) {
      const html = gpuJobMetricsHTML(t,t.status==='waiting');
      if (el._metrics !== html) {
        el.innerHTML = html;
        el._metrics = html;
      }
    }
    else {
      const panel=el.closest('.drw-panel');
      panel.querySelectorAll('[data-dg]').forEach(b=>b.disabled=true);
      panel.querySelector('[data-gpu-effect]').textContent='작업 상태가 바뀌었습니다. 목록에서 다시 선택하세요.';
    }
  }
  // Only the queue count is shown in the sidebar.
  if (waitingChanged) queueHubPaint();
  else if (!document.hidden && state.sel.kind === 'home') refreshHomeGpuWidgets();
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

function gpuDate(value){
  if (!value || !Number.isFinite(+new Date(value))) return '미측정';
  return new Date(value).toLocaleString(uiLocale(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
}
function gpuJobMetricsHTML(t,waiting){
  const q=state.gpu||{}, device=q.gpus?.find(g=>g.key===t.gpu);
  const keys=waiting && t.lanes?.length ? t.lanes : [t.gpu];
  const row=(label,value,cls='')=>`<div class="drw-kv ${cls}"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
  const start=waiting ? t.expectedStart : t.startedAt || (!t.phase && t.grantedAt);
  const end=t.expectedEnd || (waiting && start && t.estMin ? start+t.estMin*60000 : null);
  return row('상태',waiting ? `대기 중${t.position ? ` · ${t.position}번째` : ''}` : `사용 중 · ${gpuJobPhase(t)}`)+
    row(waiting?'예상 시작':'시작 시각',gpuDate(start))+
    row('예상 종료',gpuDate(end)+(end && t.estSource==='learned'?' (학습됨)':''))+
    row('요청한 장치',gpuJobDevice(t.asked||t.gpu,q))+
    row(waiting?'배정 후보':'배정 GPU',waiting ? keys.map(k=>gpuJobDevice(k,q)).join(' / ') : assignedGpu(t,q))+
    row('예약 VRAM',t.exclusive?'전용 사용':t.memMB>0?fmtMB(t.memMB):'미지정')+
    (waiting?'':row('작업 실측 VRAM',Number.isFinite(t.jobVramMB)?fmtMB(t.jobVramMB):'미측정')+
      row('GPU 전체 메모리',device?.totalMB>0 && Number.isFinite(device.usedMB) ? `${fmtMB(device.usedMB)} / ${fmtMB(device.totalMB)}`:'미측정','gpu-total'));
}
function openGpuHelpDrawer(){
  const samples=[
    ['작업 실행','예상 최대 VRAM과 실행 시간 · 끝나면 자동 해제','ccd gpu run --mem 20G --est 90m --label exp-003 -- python train.py'],
    ['전용 실행','장치 전체를 사용합니다.','ccd gpu run --exclusive --est 2h -- python big_job.py'],
    ['직접 예약','메모리는 G 또는 M, 시간은 h 또는 m','ccd gpu request --mem 8G --est 1h --wait'],
    ['예약 해제','JOB_ID를 받은 예약 ID로 바꾸세요.','ccd gpu release JOB_ID'],
    ['상태 확인','GPU별 대기열과 예약을 확인합니다.','ccd gpu'],
    ['배정 예측','실행 전에 시작·종료 예상 시각을 확인합니다.','ccd gpu plan --mem 12G --est 2h']
  ];
  const bodyHTML=samples.map(([title,note,cmd],i)=>`<section class="gpu-example">
    <div class="row"><b>${title}</b><button class="btn-sm" data-gpu-copy="${i}" aria-label="${esc(title)} 명령 복사">${ICO.copy} 복사</button></div>
    <p class="ums">${note}</p><pre class="mdpre">${esc(cmd)}</pre></section>`).join('')+
    '<p class="ums">대기열 맨 앞 작업의 시작을 늦추지 않는 짧은 작업은 먼저 실행될 수 있습니다.</p>';
  const d=openDrawer({title:'GPU 대기열 CLI 사용법',bodyHTML,focus:true,width:540});
  d.querySelectorAll('[data-gpu-copy]').forEach(b=>b.onclick=()=>copyText(samples[Number(b.dataset.gpuCopy)][2],b));
}
function estimateGpuJob(job){
  return openEstimateDialog({title:`예상 시간 설정 · ${job.label||job.id}`,job,clockOffset:state.gpu?.clockOffset,
    onSubmit:async v=>{
      const body={id:job.id,...(v.includes(':')?{until:v}:{est:v})};
      const r=await api('/api/gpu/est',{method:'POST',body,requireOk:true});
      if(!r.ok) throw Error();
      toast(`예상 ${r.estMin}분으로 설정`);
      return refreshGpu();
    }});
}
function openGpuJobDrawer(t,isWaiting){
  if(!t) return;
  const who=t.requester?.title || (t.requester?.pid ? `pid ${t.requester.pid}`:'알 수 없음');
  const action=t.adopted?'등록 해제':isWaiting?'대기 취소':'예약 해제';
  const effect=t.adopted?'자동 등록만 해제합니다. 프로세스는 계속 실행되고 다시 등록되지 않습니다.':
    isWaiting?'대기열에서 빼고 배정을 취소합니다.':'GPU 예약만 해제합니다. 프로세스는 계속 실행됩니다. 다른 작업이 배정될 수 있으며 원격 결과 회수를 건너뛸 수 있습니다.';
  const bodyHTML=`<div data-gpu-job-metrics="${esc(t.id)}" data-queue-state="${isWaiting?'waiting':'granted'}">${gpuJobMetricsHTML(t,isWaiting)}</div>
    <div class="drw-kv"><span>요청 세션</span><b>${esc(who)}</b></div>
    ${t.backfilled?'<div class="drw-kv"><span>배정</span><b>끼워넣기(Backfill)</b></div>':''}
    ${t.command?`<div class="drw-sec"><div class="drw-lbl">실행 명령</div><pre class="mdpre">${esc(t.command)}</pre></div>`:''}
    <p class="ums" data-gpu-effect role="status">${esc(effect)}</p>`;
  const footerHTML=`<button class="danger ghost" data-dg="release">${action}</button>
    <span class="sp"></span>
    ${isWaiting && t.position>1?'<button data-dg="top">맨 앞으로</button>':''}
    <button class="primary" data-dg="est">${ICO.clock} 예상 시간</button>`;
  const d=openDrawer({title:t.label||t.id,bodyHTML,footerHTML,width:460,focus:true});
  d.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-dg]');
    if(!btn || btn.disabled) return;
    const a=btn.dataset.dg;
    if(a==='est'){d.close();return estimateGpuJob(t);}
    if(a==='release' && !await confirmHubMessage(`${t.label||t.id} · ${action}\n${effect}`)) return;
    btn.disabled=true;
    try{
      await api(a==='top'?'/api/gpu/priority':'/api/gpu/release',{method:'POST',requireOk:true,
        body:{id:t.id,byUser:true,expectedStatus:isWaiting?'waiting':'granted'}});
      d.close();
    }catch{
      btn.disabled=false;
      toast('작업 상태가 바뀌었거나 요청을 처리하지 못했습니다. 대기열을 확인하세요.',4000,'danger');
    }
    await refreshGpu();
  });
}


function gpuHeadroom(g){
  const host=state.gpu?.servers?.find(s=>s.id===g.host);
  const measured=g.totalMB>0 && Number.isFinite(g.usedMB);
  const free=measured?fmtMB(Math.max(0,g.totalMB-g.usedMB)):'미측정';
  const why=g.error?'장치 확인 필요':host?.enabled===false?'서버 배정 중지':g.enabled===false?'장치 배정 중지':
    g.hot?'과열 · 배정 보류':g.exclusive?'전용 사용 중':'배정 허용';
  return `<span class="gpu-free">여유 VRAM ${esc(free)} · ${why}</span>
    <span class="ums">측정 ${esc(gpuDate(g.checkedAt||host?.checkedAt))}${Number.isFinite(g.tempC)?` · ${g.tempC}°C`:''}</span>`;
}

function gpuDial(g, memPct) {
  if (g.error || !Number.isFinite(g.util)) return '';
  const mem = g.totalMB > 0 && Number.isFinite(g.usedMB) ? ` vram="${memPct}"` : '';
  return `<sakuga-dial hub value="${g.util}"${mem} label="GPU ${esc(g.index)} 코어 사용률"></sakuga-dial>`;
}

function gpuDeviceBody(g) {
  if (!g || g.error) return '<div class="empty">장치 측정값을 가져올 수 없습니다.</div>';
  const ext = Math.max(0,g.usedMB-(g.leasedMB||0));
  const memPct = g.totalMB ? Math.round((g.usedMB / g.totalMB) * 100) : 0;
  const seg = (mb, cls) => g.totalMB ? `<i class="${cls}" style="width:${(mb / g.totalMB) * 100}%"></i>` : '';
  const procList = (g.activeProcs?.length ? g.activeProcs : g.procs) || [];
  const known=procList.length || (g.processesKnown ?? (Array.isArray(g.procs) && !g.error));
  const clkInfo = [g.pstate ? `${g.pstate}${/^P[358]$/i.test(g.pstate) ? ' (절전 유휴)' : ''}` : '', g.clockMHz ? `${g.clockMHz}${g.maxClockMHz ? '/' + g.maxClockMHz : ''} MHz` : ''].filter(Boolean).join(' · ');
  return `
    <div class="gpu-total">${gpuHeadroom(g)}</div>
    ${gpuDial(g, memPct)}
    <div class="um"><div class="umt"><span>GPU 코어 사용률</span>${Number.isFinite(g.util)?`<span class="up ${level(g.util)}">${g.util}%</span>`:'미측정'}</div>${Number.isFinite(g.util)?bar(g.util,false,0):''}</div>
    ${g.totalMB>0 && Number.isFinite(g.usedMB) ? `<div class="um"><div class="umt"><span>VRAM · ${fmtMB(g.usedMB)} / ${fmtMB(g.totalMB)}</span><span class="up ${level(memPct)}">${memPct}%</span></div>
      ${g.leasedMB>0?`<span class="ubar gstack">${seg(Math.min(g.leasedMB,g.usedMB),'lease')}${seg(ext,'ext')}</span>
        <div class="ums"><span class="lg lease"></span>대기열 예약 ${fmtMB(g.leasedMB)} · <span class="lg ext"></span>기타 ${fmtMB(ext)}</div>`:bar(memPct,false,0)}</div>`:''}
    <div>
      ${Number.isFinite(g.cpuPct) ? `<div class="drw-kv"><span>서버 CPU</span><b>${g.cpuPct}% (${g.cpuCores}코어, load ${g.cpuLoad})${Number.isFinite(g.ramTotalMB) && !g.unified ? ` · RAM ${(g.ramUsedMB / 1024).toFixed(0)}/${(g.ramTotalMB / 1024).toFixed(0)} GB` : ''}</b></div>` : ''}
      ${Number.isFinite(g.tempC) ? `<div class="drw-kv"><span>온도</span><b>${g.tempC}°C${g.hot ? ' (과열 — 배정 보류)' : ''}</b></div>` : ''}
      ${g.powerW != null ? `<div class="drw-kv"><span>소비 전력</span><b>${g.powerW}W${g.powerLimitW ? ` / ${g.powerLimitW}W` : ''}</b></div>` : ''}
      ${clkInfo ? `<div class="drw-kv"><span>클럭 상태</span><b>${esc(clkInfo)}</b></div>` : ''}
    </div>
    <div class="drw-sec">
      <div class="drw-lbl">활성 GPU 프로세스${known ? ` (${procList.length})` : ''}</div>
      ${procList.length ? procList.map((p) => `<div class="drw-kv"><span>${esc(p.name)}</span><b>${p.sm ? `${p.sm}%` : p.memMB ? fmtMB(p.memMB) : '실행 중'}</b></div>`).join('') : `<div class="empty" style="padding:0">${known?'활성 프로세스 없음':'프로세스 조회 불가'}</div>`}
    </div>`;
}

function openGpuDeviceDrawer(g) {
  if (!g) return;
  const html = gpuDeviceBody(g);
  const body = `<div data-gpu-device="${esc(g.key ?? g.index)}">${html}</div>`;
  const drawer = openDrawer({ title: `${g.server ? g.server + ' · ' : ''}GPU ${g.index} · ${g.name}`, bodyHTML: body, focus:true, footerHTML: '<button data-drw-close>닫기</button>', width: 460 });
  drawer.querySelector('[data-gpu-device]')._metrics = html;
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
      return $(`[role="tab"][data-ghost-tab="${CSS.escape(state.gpuHostTab)}"]`)?.focus();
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
        toast(r.reachable ? `${id} 연결 및 자원 측정 완료` : `${id} · 연결 실패 · SSH 주소와 인증 방식을 확인하세요.`, 4000, r.reachable ? 'default' : 'danger');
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
        toast(r?.ok ? `${id} 원격 CLI 상태 확인 완료` : `${id} · 원격 CLI 연결 실패`, 4000, r?.ok ? 'default' : 'danger');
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
        toast(r?.ok ? `${id}에 ${cli} 설치 완료` : `${cli} 설치 실패`, 5000, r?.ok ? 'default' : 'danger');
        if (typeof viewGpu === 'function') viewGpu();
      } finally {
        if (rcliInstall.isConnected) { rcliInstall.disabled = false; rcliInstall.textContent = origTxt; }
      }
      return;
    }
    const tg = e.target.closest('[data-gtoggle]');
    if (tg) {
      e.stopPropagation();
      const on = tg.dataset.on !== '1';
      const offMsg = isEnUI()
        ? `Turn ${tg.dataset.gtoggle} OFF? No new jobs will be assigned; running jobs will continue.`
        : `${tg.dataset.gtoggle}을(를) OFF로 바꿀까요? 새 작업을 배정하지 않습니다. 이미 실행 중인 작업은 그대로 계속됩니다.`;
      if (!on && !await confirmHubMessage(offMsg)) return;
      tg.disabled=true;
      try {
        await api('/api/gpu/toggle',{method:'POST',requireOk:true,body:{key:tg.dataset.gtoggle,enabled:on}});
        toast(`${tg.dataset.gtoggle} · ${on?'작업 배정 허용':'작업 배정 중지'}`);
        await refreshGpu();
      } catch {
        toast('배정 설정을 저장하지 못했습니다.',4000,'danger');
      } finally { if(tg.isConnected)tg.disabled=false; }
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
      const jobs=[...(state.gpu?.active||[]),...(state.gpu?.waiting||[])];
      const job=jobs.find(t=>String(t.id)===id);
      if (gact==='est' && job) return estimateGpuJob(job);
      return;
    }
    const jRow = e.target.closest('[data-job-row]');
    if (jRow) {
      const q = state.gpu || {};
      const id = jRow.dataset.jobRow;
      const act = (q.active || []).find((x) => String(x.id) === id);
      if (act) return openGpuJobDrawer(act, false);
      const wait = (q.waiting || []).find((x) => String(x.id) === id);
      if (wait) return openGpuJobDrawer(wait, true);
    }
    const dCard = e.target.closest('[data-device-row]');
    if (dCard) {
      const g = (state.gpu?.gpus || []).find((x) => String(x.key || x.index) === dCard.dataset.deviceRow);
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
  const sw = (key,on,host=false,blocked=false) => `<button type="button" class="sw ${on?'on':''}" role="switch" aria-checked="${!!on}"
    aria-label="${esc(key)} · ${host?'서버 전체 배정':'작업 배정'}" data-gtoggle="${esc(key)}" data-on="${on?1:0}" ${blocked?'disabled':''}><i></i>
    ${blocked?'서버 배정 중지':host?(on?'서버 배정 허용':'서버 배정 중지'):(on?'작업 배정 허용':'작업 배정 중지')}</button>`;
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
    const qRow = (t, isWaiting) => `<div class="m-row gpu-job" data-job-row="${esc(t.id)}">
      <span class="dot ${isWaiting ? 'busy' : 'idle'}"></span>
      <div class="m-row-main">
        <button type="button" class="ghost m-row-t gpu-link" data-gjob="${esc(t.id)}">${esc(t.label||t.id)} ${ICO.chevRight}</button>
        <div class="m-row-s">${esc(gpuJobPhase(t))} · ${esc(isWaiting ? gpuJobDevice(t.gpu, q) : assignedGpu(t, q))}</div>
        ${isWaiting && t.expectedStart ? `<div class="m-row-s">예상 시작 ${esc(gpuDate(t.expectedStart))}</div>` : t.expectedEnd ? `<div class="m-row-s">예상 종료 ${esc(gpuDate(t.expectedEnd))}</div>`:''}
        <div class="m-row-s">${t.exclusive ? '전용' : t.memMB > 0 ? `${'예약 VRAM'} ${fmtMB(t.memMB)}` : 'VRAM 예약 미지정'}${!isWaiting ? ` · ${'작업 실측 VRAM'} ${Number.isFinite(t.jobVramMB) ? fmtMB(t.jobVramMB) : '미측정'}` : ''} · ${isWaiting ? `대기 ${mins(t.waitedMs)}` : `사용 ${mins(Date.now() - t.grantedAt)}`}</div>
      </div>
      <div class="m-row-end">
        <button class="ghost icon-btn btn-sm" data-gact="est" data-id="${esc(t.id)}" aria-label="예상 시간 설정" title="예상 시간 설정">${ICO.clock}</button>
      </div>
    </div>`;
    content = !active.length && !waiting.length ? `<div class="h-empty-card">
      ${window.hubAscii?.emblem?.('gpu') || ''}
      <h2>GPU 작업이 없습니다</h2>
      <span>${validGpus.length ? `감지된 GPU ${validGpus.length}개 · 사용 가능 ${validGpus.filter((g) => g.enabled !== false).length}개` : '감지된 GPU가 없습니다'}</span>
      <button type="button" class="btn-sm" data-gtab="devices">GPU · 서버 장치 보기</button>
    </div>` : `<h1 class="sr-only">GPU 대기열</h1>
      <section class="sheet">
        <div class="sheet-hd"><h2>사용 중 <span class="badge c">${active.length}</span></h2><span class="ums" style="margin:0">항목 클릭 시 상세 정보</span></div>
        ${active.map((t) => qRow(t, false)).join('') || '<div class="empty" style="padding:20px 16px">현재 GPU를 사용 중인 작업이 없습니다.</div>'}
      </section>
      <section class="sheet">
        <div class="sheet-hd"><h2>대기 중 <span class="badge" data-wait-count>${waiting.length}</span></h2></div>
        ${waiting.map((t) => qRow(t, true)).join('') || '<div class="empty" style="padding:20px 16px">대기 중인 작업이 없습니다.</div>'}
      </section>`;
  } else if (tab === 'devices') {
    const serverList = q.servers || [];
    const activeHost = serverList.some((s) => s.id === state.gpuHostTab) ? state.gpuHostTab : 'overview';
    const hostTabBtn = (id, label, dotCls = '') => `<button role="tab" data-ghost-tab="${esc(id)}" aria-selected="${activeHost === id}" tabindex="${activeHost === id ? 0 : -1}" class="${activeHost === id ? 'on' : ''}">${dotCls ? `<span class="dot ${dotCls}" style="margin-right:5px"></span>` : ''}<span class="gpu-host-name" title="${esc(label)}">${esc(label)}</span></button>`;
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
        const blocked=serverList.some(s=>s.id===g.host && s.enabled===false);
        const bars=g.error?'':`<div class="gpu-list-bars">
          ${Number.isFinite(g.util)?`<div class="gpu-list-bar"><span class="gpu-list-lbl">코어</span>${bar(g.util,true,0)}<span class="up ${level(g.util)}">${g.util}%</span></div>`:'<div class="gpu-list-bar">코어 미측정</div>'}
          ${g.totalMB>0 && Number.isFinite(g.usedMB)?`<div class="gpu-list-bar"><span class="gpu-list-lbl">VRAM</span>${bar(memPct,true,0)}<span class="up ${level(memPct)}">${memPct}%</span></div>`:''}
        </div>`;
        return `<div class="gpu-list-row" data-device-row="${esc(g.key||g.index)}">
          ${gpuDial(g, memPct)}
          <div class="gpu-list-main">
            <button type="button" class="ghost gpu-link" data-gdev="${esc(g.key||g.index)}"><span class="dot ${dotCls}"></span> GPU ${g.index} · ${esc(shortModel(g.name))} ${ICO.chevRight}</button>
            ${gpuHeadroom(g)}
            ${bars}
          </div>
          ${sw(g.key,g.deviceEnabled??(g.enabled!==false),false,blocked)}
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
        ${gpuListHTML(localGpus) || `<div style="padding:12px 16px"><div class="err" style="margin:0">GPU를 찾지 못했습니다. 드라이버 상태를 확인하세요.</div></div>`}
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
              <h2 style="display:flex;align-items:center;gap:7px;flex-wrap:wrap"><span class="dot ${v.reachable == null ? 'dead' : v.reachable ? 'idle' : 'busy'}"></span>${esc(v.name)} <span class="badge">${esc(v.ssh || v.id)}</span><span class="badge">${v.remoteCliEnabled===false?'원격 CLI 꺼짐':'원격 CLI 허용'}</span></h2>
              <div class="ums" style="margin:3px 0 0">${v.reachable==null?'확인 중':v.reachable?'연결됨':'연결 안 됨'}${quickStats?' · '+esc(quickStats):''}</div>
              ${linkedProjBadges(v.id)}
            </div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="button" class="ghost btn-sm" data-ghost-tab="${esc(v.id)}">상세</button>
              <button type="button" class="ghost btn-sm" data-gpu-edit-srv="${esc(v.id)}">수정</button>
              ${sw(v.id,v.enabled!==false,true)}
            </div>
          </div>
          ${gpuListHTML(srvGpus) || `<div class="empty" style="padding:12px 16px">${v.reachable === false ? '서버에 연결할 수 없습니다.' : '감지된 GPU가 없습니다.'}</div>`}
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
        <div class="uh">${ICO.gpu}<b>CPU</b><span class="up ${rCpuPct != null ? level(rCpuPct) : ''}" style="width:auto;font-size:14px;font-weight:700">${rCpuPct != null ? `${rCpuPct}%` : '측정 대기'}</span></div>
        ${rCpuPct != null ? bar(rCpuPct) : ''}
        <div class="ums">${[hs.cpuCores ? `${hs.cpuCores}코어` : '', Number.isFinite(hs.cpuLoad) ? `Load ${hs.cpuLoad}` : '', Number.isFinite(hs.cpuTemp) ? `${hs.cpuTemp}°C` : ''].filter(Boolean).join(' · ') || 'SSH 연결 후 자동 측정'}</div>
      </div>`;
      const rRamCard = `<div class="ucard compact">
        <div class="uh">${ICO.gpu}<b>RAM</b><span class="up ${rRamPct != null ? level(rRamPct) : ''}" style="width:auto;font-size:14px;font-weight:700">${rRamPct != null ? `${rRamPct}%` : '측정 대기'}</span></div>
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
          ? 'CLI 상태 미확인'
          : !rp.ok
            ? 'CLI 확인 실패 · SSH 연결을 확인하세요.'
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
              <h2 class="gpu-server-title">${esc(srv.name||srv.id)} <span class="badge">${srv.reachable==null?'확인 중':srv.reachable?'연결됨':'연결 안 됨'}</span></h2>
              <div class="ums">${esc(srv.id)}${srv.ssh?' · '+esc(srv.ssh):''}${srv.port?`:${srv.port}`:''}${srv.workdir?` · ${esc(srv.workdir)}`:''}</div>
            </div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button type="button" class="ghost btn-sm" data-gpu-probe-srv="${esc(srv.id)}">${ICO.refresh} 지금 측정</button>
              <button type="button" class="ghost btn-sm" data-gpu-edit-srv="${esc(srv.id)}">수정</button>
              ${sw(srv.id,srv.enabled!==false,true)}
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
          ${gpuListHTML(srvGpus) || `<div style="padding:12px 16px"><div class="err" style="margin:0">${srv.reachable===false?'서버에 연결할 수 없습니다.':'이 서버에서 감지된 GPU가 없습니다.'}</div></div>`}
        </section>`;
    }
  } else {
    const histRows = history.map((t) => `<div class="m-row gpu-history-row" style="cursor:default">
      <span class="dot ${t.status === 'released' ? 'idle' : 'dead'}"></span>
      <div class="m-row-main">
        <div class="m-row-t">${esc(t.label || t.id)} · ${esc(gpuJobPhase(t))}</div>
        <div class="m-row-s gpu-reason">${esc(t.endReason||gpuJobPhase(t))} · ${esc(gpuDate(t.endedAt))}
          ${t.endedAt && (t.startedAt||t.grantedAt||t.createdAt) ? ` · ${t.grantedAt?'소요':'대기'} ${mins(Math.max(0,t.endedAt-(t.startedAt||t.grantedAt||t.createdAt)))}` : ''}</div>
        ${!t.grantedAt || (t.asked && t.asked!==t.gpu) ? `<div class="m-row-s">요청한 장치 ${esc(gpuJobDevice(t.asked||t.gpu,q))}</div>`:''}
        ${t.grantedAt ? `<div class="m-row-s">${esc(assignedGpu(t, q))} · ${'예약 VRAM'} ${t.exclusive ? '전용' : t.memMB > 0 ? fmtMB(t.memMB) : '미지정'} · ${'작업 실측 VRAM'} ${Number.isFinite(t.jobVramMB) ? fmtMB(t.jobVramMB) : '미측정'}</div>` : ''}
        ${t.grantedAt ? `<div class="m-row-s">${'시작 시각'} ${t.startedAt || !t.phase ? esc(new Date(t.startedAt || t.grantedAt).toLocaleTimeString(uiLocale())) : '미측정'}</div>` : ''}
        <div class="m-row-s">${t.fetchStatus==='ok'?'결과 회수 완료':t.fetchError?'결과 회수 실패':''}</div>
        ${t.cleanupStatus ? `<div class="m-row-s">${esc(gpuCleanup(t))}</div>` : ''}
        ${t.canRetryFetch && !t.retryFromHub ? `<div class="m-row-s"><code>ccd gpu fetch ${esc(t.id)}</code></div>` : ''}
      </div>
      ${t.canRetryFetch && t.retryFromHub ? `<button type="button" class="btn-sm" data-gact="fetch" data-id="${esc(t.id)}">결과 회수 재시도</button>` : ''}

    </div>`).join('');
    content = `<h1 class="sr-only">GPU 최근 기록</h1><section class="sheet"><div class="sheet-hd"><h2>최근 작업 기록</h2></div>${histRows || '<div class="empty" style="padding:20px 16px">최근 기록이 없습니다.</div>'}</section>`;
  }
  const fullHtml = `<div class="sys-shell" data-gpu-view="1">${sysTop}<div class="sys-body"><div class="page-wrap">${tabs}${content}</div></div></div>`;
  const viewEl = $('#view');
  const previous = viewEl.querySelector('[data-gpu-view]') && viewEl._lastGpuHtml;
  if (previous === fullHtml) return;
  viewEl._lastGpuHtml = fullHtml;
  const metrics = () => [...viewEl.querySelectorAll('[data-wait-count], [data-device-row] .gpu-list-bar .up')]
    .map(el => [el.closest('[data-device-row]')?.dataset.deviceRow + ':' +
      (el.parentElement.querySelector('.gpu-list-lbl')?.textContent || 'waiting'), el]);
  const before = new Map(metrics().map(([key, el]) => [key, el.textContent]));
  if (tab !== 'devices' || !patchWidgetReadings(viewEl, previous, fullHtml)) {
    replaceTabbedContent(viewEl, fullHtml);
    viewEl.querySelectorAll('[data-gtoggle]').forEach(button => window.hubSakuga?.toggle(button));
  }
  for (const [key, el] of metrics()) {
    if (before.has(key) && before.get(key) !== el.textContent) {
      el.classList.add('metric-pop');
      el.onanimationend = () => el.classList.remove('metric-pop');
    }
  }
}

// Older hubs may send raw SSH stderr. Only display local messages for known codes.
function gpuConnectionHint(code) {
  const hints = {
    sftp_only: ['SFTP 전용 서버입니다. SSH 셸을 지원하는 서버를 선택하세요.', 'SFTP only. Choose a server with SSH shell access.'],
    missing_cli: ['Hub PC의 OpenSSH 설치 상태를 확인하세요.', 'Check that OpenSSH is installed on the Hub PC.'],
    host_key_failed: ['호스트 키 검증 실패. known_hosts 등록 상태를 확인하세요.', 'Host key verification failed. Check known_hosts.'],
    timeout: ['연결 시간이 초과됐습니다. 네트워크와 방화벽을 확인하세요.', 'Connection timed out. Check the network and firewall.'],
    connection_refused: ['서버에서 연결을 거부했습니다. SSH 포트와 sshd를 확인하세요.', 'Connection refused. Check the SSH port and sshd.'],
    unreachable: ['서버에 도달할 수 없습니다. 주소와 네트워크를 확인하세요.', 'Host unreachable. Check the address and network.'],
    ssh_failed: ['SSH 주소, known_hosts와 인증 정보를 확인하세요.', 'Check the SSH address, known_hosts and credentials.'],
    auth_failed: ['SSH 인증 실패. 사용자명, SSH 키 또는 비밀번호를 확인하세요.', 'SSH authentication failed. Check the username, SSH key or password.'],
    connection_closed: ['서버 연결이 예기치 않게 끊겼습니다.', 'The server closed the connection unexpectedly.']
  };
  if (!Object.hasOwn(hints,code)) return '저장 완료 · 연결 실패 · 주소, 포트와 인증 방식을 확인하세요.';
  return isEnUI() ? 'Saved · Connection failed · '+hints[code][1] : '저장 완료 · 연결 실패 · '+hints[code][0];
}

function openGpuServerDrawer(existing = null, onSaved, nativeRemote = state.gpu?.nativeRemote === true) {
  let isEdit = !!existing?.id;
  const pwdPlaceholder = existing?.hasPassword ? '저장됨 (변경 시에만 입력)' : '비밀번호 방식일 때 입력';
  const drw = openDrawer({
    title: isEdit ? `원격 GPU 서버 수정 · ${existing.name || existing.id}` : '원격 GPU 서버 추가 (SSH)',
    width: 480,
    focus: true,
    bodyHTML: `<div class="ops-stack">
      <p class="ums" style="margin:0">${nativeRemote ? 'Linux 서버의 호스트 키를 이 PC의 known_hosts에 등록하세요. 저장하면 SSH 연결과 RAM·GPU 상태를 확인합니다.' : 'SSH 키 또는 비밀번호로 접속 가능한 리눅스 GPU 서버를 등록하면 재시작 없이 즉시 CPU·RAM·GPU를 측정합니다.'}</p>
      <strong>연결 정보</strong>
      <label style="display:flex;flex-direction:column;gap:4px"><span>표시 이름</span>
        <input type="text" data-gsrv-in="name" placeholder="예: 학습 서버 (A100)" value="${esc(existing?.name || '')}">
      </label>
      <label style="display:flex;flex-direction:column;gap:4px"><span>SSH 접속 (user@host)</span>
        <input type="text" data-gsrv-in="ssh" placeholder="예: ubuntu@10.10.20.93" value="${esc(existing?.ssh || '')}">
      </label>
      <div class="row gsrv-auth">
        <label>인증 방식<select data-gsrv-auth><option value="key">SSH 키</option><option value="password" ${existing?.hasPassword && !existing?.key?'selected':''}>비밀번호</option></select></label>
        <label><span>SSH 포트 (선택)</span>
          <input type="number" data-gsrv-in="port" placeholder="22" value="${esc(existing?.port || '')}">
        </label>
      </div>
      <label class="ops-stack"><span>SSH 비밀번호</span>
          <input type="password" data-gsrv-in="password" placeholder="${pwdPlaceholder}" autocomplete="new-password">
        </label>
      <label class="ops-stack"><span>SSH 키 경로 (기본 키는 비워 두세요)</span>
        <input type="text" data-gsrv-in="key" placeholder="C:\\Users\\...\\.ssh\\id_ed25519" value="${esc(existing?.key || '')}">
      </label>
      <label for="gsrvWorkdir">원격 작업 폴더 (기본 경로 · 선택)</label>
      ${remoteFolderInput(`<input type="text" data-gsrv-in="workdir" id="gsrvWorkdir" placeholder="/home/user/work" value="${esc(existing?.workdir || '')}" style="flex:1;min-width:112px">`)}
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
          ${nativeRemote ? '<span class="ums">원격 서버의 CLI 계정을 사용합니다. 로컬 계정과 설정 파일은 전송하지 않습니다.</span>' : `<label class="row" style="gap:8px;align-items:center;cursor:pointer">
            <input type="checkbox" data-gsrv-vault ${existing?.syncVault !== false ? 'checked' : ''}>
            <span>AGENTS.md · CLAUDE.md 자동 동기화 (Hub 계정 격리)</span>
          </label>`}
        </div>
      </details>
      <details><summary>GPU 대기열 설정</summary>
      <label style="display:flex;flex-direction:column;gap:4px"><span>Python 실행 경로 (선택)</span>
        <input type="text" data-gsrv-in="python" placeholder="/home/user/venv/bin/python" value="${esc(existing?.python || '')}">
      </label>
      <label class="row" style="gap:8px;align-items:center;cursor:pointer">
        <input type="checkbox" data-gsrv-auto ${existing?.auto ? 'checked' : ''}>
        <span><code>--gpu auto</code> 요청 시 자동 배정 대상에 포함</span>
      </label></details>
      <output role="status" data-gsrv-status></output>
      ${isEdit && !onSaved ? `<div class="gpu-delete"><button type="button" class="ghost danger btn-sm" data-gpu-del-srv="${esc(existing.id)}">${esc(existing.name||existing.id)} · 서버 삭제</button></div>`:''}
    </div>`,
    footerHTML: `<button type="button" data-drw-close>취소</button><button type="button" class="primary" data-gsrv-save>저장 및 연결 테스트</button>`,
  });
  const auth=$('[data-gsrv-auth]',drw), status=$('[data-gsrv-status]',drw);
  const password=$('[data-gsrv-in=password]',drw), key=$('[data-gsrv-in=key]',drw);
  auth.onchange=()=>{
    password.closest('label').hidden = auth.value!=='password';
    key.closest('label').hidden = auth.value!=='key';
  };
  auth.onchange();
  const remove=$('[data-gpu-del-srv]',drw);
  const saveBtn = $('[data-gsrv-save]', drw);
  const syncFolders=bindRemoteFolders(drw,$('[data-gsrv-in=workdir]',drw),()=>existing);
  const busy=on=>drw.querySelectorAll('input,select,textarea,[data-gsrv-save],[data-gpu-del-srv]').forEach(el=>el.disabled=on);
  if (remove) remove.onclick=async()=>{
    if (!await confirmHubMessage(`${existing.name||existing.id} (${existing.id}) · Hub 목록에서 이 서버를 삭제할까요?`)) return;
    busy(true);
    try {
      await api('/api/gpu/servers',{method:'POST',requireOk:true,body:{action:'delete',id:existing.id}});
      if (state.gpuHostTab===existing.id) state.gpuHostTab='overview';
      drw.close();
      toast(`원격 서버 '${existing.id}'를 삭제했습니다`);
      await refreshGpu();
    } catch {
      status.textContent='서버를 삭제하지 못했습니다. 연결 상태를 확인하세요.';
      busy(false);
    }
  };
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const viaKey = auth.value==='key';
      const ssh = $('[data-gsrv-in=ssh]',drw);
      if (!ssh.value.trim()) { status.textContent='SSH 접속 주소를 입력하세요.'; ssh.focus(); return; }
      if (!viaKey && !password.value && !existing?.hasPassword) {
        status.textContent='비밀번호를 입력하거나 SSH 키를 선택하세요.';
        password.focus(); return;
      }
      if (viaKey && existing?.hasPassword && !existing?.key && !await confirmHubMessage('인증을 SSH 키로 바꾸면 이 서버의 저장된 비밀번호가 삭제됩니다. 변경할까요?')) return;
      busy(true);
      status.textContent='서버 설정을 저장하고 연결을 확인합니다.';
      saveBtn.textContent = '연결 확인 중…';
      const payload = { action: 'save', ...(isEdit ? { id: existing.id } : {}) };
      drw.querySelectorAll('[data-gsrv-in]').forEach((el) => {
        const k = el.dataset.gsrvIn;
        const v = k === 'password' ? el.value : el.value.trim();
        if (k !== 'password' || v !== '') payload[k] = v;
      });
      if (viaKey) { delete payload.password; payload.clearPassword = !!existing?.hasPassword && !existing?.key; }
      else delete payload.key;
      payload.auto = !!$('[data-gsrv-auto]', drw)?.checked;
      payload.remoteCliEnabled = !!$('[data-gsrv-rcli]', drw)?.checked;
      if (!nativeRemote) payload.syncVault = !!$('[data-gsrv-vault]', drw)?.checked;
      try {
        const r = await api('/api/gpu/servers', { method: 'POST', requireOk: true, body: payload });
        if (!drw.isConnected) return refreshGpu();
        if (!r.reachable) {
          existing={id:r.id,name:payload.name,key:payload.key,hasPassword:!viaKey || (!!existing?.hasPassword && !payload.clearPassword)};
          isEdit=true;
          syncFolders();
          password.value='';
          if (existing.hasPassword) password.placeholder='저장됨 (변경 시에만 입력)';
          status.textContent=gpuConnectionHint(r.errorCode);
          saveBtn.textContent='수정 후 연결 확인';
          busy(false);
          if(remove)remove.textContent=`${existing.name||existing.id} · 서버 삭제`;
          status.scrollIntoView({block:'nearest'});
          return refreshGpu();
        }
        drw.close();
        toast(`${r.id} · 저장 완료 · 연결됨`);
        if (onSaved) return onSaved(r.id);
        state.gpuHostTab = r.id;
        await refreshGpu();
      } catch (err) {
        busy(false);
        saveBtn.textContent = '저장 및 연결 테스트';
        status.textContent=err.status===400 ? '저장 실패 · SSH 주소와 포트를 확인하세요.' : '저장 여부 확인 필요 · 서버 목록을 확인하세요.';
      }
    };
  }
}

function remoteFolderInput(input) {
  return `<div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
    ${input}
    <button type="button" class="btn-sm ghost" data-gsrv-fav-add aria-label="원격 폴더 즐겨찾기 추가" title="현재 경로를 즐겨찾기에 저장">★</button>
    <button type="button" class="btn-sm" data-gsrv-browse>폴더 찾아보기</button>
  </div>
  <div data-gsrv-favs class="row" style="gap:5px;flex-wrap:wrap" hidden></div>
  <div data-gsrv-ls-box role="region" aria-label="원격 폴더 선택" class="ops-stack" hidden></div>`;
}
// Keep successful, unpinned paths in this tab only. Never store the SSH address or credentials.
function recentRemoteFolders(hostId, path) {
  if (!hostId) return [];
  const key = 'ach-remote-recent:' + hostId;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || '[]');
    const paths = Array.isArray(saved) ? saved.filter(p => typeof p === 'string' && p.length <= 512) : [];
    if (path && path.length <= 512 && !path.includes('://')) {
      sessionStorage.setItem(key, JSON.stringify([path, ...paths.filter(p => p !== path)].slice(0, 8)));
    }
    return paths;
  } catch { return []; }
}
function bindRemoteFolders(drw,workdirIn,host) {
  let listing=0;
  const choose = path => {
    workdirIn.value=path;
    workdirIn.dispatchEvent(new Event('input',{bubbles:true}));
    workdirIn.focus();
  };
  const favsEl = $('[data-gsrv-favs]', drw);
  const favAddBtn = $('[data-gsrv-fav-add]', drw);
  const browseBtn = $('[data-gsrv-browse]', drw);
  const lsBox = $('[data-gsrv-ls-box]', drw);
  const REMOTE_DIRS_KEY = 'ach-remote-dirs';
  const readRemoteDirs = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(REMOTE_DIRS_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.map((it) => (typeof it === 'string' ? { hostId: '', path: it } : { hostId: String(it?.hostId || ''), path: String(it?.path || '') }))
        .filter((it) => it.path.trim());
    } catch { return []; }
  };
  const writeRemoteDirs = (arr) => {
    try { localStorage.setItem(REMOTE_DIRS_KEY, JSON.stringify(arr.slice(0, 16))); } catch {}
  };
  const renderFavDirs = () => {
    if (!favsEl) return;
    const hostId = host()?.id || '';
    const all = readRemoteDirs();
    const folders=all.filter(it=>it.hostId===hostId);
    const shown=folders.slice(0,8);
    const info=host();
    if(workdirIn.list){
      const paths=new Set([info?.remoteDir,...recentRemoteFolders(hostId),...(info?.remotePaths||[]),...folders.map(it=>it.path)]);
      workdirIn.list.replaceChildren(...[...paths].filter(Boolean).map(p=>new Option(p,p)));
    }
    favsEl.hidden = !shown.length;
    favsEl.innerHTML = shown.map((it, i) => `<span class="badge" style="gap:3px;padding-right:4px">
      <button type="button" class="ghost" data-gsrv-fav-pick="${esc(it.path)}" style="padding:0;min-height:0;border:0;background:transparent;font-size:11.5px;color:inherit;cursor:pointer" title="${esc(it.path)} 적용">${esc(it.path.length > 28 ? '…' + it.path.slice(-26) : it.path)}</button>
      <button type="button" class="ghost" data-gsrv-fav-rm="${esc(it.path)}" data-gsrv-fav-host="${esc(it.hostId)}" aria-label="${esc(it.path)} 즐겨찾기 삭제" style="padding:0 2px;min-height:0;border:0;background:transparent;font-size:11px;color:var(--muted);cursor:pointer">×</button>
    </span>`).join('');
    favsEl.querySelectorAll('[data-gsrv-fav-pick]').forEach((btn) => {
      btn.onclick = () => { choose(btn.dataset.gsrvFavPick); };
    });
    favsEl.querySelectorAll('[data-gsrv-fav-rm]').forEach((btn) => {
      btn.onclick = () => {
        const rmPath = btn.dataset.gsrvFavRm;
        const rmHost = btn.dataset.gsrvFavHost;
        writeRemoteDirs(readRemoteDirs().filter((it) => !(it.path === rmPath && it.hostId === rmHost)));
        renderFavDirs();
      };
    });
  };
  if (favAddBtn) {
    favAddBtn.onclick = () => {
      const p = workdirIn.value.trim();
      if (!p) { toast('즐겨찾기에 저장할 원격 폴더 경로를 입력하세요.'); workdirIn.focus(); return; }
      const hostId = host()?.id || '';
      const next = [{ hostId, path: p }, ...readRemoteDirs().filter((it) => !(it.path === p && it.hostId === hostId))];
      writeRemoteDirs(next);
      renderFavDirs();
      toast('자주 쓰는 원격 폴더에 추가했습니다.');
    };
  }
  const loadRemoteDir = async (targetPath) => {
    const hostId=host()?.id;
    if (!hostId) {
      lsBox.hidden = false;
      lsBox.innerHTML = '<div class="ums" style="margin:0">먼저 서버를 저장한 뒤 원격 폴더를 찾아볼 수 있습니다.</div>';
      return;
    }
    const seq=++listing;
    browseBtn.disabled=true;
    lsBox.hidden = false;
    lsBox.innerHTML = '<div class="ums" role="status" style="margin:0">원격 폴더 목록을 조회하는 중…</div>';
    try {
      const r = await api('/api/remote-cli/ls', {
        method: 'POST', requireOk: true, body: { hostId, path: targetPath || '~' },
      });
      if (!drw.isConnected || seq!==listing || host()?.id!==hostId) return;
      const curPath = String(r?.path || r?.cwd || targetPath || '~');
      const rawEntries = Array.isArray(r?.entries) ? r.entries : (Array.isArray(r?.dirs) ? r.dirs.map((name) => ({ name, isDir: true })) : []);
      const dirs = rawEntries.filter((e) => (typeof e === 'string' ? true : (e.isDir ?? e.type === 'dir' ?? true)))
        .map((e) => (typeof e === 'string' ? e : String(e?.name || ''))).filter(Boolean);
      const parentPath = (typeof r?.parent === 'string' && r.parent) ? r.parent : (curPath.replace(/\/+$/, '').replace(/\/[^/]+$/, '') || '/');
      lsBox.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <code style="font-size:11.5px;min-width:0;overflow-wrap:anywhere">${esc(curPath)}</code>
          <div class="row" style="gap:4px">
            <button type="button" class="btn-sm ghost" data-gsrv-ls-go="${esc(parentPath)}" ${curPath==='/'?'disabled':''}>상위 폴더</button>
            <button type="button" class="btn-sm primary" data-gsrv-ls-pick="${esc(curPath)}">이 경로 선택</button>
            <button type="button" class="btn-sm ghost" data-gsrv-ls-close>닫기</button>
          </div>
        </div>
        <div class="row" style="gap:5px;flex-wrap:wrap;max-height:130px;overflow:auto">
          ${dirs.length ? dirs.map((name) => {
            const full = curPath === '/' ? `/${name}` : `${curPath.replace(/\/+$/, '')}/${name}`;
            return `<button type="button" class="btn-sm ghost" data-gsrv-ls-go="${esc(full)}" title="${esc(name)}" style="font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">📁 ${esc(name)}</button>`;
          }).join('') : '<span class="ums" style="margin:0">하위 폴더가 없습니다.</span>'}
        </div>${r?.truncated ? '<div class="ums" style="margin:0">일부 폴더만 표시되었습니다(상위 200개 제한).</div>' : ''}`;
      lsBox.querySelector('[data-gsrv-ls-close]').onclick = () => { lsBox.hidden = true; browseBtn.focus(); };
      lsBox.querySelector('[data-gsrv-ls-pick]').onclick = () => {
        choose(curPath);
      };
      lsBox.querySelectorAll('[data-gsrv-ls-go]').forEach((btn) => {
        btn.onclick = () => { void loadRemoteDir(btn.dataset.gsrvLsGo); };
      });
      lsBox.querySelector('[data-gsrv-ls-pick]').focus();
    } catch (err) {
      if (!drw.isConnected || seq!==listing || host()?.id!==hostId) return;
      lsBox.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;gap:6px">
        <span class="badge lim" role="alert">✕ 조회 실패</span>
        <button type="button" class="btn-sm ghost" data-gsrv-ls-close>닫기</button>
      </div><div class="ums" style="margin:0;color:var(--danger)">${esc(err?.message || '원격 폴더를 읽지 못했습니다. SSH 연결과 경로 권한을 확인하세요.')}</div>`;
      lsBox.querySelector('[data-gsrv-ls-close]').onclick = () => { lsBox.hidden = true; browseBtn.focus(); };
      lsBox.querySelector('[data-gsrv-ls-close]').focus();
    } finally {
      if(seq===listing)browseBtn.disabled=false;
    }
  };
  browseBtn.onclick = () => {
    const path=workdirIn.value.trim().replace(/^\$HOME(?=\/|$)/,'~');
    void loadRemoteDir(/^[/~]/.test(path)?path:'~');
  };
  const hide=()=>{
    ++listing;
    lsBox.hidden=true;
    lsBox.replaceChildren();
    browseBtn.disabled=false;
  };
  workdirIn.addEventListener('input',hide);
  renderFavDirs();
  return ()=>{ hide(); renderFavDirs(); };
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
      const efforts = (o.efforts || []).filter(e => e.id);
      const modelHtml = [`<option value="">CLI 기본 모델</option>`,
        ...models.map((m) => `<option value="${esc(m.id)}"${m.id === selectedModel ? ' selected' : ''}>${esc(window.HUB_DIRECT_CLI?.modelLabel?.(m) || m.label || m.id)}</option>`)].join('');
      const effortHtml = [`<option value="">기본 추론</option>`,
        ...efforts.map((ef) => `<option value="${esc(ef.id)}"${ef.id === selectedEffort ? ' selected' : ''}>${esc(ef.label || ef.id)}</option>`)].join('');
      return { modelHtml, effortHtml };
    };
    const { modelHtml, effortHtml } = fillModels(data.agent, data.model, data.effort);
    const statusBadge = apiChat ? '<span class="badge ok">API 관제 연결됨</span>' : t
      ? `<span class="badge ok">실행 중 · t:${esc(t.id)} (${esc(t.agent || data.agent)})</span>`
      : '<span class="badge">실행 중 아님</span>';
    const method = data.enabled ? '시작 시 켜짐' : '수동 시작';
    const every = Number(data.checkEveryMin ?? 180);
    const summary = method + (every ? ` · ${every}분마다` : ' · 정기 점검 끔') +
      (every && data.nextCheckDue ? ` · 다음 ${new Date(data.nextCheckDue).toLocaleTimeString(uiLocale(), {hour:'2-digit',minute:'2-digit'})} 이후` : '');
    const hint = host.closest('.settings-group')?.querySelector('.settings-label small');
    if (hint) { hint.textContent = summary; hint.title = summary; }
    const badgeHost = document.getElementById('opStatusBadgeSlot');
    if (badgeHost) badgeHost.innerHTML = statusBadge;
    host.innerHTML = `<div class="op-settings-body">
      <b>시작 조건</b><div class="ums">${esc(summary)} · 작업 중이면 점검이 늦어질 수 있습니다.</div>
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
        <span class="ums" style="margin:0">작업 폴더: <code class="mono">${esc(data.dir || '')}</code></span>
        ${t || apiChat ? `<button type="button" class="btn-sm" id="opOpenTerm">관제 ${apiChat ? '대화' : '터미널'} 열기 ↗</button><button type="button" class="btn-sm danger ghost" id="opStop">중지</button>` : ''}
      </div>
      <div class="op-policy-grid">
        <label class="row"><input type="checkbox" id="opEnabled"${data.enabled ? ' checked' : ''}><span>허브 시작 시 자동 실행</span></label>
        <label>정기 점검 주기 (분, 0=끔)<input type="number" id="opInterval" min="0" max="1440" required value="${esc(String(data.checkEveryMin ?? 180))}"></label>
      </div>
      <b>실행 방식과 권한</b>
      <div class="op-policy-grid">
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
        <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="opSkipPerms"${data.skipPermissions ? ' checked' : ''}><span>권한 확인 건너뛰기</span></label>
      </div>
      <b>공지 대상</b><div>
        <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="opNoticeDeliver"${data.noticeDeliver ? ' checked' : ''}><span>터미널에 공지 자동 입력</span></label>
      </div>
      ${data.hasCustomCommand ? '<div class="ums" style="margin:0;color:var(--warn)">현재 config.json의 사용자 지정 command가 적용 중입니다. 저장하면 선택한 CLI 설정으로 전환됩니다.</div>' : ''}
      <div class="settings-summary" id="opPreview" aria-live="polite"></div>
      <div class="ums">설정만 저장하면 새 관제 세션을 시작하지 않습니다.</div>
      <div class="row" style="gap:8px;justify-content:flex-end">
        <button type="button" id="opSaveOnly">설정만 저장</button>
        <button type="button" class="primary" id="opSaveRestart">${t || apiChat ? '저장 후 관제 세션 재시작' : '저장 후 관제 세션 시작'}</button>
      </div>
    </div>`;

    const opNotice = $('#opNoticeDeliver',host);
    const effects = () => {
      const parts = [$('#opAgent',host).selectedOptions[0]?.textContent, $('#opModel',host).value,
        $('#opEnabled',host).checked ? '허브 시작 시 자동 실행' : '수동 시작'];
      const mins = Number($('#opInterval',host).value);
      parts.push(mins ? `점검 간격 ${mins}분` : '정기 점검 끔');
      parts.push($('#opAgent',host).value === 'local' ? '대화·도구 결과를 선택 서버로 전송' :
        $('#opSkipPerms',host).checked ? '권한 확인 건너뛰기' : '권한 확인 사용');
      const msg = opNotice.checked ? '공지 시 Claude·Codex·AGY 중 작업 중이거나 최근 1시간 내 활성인 터미널에 입력합니다. 관제와 프로젝트 작업 터미널은 제외됩니다.' : '공지는 게시판에만 기록합니다.';
      return parts.filter(Boolean).join(' · ') + '\n' + msg;
    };
    const preview = () => { $('#opPreview',host).textContent = effects(); };
    host.oninput = preview;
    host.onchange = preview;
    host.onclick = async (e) => {
      if (e.target.closest('#opOpenTerm')) {
        if (apiChat) return select({ kind: 'structured', id: apiChat.id });
        if (t) return select({ kind: 'term', id: t.id });
      }
      if (e.target.closest('#opStop')) {
        if (!await confirmHubAction({title:'관제 중지',target:data.agent,detail:'현재 관제 세션과 이 세션의 정기 점검을 중지합니다.', action:'중지'})) return;
        try { await api('/api/operator', { method: 'POST', body: { action: 'stop' }, requireOk:true }); }
        catch (error) { return toast(error.message); }
        toast('관제 세션을 중지했습니다.');
        await refreshOverview();
        return mountOperatorSettings(host);
      }
      const saveBtn = e.target.closest('#opSaveOnly');
      const restartBtn = e.target.closest('#opSaveRestart');
      if (saveBtn || restartBtn) {
        if (!$('#opInterval',host).reportValidity()) return;
        if (restartBtn && !await confirmHubAction({title:restartBtn.textContent, target:data.dir || '관제 세션', detail:effects(), action:t || apiChat ? '재시작' : '시작'})) return;
        if (!restartBtn && apiChat && $('#opAgent',host).value !== data.agent &&
            !await confirmHubAction({title:'관제 방식 변경',target:data.agent,detail:'설정을 저장하면 연결된 API 관제가 중지됩니다.',action:'저장'})) return;
        const buttons = [$('#opSaveOnly',host),$('#opSaveRestart',host),$('#opStop',host)].filter(Boolean);
        buttons.forEach(b=>{b.disabled=true;});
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
          buttons.forEach(b=>{b.disabled=false;});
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
    preview();
  };
  const [data, cliOpts, localData] = await Promise.all([
    api('/api/operator'),
    api('/api/projects/cli-options').catch(() => ({})),
    api('/api/local-llm/servers').catch(() => ({})),
  ]);
  if (!host.isConnected) return;
  if (data.error) throw new Error(data.error);
  render(data, cliOpts, (localData.servers || []).filter(item => item.models?.length));
}
window.mountOperatorSettings = mountOperatorSettings;
window.viewOperator = () => viewAppearance({ focusSection: 'operator' });
