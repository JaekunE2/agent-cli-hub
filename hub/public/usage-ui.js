// ---------- AI usage (relayed from ai-usage-dashboard :4777) ----------
let agyPollTimer = null;
let agyBenefitsPollTimer = null;
let usageRequest=0, agyRequest=0;
function usageReadOnly() {
  return window.HUB_RELAY || window.HUB_RELAY_NATIVE || (typeof IS_REMOTE !== 'undefined' && IS_REMOTE) ||
    !!state.agySwapAccounts?.some(a => a.remote);
}
function startAgyRequest() {
  clearTimeout(agyPollTimer);
  agyPollTimer = null;
  return ++agyRequest;
}
function receiveAgyQuota(request, data, error) {
  if (request !== agyRequest) return;
  if (!data) {
    state.agyRefreshing = state.agySwapRefreshing = false;
    state.agyError = state.agySwapError = error?.message || '조회 실패';
  } else {
    if ('quota' in data) state.agyQuota = data.quota;
    if (typeof data.swapAvailable === 'boolean') state.agySwapAvailable = data.swapAvailable;
    if (Array.isArray(data.swapAccounts)) {
      state.agySwapAccounts = data.swapAccounts;
      state.agySwapAvailable = data.swapAvailable !== false;
    }
    state.agySwapError = data.swapError || null;
    state.agyError = data.ok === false ? (data.error || '조회 실패') : (data.lastError || null);
    state.agyRefreshing = !!data.refreshing;
    state.agySwapRefreshing = !!data.swapRefreshing;
    if (data.refreshing || data.swapRefreshing) {
      agyPollTimer = setTimeout(() => {
        if (request !== agyRequest) return;
        agyPollTimer = null;
        api('/api/agy/quota').then(next => receiveAgyQuota(request, next),
          err => receiveAgyQuota(request, null, err));
      }, 4500);
    }
  }
  paintBrandStatus();
  queueHubPaint();
  if (state.sel.kind === 'usage') paintUsage();
  document.dispatchEvent(new Event('agy-quota'));
}
function usageStamp(value) {
  const d = value && new Date(value);
  return d && Number.isFinite(+d) ? d.toLocaleString(uiLocale(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '조회 시각 미제공';
}
function usageResult(data,last) {
  if (!data?.available) return last?.available ? {...last,stale:true,error:data?.error} : data;
  // Google CLI logins are listed by /agy/quota, including those with opaque relay IDs.
  const accounts = (data.accounts || []).filter(a=>a.id!=='agy-cli' && usageKindOf(a)!=='agy').map(a=>{
    if (a.ok || !a.id) return a;
    const old=last?.accounts?.find(p=>p.id===a.id && p.provider===a.provider && p.label===a.label && p.email===a.email && (p.ok||p.previous));
    return old ? {...a, meters:old.meters, previous:true, lastSuccess:old.previous ? old.lastSuccess : old.fetchedAt||last.generatedAt} : a;
  });
  return {...data,accounts:dedupeUsageAccounts(accounts),registrations:accounts};
}
async function refreshUsage(force, dashboardOnly=false) {
  if (!force && state.usageLoading) return;
  const readOnly = usageReadOnly();
  const query = force && !readOnly ? '?force=1' : '';
  const request=++usageRequest;
  state.usageLoading=!!force;
  if (dashboardOnly && state.sel.kind==='usage') paintUsage();
  if (state.sel.kind === 'usage' && !state.usage) paintUsage();
  // Decouple slow /api/agy/benefits (~6-19s) and /api/agy/quota?force=1 (~6s CLI probe)
  // so Claude/Codex usage cards paint in <500ms instead of blocking on AGY/Flow probes.
  if (!dashboardOnly && state.features?.agy !== false) {
    if (!readOnly) api('/api/agy/benefits' + query).then((bVal) => {
      if (bVal?.accounts) {
        state.agyBenefits = bVal.accounts;
        state.agyBenefitsCli = bVal.cli || null;
        if (state.sel.kind === 'usage') paintUsage();
      }
      if (!force && bVal?.refreshing) {
        clearTimeout(agyBenefitsPollTimer);
        agyBenefitsPollTimer = setTimeout(async () => {
          try {
            const nextB = await api('/api/agy/benefits');
            if (nextB?.accounts) {
              state.agyBenefits = nextB.accounts;
              state.agyBenefitsCli = nextB.cli || null;
              if (state.sel.kind === 'usage') paintUsage();
            }
          } catch {}
        }, 5000);
      }
    }).catch(() => {});
    if (force) {
      state.agyRefreshing = true;
      if (state.sel.kind === 'usage') paintUsage();
    }
    const agy = startAgyRequest();
    api('/api/agy/quota' + query).then((aVal) => {
      if (agy!==agyRequest) return;
      receiveAgyQuota(agy, aVal);
      if (force && aVal?.ok === false && aVal.error) {
        toast(`Antigravity 조회 실패: ${aVal.error}`, 5000, 'danger');
      }
    }, err => receiveAgyQuota(agy, null, err));
  }
  const result=await api('/api/usage' + query)
    .catch(error=>({available:false,error:error.message || '오류'}));
  if (request!==usageRequest) return;
  state.usageLoading=false;
  state.usage=usageResult(result,state.usage);
  paintBrandStatus();
  queueHubPaint();
  if (state.sel.kind === 'usage') paintUsage();
}
// usage percents: whole numbers (APIs send values like 6.593538461538461)
const pctTxt = (p) => (p == null ? '' : String(Math.round(Number(p))));
const level = (p) => (limitLow(p) ? 'hi' : p >= 70 ? 'mid' : 'lo');
function untilText(iso) {
  if (!iso) return '';
  const s = (new Date(iso) - Date.now()) / 1000;
  if (s <= 0) return '리셋됨';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}일 ${h}시간 후` : h ? `${h}시간 ${m}분 후` : `${m}분 후`;
}
function usageEmail(a) {
  const email = String(a.email || '').trim();
  const label = String(a.label || '').trim();
  const value = email || (a.ok === false ? label : '');
  return /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(value) ? value : '';
}
function usageAlias(a) {
  const label = String(a.label || '').trim().replace(/\s*\((?:이 PC|this PC)\)$/i, '');
  if (/@/.test(label) || /^(?:chatgpt( *\/ *codex)?|codex|claude( code)?|cursor|antigravity|gemini)$/i.test(label)) return '';
  return label;
}
function shortLabel(a) {
  if (usageReadOnly() && typeof accountDisplayLabel === 'function')
    return accountDisplayLabel({...a,plan:''},usageKindOf(a),state.usage?.accounts?.indexOf(a));
  return usageAlias(a) || String(a.email || a.label || '').trim().split('@')[0] || a.provider || 'AI 계정';
}
function usagePlan(a) {
  const plan=String(a.plan || '').trim();
  return plan.replace(/^(?:(?:ChatGPT|Codex)\s+)?(pro|plus)$/i, (_,p)=>p.length===3?'Pro':'Plus');
}
function planBadge(plan) {
  return plan ? '<span class="badge usage-plan">'+esc(plan)+'</span>' : '';
}
const bar = (pct, thin, min = 2) => `<span class="ubar${thin ? ' thin' : ''}"><i class="${level(pct)}" style="width:${Math.max(min, Math.min(100, pct))}%"></i></span>`;
const remainingBar = (used, remaining) => `<span class="ubar" aria-hidden="true"><i class="${level(used)}" style="width:${Math.min(100, remaining)}%"></i></span>`;

function usageWindowHTML(label, meter) {
  const used = meter?.usedPercent;
  const available = Number.isFinite(used);
  const remaining = available ? usageLeft(used) : null;
  const resets = Number.isFinite(Date.parse(meter?.resetsAt)) ? shortResetAt(meter.resetsAt) : meter?.detail;
  const winLowTag = /(?:^|\s)5\s*(?:시간|h\b|-hour\b)/i.test(String(label || '')) ? '5시간 부족'
    : /주간|weekly/i.test(String(label || '')) ? '주간 부족' : '부족';
  return `<div class="usage-window${limitLow(used)?' tight':''}">
    <div class="umt"><span>${esc(label)}</span>${available
      ? `<b class="up ${level(used)}">${remaining}% 남음${limitLow(used)?` · ${winLowTag}`:''}</b>`
      : `<span class="ums">${meter?'수치 미제공':'한도 정보 없음 · 응답에 항목 없음'}</span>`}</div>
    ${available ? remainingBar(used, remaining) : ''}
    ${resets ? `<div class="ums">${esc(resets)}</div>` : ''}
  </div>`;
}

function usageAccountPeriods(a, kind) {
  const meters = a.meters || [];
  const five = meters.find(m => usageMeterGroup(m) === '5시간');
  const weekly = meters.find(m => usageMeterGroup(m) === '주간');
  const fable = meters.find(m => /fable|페이블/i.test(m.name) && /주간|weekly/i.test(m.name));
  const windows = [['5시간', five], [kind === 'claude' ? '주간 (전체 모델)' : '주간', weekly]];
  if (kind === 'claude') windows.push(['주간 (Fable)', fable]);
  const max=meters.reduce((best,m)=>Number.isFinite(m.usedPercent) && m.usedPercent>(best?.usedPercent??-1)?m:best,null);
  if (max && !windows.some(([,m])=>m===max)) windows.push([max.name || '기타',max]);
  return windows;
}
function usageAccountWindows(a,kind) {
  return `<div class="usage-windows">${usageAccountPeriods(a,kind).map(([label, meter]) => usageWindowHTML(label, meter)).join('')}</div>`;
}
async function openAgyUsage(btn) {
  if (usageReadOnly()) return refreshUsage(false);
  const request=startAgyRequest();
  const prev = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = btn.classList.contains('qact') ? '…' : 'agy 조회 중…'; }
  state.agyRefreshing = true;
  if (state.sel.kind === 'usage') paintUsage();
  try {
    const r = await api('/api/agy/usage', { method: 'POST', body: {} });
    if (request!==agyRequest) return r;
    receiveAgyQuota(request, r);
    if (r.ok === false) {
      toast(`Antigravity 조회 실패: ${r.error || '오류'}`, 6000, 'danger');
      return r;
    }
    if (r.refreshing || r.swapRefreshing) return r;
    const sec = r.elapsedMs ? ` (${(r.elapsedMs / 1000).toFixed(1)}초)` : '';
    toast(`Antigravity 한도를 갱신했습니다${sec}`);
    return r;
  } catch (e) {
    if (request!==agyRequest) return { ok:false };
    receiveAgyQuota(request, null, e);
    toast(e.message || 'agy 실행 실패', 6000, 'danger');
    return { ok: false, error: state.agyError };
  } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = prev; }
  }
}
// ---------- reusable right-side Drawer (Astryx Drawer surface) ----------
function openDrawer({ title, bodyHTML = '', footerHTML = '', width = 460, focus = false, parent = document.body, beforeClose, onClose } = {}) {
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const d = document.createElement('div');
  d.className = 'drw-backdrop';
  d.innerHTML = `<div class="drw-panel" style="--drw-w:${width}px" role="dialog" aria-modal="true" aria-label="${esc(title || '')}">
    <div class="drw-head"><h2>${esc(title || '')}</h2><button class="ghost icon-btn btn-sm" data-drw-close aria-label="닫기" aria-keyshortcuts="Escape">${ICO.close}</button></div>
    <div class="drw-body">${bodyHTML}</div>
    ${footerHTML ? `<div class="drw-foot">${footerHTML}</div>` : ''}
  </div>`;
  const close = (approved=false) => {
    if (!d.isConnected) return false;
    if (approved !== true && beforeClose) {
      const answer=beforeClose();
      if (answer?.then) return answer.then(ok=>ok!==false && close(true));
      if (answer===false) return false;
    }
    document.removeEventListener('keydown', onKey);
    d.remove();
    d.dispatchEvent(new Event('close'));
    onClose?.();
    if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
    return true;
  };
  const onKey = (e) => {
    if (e.defaultPrevented || (e.key !== 'Escape' && e.key !== 'Tab')) return;
    if (Array.from(document.querySelectorAll('.drw-backdrop, dialog[open], .cmdk-backdrop, .modal-bg, .more-menu, .srv-pop, .art-ctx-menu')).at(-1) !== d) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const controls = [...d.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]')]
      .filter(el => (el.tabIndex >= 0 || (el.isContentEditable && !el.parentElement.isContentEditable && !el.hasAttribute('tabindex')))
        && !el.closest('[inert]') && !el.matches(':disabled') && el.getClientRects().length
        && getComputedStyle(el).visibility === 'visible');
    const active = document.activeElement;
    const edge = e.shiftKey ? controls.at(-1) : controls[0];
    // A programmatically focused heading can be between two normal tab stops.
    const direction = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    if (edge && (!d.contains(active) || !controls.some(el => active.compareDocumentPosition(el) & direction))) {
      e.preventDefault();
      edge.focus();
    }
  };
  document.addEventListener('keydown', onKey);
  let downOnBackdrop = false;
  d.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === d; });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-drw-close]') || (e.target === d && downOnBackdrop)) close();
    downOnBackdrop = false;
  });
  parent.appendChild(d);
  // A centered dialog must not recenter each time a field expands.
  requestAnimationFrame(() => {
    if (!d.isConnected || !d.matches('.drw-compact') || !matchMedia('(min-width:1041px)').matches) return;
    const panel = $('.drw-panel',d);
    panel.style.setProperty('--opened-height', panel.offsetHeight + 'px');
  });
  if (focus) $('[data-drw-close]', d).focus();
  d.close = close;
  return d;
}
window.openDrawer = openDrawer;

const isResetTodayIso = (iso) => {
  if (!iso) return false;
  const d = new Date(iso), now = new Date();
  return d > now && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};
const isResetTodayText = (txt) => {
  const m = /(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i.exec(String(txt || ''));
  if (!m || (!m[1] && !m[2])) return false;
  const ms = ((Number(m[1]) || 0) * 60 + (Number(m[2]) || 0)) * 60 * 1000;
  if (ms <= 0) return false;
  const d = new Date(Date.now() + ms), now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

const shortResetAt = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${untilText(iso)} (${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')})`;
};
const cleanNote = (n) => String(n || '').replace(/(\d+)\.\d{4,}/g, (_, intPart) => Number(intPart).toLocaleString('en-US'));

function agyResetDetail(iso, fallbackText) {
  if (iso) {
    const s = (new Date(iso) - Date.now()) / 1000;
    if (s <= 0) return '사용 가능';
    return shortResetAt(iso);
  }
  if (!fallbackText || /^quota available$/i.test(fallbackText)) return '사용 가능';
  return fallbackText;
}
async function switchAgyAccount(email, btn = null) {
  if (usageReadOnly() || !email) return false;
  const openAgy = (state.terms || []).filter((t) => t.exited === null && t.agy && t.account?.email?.toLowerCase() !== email.toLowerCase());
  let restartOpen = false;
  if (openAgy.length) {
    const promptMsg = isEnUI()
      ? `Also restart ${openAgy.length} open Antigravity terminal(s) with ${email}? (Conversations will resume cleanly; Cancel keeps existing terminals on their current session.)`
      : `열려 있는 Antigravity 터미널 ${openAgy.length}개도 ${email} 계정으로 대화를 이어서 전환할까요?\n(확인: 대화 유지한 채 새 계정으로 재개 · 취소: 이후 새 터미널부터 적용)`;
    restartOpen = await confirmHubMessage(promptMsg);
  }
  const prev = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = '전환 중…'; }
  try {
    const r = await api('/api/agy/swap', { method: 'POST', body: { account: email, restartOpen } });
    if (r.error) throw new Error(r.error);
    if (Array.isArray(r.accounts)) state.agySwapAccounts = r.accounts;
    const replaced = (r.restartedTerms || []).find((x) => state.sel.kind === 'term' && String(state.sel.id) === String(x.oldId));
    const swCount = r.restartedTerms?.length || 0;
    const doneMsg = isEnUI()
      ? (swCount ? `Switched to ${email} and resumed ${swCount} terminal(s).` : `Switched active Antigravity account to ${email} — new terminals will use it.`)
      : (swCount ? `${email} 계정으로 전환하고 기존 터미널 ${swCount}개를 이어서 재시작했습니다.` : `Antigravity 활성 계정을 ${email}로 전환했습니다. 새 터미널부터 적용됩니다.`);
    const skipped = r.skippedTerms?.length || 0;
    const restored = r.skippedTerms?.find(x => x.restoredId && state.sel.kind === 'term' && String(state.sel.id) === String(x.oldId));
    toast(doneMsg + (skipped ? (isEnUI() ? ` Skipped ${skipped} terminals.` : ` 작업 중이거나 전환이 불가능한 ${skipped}개는 제외했습니다.`) : ''));
    paintBrandStatus();
    await Promise.all([refreshOverview(), refreshUsage(true)]);
    if (restored) select({kind:'term',id:restored.restoredId});
    else if (replaced) select({ kind: 'term', id: replaced.newId });
    return true;
  } catch (err) {
    toast(err.message, 6000, 'danger');
    if (btn && btn.isConnected) { btn.disabled = false; if (prev != null) btn.innerHTML = prev; }
    return false;
  }
}
function agyBenefitOf(email) {
  const k = String(email || '').trim().toLowerCase();
  return k && state.agyBenefits ? (state.agyBenefits[k] || null) : null;
}
function agyBenefitsStripHTML(email) {
  const b = agyBenefitOf(email);
  if (!b) return '';
  const cli = state.agyBenefitsCli || {};
  const cfg = b.config || {};
  const fmtUsd = (n) => `$${Number(n || 0).toFixed(2).replace(/\.00$/, '')}`;
  const items = [];
  if (b.colab?.ok || cli.colab || cfg.adcConfigured) {
    items.push({ label: 'Colab', val: b.colab?.ok ? `${b.colab.balance} CCU` : cfg.colabConnected ? '인증 저장됨 · 잔액 미수신' : '연결 확인 필요', ok: !!b.colab?.ok });
  }
  if (b.flow?.ok || cli.gflow) {
    items.push({ label: 'Flow', val: b.flow?.ok ? `${Number(b.flow.balance).toLocaleString(uiLocale())}점` : '잔액 미수신', ok: !!b.flow?.ok });
  }
  const dev = b.devCredits || {};
  if (dev.ok || dev.monthlyUsd > 0 || dev.bqConfigured) {
    const devVal = dev.ok
      ? (dev.remainingUsd != null ? `${fmtUsd(dev.remainingUsd)} / ${fmtUsd(dev.monthlyUsd)}` : `${fmtUsd(dev.usedUsd)} 사용`)
      : `${fmtUsd(dev.monthlyUsd)}/월`;
    items.push({ label: 'Cloud 크레딧', val: devVal, ok: !!dev.ok });
  }
  if (!items.length) return '';
  return `<div class="agy-ben-strip" style="grid-template-columns:repeat(${items.length},minmax(0,1fr))" aria-label="Google 구독 혜택 사용량">
    ${items.map((it) => `<div class="agy-ben-item"><span>${esc(it.label)}</span><b class="${it.ok ? 'ok' : 'muted'}">${esc(it.val)}</b></div>`).join('')}
  </div>`;
}
function agyBenefitsDrawerHTML(email) {
  if (!email) return '';
  const b = agyBenefitOf(email) || {};
  const cfg = b.config || {};
  const cli = state.agyBenefitsCli || {};
  const fmtUsd = (n) => `$${Number(n || 0).toFixed(2).replace(/\.00$/, '')}`;
  const colab = b.colab || {};
  const flow = b.flow || {};
  const dev = b.devCredits || {};
  const colabTxt = colab.ok
    ? `${colab.balance} CCU${colab.burnRate != null ? ` (${colab.burnRate}/h)` : ''}`
    : (cfg.colabConnected ? '인증 저장됨 · 잔액 미수신' : colab.error || (cli.colab ? '연결 확인 필요' : '미설치 (아래에서 추가 설치)'));
  const flowTxt = flow.ok
    ? `${Number(flow.balance).toLocaleString(uiLocale())}점`
    : (cli.gflow ? '설치됨 · 잔액 미수신' : '미설치 (아래에서 추가 설치)');
  const devTxt = dev.ok
    ? (dev.remainingUsd != null ? `${fmtUsd(dev.remainingUsd)} 남음 / ${fmtUsd(dev.monthlyUsd)} (사용 ${fmtUsd(dev.usedUsd)})` : `이번 달 ${fmtUsd(dev.usedUsd)} 사용`)
    : (dev.error || (dev.monthlyUsd > 0 ? `월 ${fmtUsd(dev.monthlyUsd)} · BigQuery Export 미연결` : '미설정'));
  const colabAct = !cli.colab
    ? `<button type="button" class="btn-sm" data-ben-install="colab">추가 설치</button>`
    : (!colab.ok ? `<button type="button" class="btn-sm primary" data-ben-connect="colab" data-ben-email="${esc(email)}">Colab 로그인</button>` : '');
  const flowAct = !cli.gflow
    ? `<button type="button" class="btn-sm" data-ben-install="gflow">추가 설치</button>`
    : (!flow.ok ? `<button type="button" class="btn-sm primary" data-ben-connect="gflow" data-ben-email="${esc(email)}">Flow 로그인</button>` : '');
  const toolRow = (tool, label, installed, connected) => `<div class="row" style="justify-content:space-between;align-items:center;gap:8px">
    <span>${esc(label)}</span>
    <div class="row" style="gap:6px;align-items:center">
      ${installed ? '<span class="badge ok">설치됨</span>' : `<button type="button" class="btn-sm" data-ben-install="${tool}">추가 설치</button>`}
      ${installed ? `<button type="button" class="btn-sm${connected ? ' ghost' : ' primary'}" data-ben-connect="${tool}" data-ben-email="${esc(email)}">${connected ? '재로그인' : '브라우저 로그인'}</button>` : ''}
    </div>
  </div>`;
  return `<div class="ugrp agy-ben-box">
    <div class="ugrp-title">Google 구독 혜택 잔량</div>
    <div class="drw-kv"><span>Colab CCU</span><span class="row" style="gap:6px;align-items:center"><b>${esc(colabTxt)}</b>${colabAct}</span></div>
    <div class="drw-kv"><span>Flow 크레딧</span><span class="row" style="gap:6px;align-items:center"><b>${esc(flowTxt)}</b>${flowAct}</span></div>
    <div class="drw-kv"><span>Cloud 크레딧</span><b>${esc(devTxt)}</b></div>
    <details class="agy-ben-cfg">
      <summary>추가 설치 및 수치 연동 설정</summary>
      <div class="agy-ben-form" data-ben-form="${esc(email)}">
        <div class="card" style="padding:8px 10px;display:flex;flex-direction:column;gap:6px">
          <div class="ums" style="margin:0">설치 후 브라우저 로그인을 누르면 이 계정으로 바로 연결됩니다.</div>
          ${toolRow('colab', 'Google Colab CLI (CCU)', !!cli.colab, !!colab.ok)}
          ${toolRow('gflow', 'gflow-cli (Flow 크레딧)', !!cli.gflow, !!flow.ok)}
        </div>
        <label>구독 플랜 (월 Cloud 크레딧)
          <select data-ben-in="tier">
            <option value=""${!cfg.tier ? ' selected' : ''}>${esc(dev.autoDetected && dev.planLabel ? `자동 감지 (${dev.planLabel} · ${fmtUsd(dev.monthlyUsd)}/월)` : '자동 감지')}</option>
            <option value="pro"${cfg.tier === 'pro' ? ' selected' : ''}>Google AI Pro ($10/월)</option>
            <option value="ultra5"${cfg.tier === 'ultra5' ? ' selected' : ''}>Google AI Ultra 5x ($40/월)</option>
            <option value="ultra20"${cfg.tier === 'ultra20' ? ' selected' : ''}>Google AI Ultra 20x ($100/월)</option>
          </select>
        </label>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <a class="ghost btn-sm" href="https://aistudio.google.com/" target="_blank" rel="noopener">AI Studio 크레딧 ↗</a>
          <a class="ghost btn-sm" href="https://console.cloud.google.com/billing" target="_blank" rel="noopener">Cloud Billing Export ↗</a>
          <label class="ghost btn-sm" style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;margin:0">
            <span>${cfg.adcConfigured ? 'ADC 파일 교체' : 'ADC JSON 등록'}</span>
            <input type="file" accept=".json,application/json" data-ben-adc="${esc(email)}" hidden>
          </label>
        </div>
        <label>BigQuery 프로젝트 ID (Cloud 크레딧 집계)
          <input type="text" data-ben-in="bqProject" value="${esc(cfg.bqProject || '')}" placeholder="my-gcp-project">
        </label>
        <label>BigQuery Billing Export 테이블
          <input type="text" data-ben-in="bqTable" value="${esc(cfg.bqTable || '')}" placeholder="my-gcp-project.billing.gcp_billing_export_v1_...">
        </label>
        <label>gflow 프로필 이름 (비워두면 이메일 사용)
          <input type="text" data-ben-in="gflowProfile" value="${esc(cfg.gflowProfile || '')}" placeholder="${esc(email)}">
        </label>
        <div class="ums">ADC 상태: ${cfg.adcConfigured ? '연결됨' : '미등록'} · Colab 토큰: ${cfg.colabConnected ? '연결됨' : '미등록'}</div>
        <button type="button" class="primary btn-sm" data-ben-save="${esc(email)}">설정 저장 및 조회</button>
      </div>
    </details>
  </div>`;
}
const AGY_USAGE_LABEL = 'Antigravity · Gemini';
function agyUsageIcon() {
  // The shared icon's tooltip names the CLI login, which may be a different Google account.
  return agentIcon('agy').replace(/ title="[^"]*"/, ` title="${AGY_USAGE_LABEL}"`);
}
function agyReport(account) {
  const quota = state.agyQuota;
  if (!account) return state.agySwapAvailable ? null : quota;
  const email = usageEmail(account).toLowerCase();
  if (!account.active || !email || email !== String(quota?.account || '').trim().toLowerCase() ||
      (account.groups?.length || 0) >= (quota?.groups?.length || 0)) return account;
  return { ...account, groups: quota.groups, fetchedAt: quota.fetchedAt };
}
function agyAccountName(a) {
  if (a?.remote && typeof accountDisplayLabel === 'function')
    return accountDisplayLabel({...a,label:a.name || a.label,plan:''},'agy',state.agySwapAccounts?.indexOf(a));
  return a?.name || (a?.email || a?.account)?.split('@')[0] || 'Antigravity';
}
function agyCardHTML(swapAcc) {
  if (!swapAcc && state.agySwapAvailable) return `<div class="ums" role="status">${esc(state.agySwapRefreshing ? '조회 중…' : state.agySwapError || '조건에 맞는 계정이 없습니다')}</div>`;
  const q = agyReport(swapAcc);
  const titleTxt = agyAccountName(q);
  const cardKey = swapAcc ? swapAcc.id : 'agy';
  const activeCls = swapAcc ? (swapAcc.active ? ' agy-active' : ' agy-standby') : '';
  const readOnly = usageReadOnly();
  const switchBtn = !readOnly && swapAcc?.email && !swapAcc.active
    ? `<button type="button" class="btn-sm" data-agy-swap="${esc(swapAcc.email)}" title="이 Antigravity 계정으로 전환">${ICO.swap} 전환</button>`
    : '';
  const activeBadge = swapAcc
    ? (swapAcc.active ? '<span class="badge ok">● 현재 사용 중</span>' : '<span class="badge">대기 계정</span>')
    : '';
  const refreshing = state.agyRefreshing || (swapAcc && state.agySwapRefreshing);
  const issue = swapAcc ? swapAcc.error || state.agySwapError : state.agyError;
  const query = readOnly ? '' : `<button class="btn-sm" type="button" data-agy-limit="${esc(cardKey)}" ${refreshing?'disabled':''}>${refreshing?'조회 중…':issue?'다시 확인':'한도 조회'}</button>`;
  const identity = `data-usage-provider="agy" data-usage-card="${esc(cardKey)}" title="${esc(readOnly?'':swapAcc?.email || '')}"`;
  const name = `<button type="button" class="usage-open" data-usage-open="${esc(cardKey)}">${esc(titleTxt)}</button>`;
  const heading = `<div class="uh">${agyUsageIcon()}${AGY_USAGE_LABEL} ${planBadge(usagePlan(q || {}))}</div>`;
  if (!q?.groups?.length) {
    const hint = refreshing ? '조회 중…' : (issue ? '조회 실패' : '아직 조회 안 함');
    return `<div class="ucard click${activeCls}" ${identity}>
      ${heading}<div class="uh">${name}${activeBadge}${switchBtn}</div>
      ${issue && !refreshing? `<span class="ums">${esc(issue)}</span>`:''}
      <div class="ucard-foot"><span role="status">${esc(hint)}</span>${query}</div>
    </div>`;
  }
  const soon = q.groups.some((g) => isResetTodayIso(g.weeklyResetAt) || isResetTodayText(g.weeklyReset));
  const lowInfo = agyLowInfo(q.groups);
  return `<div class="ucard click${activeCls}${soon ? ' reset-soon' : ''}" ${identity}>
    ${heading}<div class="uh">${name}${activeBadge}${lowInfo ? `<span class="badge lim">${esc(lowInfo.label)}</span>` : ''}${switchBtn}${soon ? `<span class="badge soon">${ICO.clock} 금일 리셋</span>` : ''}</div>
    <div class="usage-windows">${q.groups.map(g => `<div class="ugrp"><div class="ugrp-title">${esc(g.name)}</div>
      ${usageWindowHTML('5시간', { usedPercent: g.fiveH, resetsAt: g.fiveHResetAt, detail: g.fiveHReset })}
      ${usageWindowHTML('주간', { usedPercent: g.weekly, resetsAt: g.weeklyResetAt, detail: g.weeklyReset })}
    </div>`).join('')}</div>
    ${readOnly ? '' : agyBenefitsStripHTML(swapAcc?.email || q?.account)}
    ${issue ? `<div class="err">${esc(issue)}</div>`:''}
    <div class="ucard-foot"><span>${issue?'이전 값 · ':''}${esc(usageStamp(q.fetchedAt))}</span>${query}</div>
  </div>`;
}
function agyDrawerBodyHTML(q, swapAcc) {
  const src = swapAcc ? agyReport(swapAcc) : !state.agySwapAvailable && q;
  const issue = swapAcc ? swapAcc.error || state.agySwapError : state.agyError;
  const readOnly = usageReadOnly();
  const accLine = readOnly ? agyAccountName(src) : swapAcc ? (swapAcc.name ? `${swapAcc.name} <${swapAcc.email}>` : swapAcc.email) : src?.account;
  const heading = `
    ${accLine ? `<div class="drw-kv"><span>계정</span><b>${esc(accLine)}</b></div>` : ''}
    ${swapAcc ? `<div class="drw-kv"><span>상태</span><b>${esc([usagePlan(swapAcc), swapAcc.active ? '현재 활성 계정' : '대기 계정'].filter(Boolean).join(' · '))}</b></div>` : ''}`;
  if (!src?.groups?.length) {
    const hint = readOnly ? '한도 정보 없음' : '아직 조회된 한도 정보가 없습니다. 아래 “지금 조회”를 눌러 확인하세요.';
    return heading + `<div class="empty">${state.agyRefreshing || state.agySwapRefreshing ? 'Antigravity 한도를 조회하는 중입니다…' : esc(issue || hint)}</div>`;
  }
  return `${heading}${issue ? `<div class="err">${esc(issue)}</div>` : ''}
    ${src.groups.map((g) => `<div class="ugrp"><div class="ugrp-title">${esc(g.name)}</div>
      ${g.models ? `<div class="ums" style="margin-top:-2px">${esc(g.models)}</div>` : ''}
      ${g.fiveH != null ? `<div class="um"><div class="umt"><span>5시간 한도</span><span class="up ${level(g.fiveH)}"><b>${usageLeft(g.fiveH)}% 남음</b> <span style="font-weight:400;color:var(--muted)">(${pctTxt(g.fiveH)}% 사용)</span></span></div>
        ${remainingBar(g.fiveH, usageLeft(g.fiveH))}<div class="ums">${esc(agyResetDetail(g.fiveHResetAt, g.fiveHReset))}</div></div>` : ''}
      ${g.weekly != null ? `<div class="um"><div class="umt"><span>주간 한도</span><span class="up ${level(g.weekly)}"><b>${usageLeft(g.weekly)}% 남음</b> <span style="font-weight:400;color:var(--muted)">(${pctTxt(g.weekly)}% 사용)</span></span></div>
        ${remainingBar(g.weekly, usageLeft(g.weekly))}<div class="ums">${esc(agyResetDetail(g.weeklyResetAt, g.weeklyReset))}</div></div>` : ''}</div>`).join('')}
    ${readOnly ? '' : agyBenefitsDrawerHTML(swapAcc?.email || src?.account)}
    ${src.fetchedAt ? `<div class="ums">마지막 조회: ${esc(new Date(src.fetchedAt).toLocaleTimeString(uiLocale()))} (${esc(ago(Date.parse(src.fetchedAt)))})</div>` : ''}`;
}
function openAgyDetailDrawer(cardId = 'agy') {
  const findSwap = () => (cardId && cardId !== 'agy' ? (state.agySwapAccounts || []).find((a) => a.id === cardId) : null);
  let swapAcc = findSwap();
  if (cardId === 'agy' ? state.agySwapAvailable : !swapAcc) return;
  const readOnly = usageReadOnly();
  const benefitEmail = () => readOnly ? '' : cardId === 'agy' ? agyReport()?.account : findSwap()?.email;
  const canSwap = () => swapAcc && !swapAcc.active;
  const buildFooter = () => '<button data-drw-close>닫기</button>' + (readOnly ? '' :
    `${canSwap() ? `<button id="drwAgySwap">${ICO.swap} 이 계정으로 전환</button>` : ''}<button class="primary" id="drwAgyRef">${ICO.refresh} 지금 조회</button>`);
  const d = openDrawer({
    title: AGY_USAGE_LABEL,
    bodyHTML: agyDrawerBodyHTML(state.agyQuota, swapAcc),
    footerHTML: buildFooter(),
    width: 460,
  });
  let checking=false;
  const refreshBenefits=async (email,force=true)=>{
    if(!email || checking || !d.isConnected)return;
    checking=true;
    try {
      const b=await api('/api/agy/benefits?email='+encodeURIComponent(email)+(force?'&force=1':''),{requireOk:true});
      const key=email.toLowerCase();
      if(!b.accounts?.[key])return;
      state.agyBenefits={...state.agyBenefits,[key]:b.accounts[key]};
      state.agyBenefitsCli=b.cli;
      const body=$('.drw-body',d);
      if(d.isConnected && body && !body.querySelector('input:focus,[data-colab-code-box]'))
        body.innerHTML=agyDrawerBodyHTML(state.agyQuota,findSwap());
      if(state.sel.kind==='usage')paintUsage();
      return b.accounts[key];
    } catch { return null; }
    finally { checking=false; }
  };
  const bindActions = () => {
    if (readOnly) return;
    const refBtn = $('#drwAgyRef', d);
    const swapBtn = $('#drwAgySwap', d);
    const runRefresh = async () => {
      await Promise.all([
        openAgyUsage(refBtn),
        refreshBenefits(benefitEmail()),
      ]);
      swapAcc = findSwap();
      const bodyEl = $('.drw-body', d);
      if (bodyEl && d.isConnected) bodyEl.innerHTML = agyDrawerBodyHTML(state.agyQuota, swapAcc);
    };
    const bodyEl = $('.drw-body', d);
    if (bodyEl && !bodyEl._benBound) {
      bodyEl._benBound = true;
      bodyEl.addEventListener('change', async (ev) => {
        const adcIn = ev.target.closest('[data-ben-adc]');
        if (!adcIn || !adcIn.files?.[0]) return;
        const email = adcIn.dataset.benAdc;
        try {
          const content = await adcIn.files[0].text();
          const r = await api('/api/agy/benefits/adc', { method: 'POST', requireOk: true, body: { email, content } });
          if (!state.agyBenefits) state.agyBenefits = {};
          if (r.benefit) state.agyBenefits[email.toLowerCase()] = r.benefit;
          toast('ADC 자격증명을 등록했습니다.');
          bodyEl.innerHTML = agyDrawerBodyHTML(state.agyQuota, findSwap());
          bodyEl.querySelector('.agy-ben-cfg')?.setAttribute('open', '');
          if (state.sel.kind === 'usage') paintUsage();
        } catch (err) {
          toast(err.message, 5000, 'danger');
        }
      });
      bodyEl.addEventListener('click', async (ev) => {
        const connBtn = ev.target.closest('[data-ben-connect]');
        if (connBtn) {
          const target = connBtn.dataset.benConnect;
          const email = connBtn.dataset.benEmail;
          const prevTxt = connBtn.textContent;
          // Open tab synchronously inside user gesture so browser popup blockers never block Google OAuth.
          const popup = target === 'colab' ? window.open('about:blank', '_blank') : null;
          connBtn.disabled = true;
          connBtn.textContent = '준비 중…';
          try {
            const r = await api('/api/agy/benefits/connect', { method: 'POST', requireOk: true, body: { email, target } });
            if (r.mode === 'oauth-code' && r.authUrl) {
              if (popup && !popup.closed) popup.location.href = r.authUrl;
              else window.open(r.authUrl, '_blank', 'noopener');
              let box = bodyEl.querySelector('[data-colab-code-box]');
              if (!box) {
                box = document.createElement('div');
                box.className = 'card';
                box.dataset.colabCodeBox = r.flowId;
                box.style.cssText = 'padding:10px;display:flex;flex-direction:column;gap:8px;margin-top:8px';
                bodyEl.querySelector('.agy-ben-box')?.appendChild(box);
              } else {
                box.dataset.colabCodeBox = r.flowId;
              }
              box.innerHTML = `<div class="ums" style="margin:0">새 탭에서 Google 로그인 후 표시되는 인증 코드를 아래에 붙여넣으세요.</div>
                <div class="row" style="gap:6px;flex-wrap:wrap">
                  <a class="ghost btn-sm" href="${esc(r.authUrl)}" target="_blank" rel="noopener">Google 로그인 페이지 다시 열기 ↗</a>
                </div>
                <div class="row" style="gap:6px">
                  <input type="text" data-colab-code-in placeholder="인증 코드 붙여넣기" style="flex:1;min-width:0">
                  <button type="button" class="primary btn-sm" data-colab-code-submit="${esc(r.flowId)}">코드 제출</button>
                </div>`;
              box.querySelector('[data-colab-code-in]')?.focus();
              connBtn.disabled = false;
              connBtn.textContent = prevTxt;
              return;
            }
            toast('로그인 후 사용량을 자동으로 확인합니다.', 5000);
            let tries=0;
            const poll=async()=>{
              if(!d.isConnected)return;
              const result=await refreshBenefits(email);
              if(result?.flow?.ok)return toast('Flow 사용량을 확인했습니다.');
              if(++tries<6)setTimeout(poll,8000);
              else toast('Flow 잔액을 받지 못했습니다. 지금 조회로 다시 확인하세요.');
            };
            setTimeout(poll,5000);
            connBtn.disabled = false;
            connBtn.textContent = prevTxt;
          } catch (err) {
            if (popup && !popup.closed) try { popup.close(); } catch {}
            connBtn.disabled = false;
            connBtn.textContent = prevTxt;
            toast(err.message, 6000, 'danger');
          }
          return;
        }
        const codeBtn = ev.target.closest('[data-colab-code-submit]');
        if (codeBtn) {
          const flowId = codeBtn.dataset.colabCodeSubmit;
          const codeIn = bodyEl.querySelector('[data-colab-code-in]');
          const code = codeIn?.value?.trim() || '';
          if (!code) return toast('인증 코드를 먼저 입력해 주세요.');
          codeBtn.disabled = true;
          codeBtn.textContent = '확인 중…';
          try {
            const r = await api('/api/agy/benefits/colab-code', { method: 'POST', requireOk: true, body: { flowId, code } });
            if (!state.agyBenefits) state.agyBenefits = {};
            if (r.benefit) state.agyBenefits[r.email.toLowerCase()] = r.benefit;
            if (r.cli) state.agyBenefitsCli = r.cli;
            codeBtn.closest('[data-colab-code-box]')?.remove();
            await refreshBenefits(r.email,false);
            toast('Colab 인증을 저장했습니다.');
            bodyEl.innerHTML = agyDrawerBodyHTML(state.agyQuota, findSwap());
            if (state.sel.kind === 'usage') paintUsage();
          } catch (err) {
            codeBtn.disabled = false;
            codeBtn.textContent = '코드 제출';
            toast(err.message, 6000, 'danger');
          }
          return;
        }
        const instBtn = ev.target.closest('[data-ben-install]');
        if (instBtn) {
          const tool = instBtn.dataset.benInstall;
          instBtn.disabled = true;
          instBtn.textContent = '설치 중…';
          try {
            const r = await api('/api/agy/benefits/install', { method: 'POST', requireOk: true, body: { tool } });
            if (r.accounts) state.agyBenefits = r.accounts;
            if (r.cli) state.agyBenefitsCli = r.cli;
            toast('추가 설치가 완료되었습니다.');
            bodyEl.innerHTML = agyDrawerBodyHTML(state.agyQuota, findSwap());
            bodyEl.querySelector('.agy-ben-cfg')?.setAttribute('open', '');
            if (state.sel.kind === 'usage') paintUsage();
          } catch (err) {
            instBtn.disabled = false;
            instBtn.textContent = '추가 설치';
            toast(err.message, 5500, 'danger');
          }
          return;
        }
        const saveBtn = ev.target.closest('[data-ben-save]');
        if (!saveBtn) return;
        const email = saveBtn.dataset.benSave;
        const form = bodyEl.querySelector(`[data-ben-form="${CSS.escape(email)}"]`);
        if (!form) return;
        saveBtn.disabled = true;
        const payload = { email };
        form.querySelectorAll('[data-ben-in]').forEach((el) => { payload[el.dataset.benIn] = el.value; });
        try {
          const r = await api('/api/agy/benefits/config', { method: 'POST', requireOk: true, body: payload });
          if (!state.agyBenefits) state.agyBenefits = {};
          if (r.benefit) state.agyBenefits[email.toLowerCase()] = r.benefit;
          if (r.cli) state.agyBenefitsCli = r.cli;
          toast('Google 혜택 연동 설정을 저장했습니다.');
          bodyEl.innerHTML = agyDrawerBodyHTML(state.agyQuota, findSwap());
          if (state.sel.kind === 'usage') paintUsage();
        } catch (err) {
          saveBtn.disabled = false;
          toast(err.message, 4500, 'danger');
        }
      });
    }
    if (refBtn) refBtn.onclick = runRefresh;
    if (swapBtn) {
      swapBtn.onclick = async () => {
        if (!swapAcc) return;
        const ok = await switchAgyAccount(swapAcc.email, swapBtn);
        if (!ok) return;
        swapAcc = findSwap();
        const bodyEl = $('.drw-body', d);
        const footEl = $('.drw-foot', d);
        if (bodyEl && d.isConnected) bodyEl.innerHTML = agyDrawerBodyHTML(state.agyQuota, swapAcc);
        if (footEl && d.isConnected) { footEl.innerHTML = buildFooter(); bindActions(); }
      };
    }
  };
  const update = () => {
    const wasStandby = canSwap();
    swapAcc = findSwap();
    if (cardId === 'agy' ? state.agySwapAvailable : !swapAcc) return d.close();
    const body = $('.drw-body', d);
    if (!body.querySelector('input:focus,[data-colab-code-box],.agy-ben-cfg[open]'))
      body.innerHTML = agyDrawerBodyHTML(state.agyQuota, swapAcc);
    if (wasStandby !== canSwap()) {
      $('.drw-foot', d).innerHTML = buildFooter();
      bindActions();
    }
  };
  document.addEventListener('agy-quota', update);
  d.addEventListener('close', () => document.removeEventListener('agy-quota', update));
  bindActions();
  void refreshBenefits(benefitEmail());

}
const codexCount = value => Number(value || 0).toLocaleString(uiLocale());
const codexShortCount = value => Number(value || 0).toLocaleString(uiLocale(), {
  notation: 'compact', maximumFractionDigits: 1,
});
const codexAccountKey = a => String(a.email || a.id || '').toLowerCase();
const isCodexTokenAccount = a => a.type === 'codex' || a.provider === 'ChatGPT' ||
  a.meters?.some(m => /^Codex /i.test(m.name));
const codexSum = (groups, key) => groups.reduce((sum, row) => sum + (row[key] || 0), 0);
const codexModelEffort = row => [row.model, row.effort].filter(Boolean).join(' · ') || '모델 정보 없음';
const codexIoSummary = groups => `비캐시 입력 ${codexShortCount(codexSum(groups, 'uncached_input_tokens'))} · 출력 ${codexShortCount(codexSum(groups, 'output_tokens'))}`;

function codexAnswerTokensHTML(groups, turn, open) {
  const heading = codexModelEffort(groups[0]) + (groups.length > 1 ? ` +${groups.length - 1}` : '');
  return `<details class="msg-token-usage" data-token-turn="${esc(turn)}"${open ? ' open' : ''}><summary aria-label="이번 답변의 Codex CLI 토큰">
    <span class="msg-token-mobile">토큰 사용량</span><span class="msg-token-summary"><span>${esc(heading)}</span> <b>${esc(codexIoSummary(groups))}</b></span></summary>
    <p class="msg-token-mobile">${esc(heading)} · ${esc(codexIoSummary(groups))}</p>
    ${groups.map(row => `<div>
      <span>${esc(row.account || '계정 미확인')}${groups.length > 1 ? ` · ${esc(codexModelEffort(row))}` : ''}</span>
      <span>비캐시 ${codexCount(row.uncached_input_tokens)} · 캐시 ${codexCount(row.cached_input_tokens)}</span>
      <span>출력 ${codexCount(row.output_tokens)} (추론 ${codexCount(row.reasoning_output_tokens)})</span>
    </div>`).join('')}</details>`;
}

async function refreshCodexTokenCards() {
  if (usageReadOnly()) return;
  try { state.codexTokenGroups = (await api('/api/codex/tokens?week', { requireOk: true })).groups || []; }
  catch { state.codexTokenGroups = []; }
  // Only legacy cards render this response. Keep pending clicks on the ring view intact.
  if (state.sel.kind === 'usage' && state.usageLegacyGrid) paintUsage();
}

function codexTokenCardHTML(account) {
  const groups = (state.codexTokenGroups || []).filter(row => row.account === codexAccountKey(account));
  return groups.length ? `<div class="ums">이 PC CLI · ${esc(codexIoSummary(groups))}</div>` : '';
}

async function loadCodexTokenDetail(host, account) {
  try {
    const query = new URLSearchParams({ account: codexAccountKey(account), week: '' });
    const { groups = [], observations = [], estimates = [], periods = [] } =
      await api(`/api/codex/tokens?${query}`, { requireOk: true });
    if (!host.isConnected) return;
    const obs = observations.sort((a, b) => b.toAt - a.toAt)[0];
    const point = value => Number(value).toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
    const estimate = estimates.find(row => row.account === codexAccountKey(account));
    const period = periods.find(p => p.account === codexAccountKey(account));
    const observed = Number.isFinite(estimate?.accountUsed)
      ? `<div class="drw-kv"><span>계정 주간 사용률 (최근 관측)</span><b>${point(estimate.accountUsed)}%</b></div>` : '';
    const priced = estimate?.costSource !== 'unavailable' && Number.isFinite(estimate?.costUsd) && estimate.costUsd >= 0;
    const cost = priced ? '$' + estimate.costUsd.toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : '비용 미확인';
    const observedHub = Number.isFinite(estimate?.observedLocalPercent);
    const hubPercent = estimate?.scope === 'hub-collected-cli'
      ? (observedHub ? estimate.observedLocalPercent : estimate.percent) : null;
    const hubCapped = observedHub ? estimate.observedCappedByAccount : estimate?.cappedByAccount;
    const quotaHTML = priced && hubPercent != null
      ? `<div class="drw-kv"><span>Hub 수집분 사용률 추정</span><b>${hubCapped ? '≤' : ''}${point(hubPercent)}%${hubCapped ? ' · 추정 상한' : ''}</b></div>${observedHub && estimate.anchorAt ? `<div class="ums">계정 관측 시점 기준 · ${esc(new Date(estimate.anchorAt).toLocaleString(uiLocale()))}</div>` : ''}`
      : priced ? '<div class="drw-kv"><span>Hub 수집분 사용률 추정</span><b>주간 기준액 미설정</b></div>' : '';
    const bounds = period ? `<div class="ums">${new Date(period.startAt).toLocaleString(uiLocale())} → ${new Date(period.resetAt).toLocaleString(uiLocale())}</div>` : '';
    host.innerHTML = bounds + observed + quotaHTML + (groups.length ? `
      <div class="drw-kv"><span>API 환산 비용 추정</span><b>${esc(cost)}</b></div>
      <div class="ums">이 PC의 CLI 토큰 기록 기준${estimate?.costSource === 'default-rate' ? ' · 기본 단가 포함' : ''} · 실제 청구액과 다를 수 있습니다.</div>
      <div class="drw-kv"><span>비캐시 입력</span><b>${codexCount(codexSum(groups, 'uncached_input_tokens'))}</b></div>
      <div class="drw-kv"><span>출력</span><b>${codexCount(codexSum(groups, 'output_tokens'))}</b></div>
      <details class="codex-token-detail"><summary>캐시·모델별 내역</summary>
        ${hubCapped ? '<div class="ums">환산 추정치가 계정 전체 사용률을 초과해 상한만 표시합니다. 다른 사용자 사용분은 분리 추정할 수 없습니다.</div>' : ''}
        ${estimate?.externalPercent != null ? `<div class="drw-kv"><span>계정 전체와 Hub 수집분 차이</span><b>${point(estimate.externalPercent)}%p</b></div>
          <div class="drw-kv"><span>전체 사용률 추정</span><b>${point(estimate.accountPercent)}%</b></div>
          <div class="drw-kv"><span>계정 남은 가용량 추정</span><b>${point(estimate.remainingPercent)}%</b></div>` : ''}
        ${estimate?.fallbackModels?.length ? `<div class="ums">기본 단가 적용 ${esc(estimate.fallbackModels.join(', '))}</div>` : ''}
        <div class="drw-kv"><span>캐시 읽기</span><b>${codexCount(codexSum(groups, 'cached_input_tokens'))}</b></div>
        <div class="drw-kv"><span>전체 처리 토큰 (캐시 포함)</span><b>${codexCount(codexSum(groups, 'total_tokens'))}</b></div>
        ${groups.map(row => `<div class="codex-token-detail">
        <b>${esc(codexModelEffort(row))}</b>
        <div class="ums">비캐시 입력 ${codexCount(row.uncached_input_tokens)} · 캐시 ${codexCount(row.cached_input_tokens)}</div>
        <div class="ums">출력 ${codexCount(row.output_tokens)} · 추론 ${codexCount(row.reasoning_output_tokens)}</div>
      </div>`).join('')}
        ${obs ? `<div class="ums" title="CLI 로그에 남은 첫·마지막 계정 사용률입니다. 같은 시간대의 다른 기기 사용도 포함합니다.">계정 사용률 관측 ${point(obs.from)}% → ${point(obs.to)}% (+${point(obs.changePoints)}%p)</div>` : ''}
      </details>` : '<div class="ums">이 PC에 저장된 CLI 기록이 없습니다.</div>');
  } catch {
    if (host.isConnected) host.textContent = '저장된 CLI 토큰을 불러올 수 없습니다.';
  }
}

async function loadCodexResetCredits(host, account) {
  const accountId = String(account.id || '');
  const storageKey = `codex-reset-pending:${accountId}`;
  let pendingKey = null;
  try { pendingKey = localStorage.getItem(storageKey); } catch {}
  const show = async () => {
    host.textContent = '초기화 티켓 조회 중…';
    try {
      const data = await api(`/api/codex/reset-credits?account=${encodeURIComponent(accountId)}`, { requireOk: true });
      if (!host.isConnected) return;
      const credits = data.rateLimitResetCredits;
      const count = credits?.availableCount;
      const label = data.account.email || data.account.label;
      host.innerHTML = `<strong>${esc(label)}</strong>
        <div class="ums">${count==null?'티켓 정보를 다시 조회하세요.':count>0?'한 번에 1장을 사용합니다.':'지금 사용할 수 있는 티켓이 없습니다.'}</div>
        <div class="drw-kv"><span>사용 가능한 티켓</span><b>${Number.isInteger(count) ? `${count}장` : '정보 없음'}</b></div>
        ${credits?.credits?.map(c => `<div class="ums">${esc(c.title || '한도 초기화 티켓')}${c.expiresAt ? ` · 만료 ${esc(new Date(c.expiresAt * 1000).toLocaleString(uiLocale()))}` : ''}</div>`).join('') || ''}
        ${pendingKey ? '<div class="ums">결과가 확인되지 않은 이전 요청이 있습니다. 재확인 시 같은 요청 번호를 사용합니다.</div>' : ''}
        <button class="btn-sm" data-reset-use ${count > 0 || pendingKey ? '' : 'disabled'}>${pendingKey ? '이전 사용 요청 재확인' : '초기화 티켓 1장 사용'}</button>
        <button class="ghost btn-sm" data-reset-refresh>티켓 다시 조회</button>
        <div data-reset-result role="status" aria-live="polite"></div>`;
      host.querySelector('[data-reset-refresh]').onclick = show;
      host.querySelector('[data-reset-use]').onclick = async () => {
        if (!pendingKey && !await confirmHubMessage(`${label} 계정의 초기화 티켓 1장을 사용하시겠습니까?\n이 계정의 적용 가능한 Codex 한도가 초기화됩니다.`)) return;
        const button = host.querySelector('[data-reset-use]');
        const refreshButton = host.querySelector('[data-reset-refresh]');
        const result = host.querySelector('[data-reset-result]');
        // Persist BEFORE sending: reloads and ambiguous network failures reuse the same key.
        try {
          pendingKey ||= globalThis.crypto?.randomUUID?.() || `hub-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          localStorage.setItem(storageKey, pendingKey);
        } catch { result.textContent = '요청 번호를 저장할 수 없습니다. 브라우저 저장소를 허용한 뒤 다시 시도하세요.'; return; }
        button.disabled = true; refreshButton.disabled = true;
        result.textContent = '티켓 사용 결과 확인 중…';
        try {
          const response = await api('/api/codex/reset-credits', { method: 'POST', body: { account: accountId, idempotencyKey: pendingKey, confirmed: true }, requireOk: true });
          const messages = { reset: '티켓 1장을 사용해 한도를 초기화했습니다.', alreadyRedeemed: '이 요청은 이미 처리됐습니다. 추가 티켓은 사용하지 않았습니다.', nothingToReset: '초기화할 수 있는 한도 구간이 없습니다.', noCredit: '사용 가능한 초기화 티켓이 없습니다.' };
          if (!messages[response.outcome]) throw new Error('사용 결과를 확인하지 못했습니다. 같은 요청으로 재시도하세요.');
          localStorage.removeItem(storageKey); pendingKey = null;
          await show();
          if (host.isConnected) {
            const output = host.querySelector('[data-reset-result]');
            if (output) output.textContent = messages[response.outcome] + (response.refreshError ? ' 한도 재조회가 필요합니다.' : '');
          }
          void refreshUsage(true);
        } catch (e) {
          if (result.isConnected) result.textContent = `${e.message} 같은 요청 번호로 재시도할 수 있습니다.`;
          if (button.isConnected) { button.disabled = false; button.textContent = '이전 사용 요청 재확인'; }
          if (refreshButton.isConnected) refreshButton.disabled = false;
        }
      };
    } catch (e) {
      if (!host.isConnected) return;
      host.innerHTML = `<div class="ums">${esc(e.message)}</div><button class="btn-sm" data-reset-retry>티켓 조회 재시도</button>`;
      host.querySelector('[data-reset-retry]').onclick = show;
    }
  };
  await show();
}

function openUsageDetailDrawer(a) {
  if (!a) return;
  window.HUB_OPS?.ackQuotaAlert?.(a);
  window.HUB_OPS?.syncInboxBadge?.();
  const codex = !usageReadOnly() && isCodexTokenAccount(a);
  const claude = !usageReadOnly() && usageKindOf(a) === 'claude';
  const meterRow = (m) => {
    const used = Number.isFinite(m.usedPercent) ? Math.round(m.usedPercent*10)/10 : null;
    const rem = used != null ? usageLeft(used) : null;
    return `<div class="um"><div class="umt"><span>${esc(m.name)}${codex && /주간|weekly/i.test(m.name) ? ' · 계정 전체' : ''}</span>${used != null ? `<span class="up ${level(used)}"><b>${rem}% 남음</b> <span style="font-weight:400;color:var(--muted)">(${used}% 사용)</span></span>` : ''}</div>
    ${used != null ? remainingBar(used, rem) : ''}<div class="ums">${[m.resetsAt ? shortResetAt(m.resetsAt) : '', m.detail ? esc(m.detail) : ''].filter(Boolean).join(' · ')}</div></div>`;
  };
  const footNotes = [
    a.billing?.at ? `${esc(a.billing.label)}: ${esc(new Date(a.billing.at).toLocaleDateString(uiLocale()))}` : '',
    ...(a.notes || []).map((n) => esc(cleanNote(n))),
  ].filter(Boolean);
  const body = `
    <div class="row" style="gap:8px;flex-wrap:wrap">${agentIcon(usageKindOf(a) === 'other' ? 'bot' : usageKindOf(a), a.live ? 'idle' : '')}<b style="overflow-wrap:anywhere">${esc(shortLabel(a))}</b>${usageKindOf(a)==='gemini' ? '<span class="badge">Gemini API</span>' : ''}${planBadge(usagePlan(a))}</div>
    ${!a.ok ? `<div class="err" style="padding:0">${esc(a.error || '조회 실패')}</div>` : ''}
    ${(a.meters || []).length ? `<div class="ugrp" data-usage-meters>${a.meters.map(meterRow).join('')}</div>` : '<div class="empty" style="padding:0">표시할 상세 미터가 없습니다.</div>'}
    ${codex ? '<section class="ugrp"><div class="ugrp-title">GPT / Codex 한도 초기화 티켓</div><div data-codex-reset-credits aria-live="polite">불러오는 중…</div></section><section class="ugrp"><div class="ugrp-title">최근 한도 초기화 이후 · 이 PC의 CLI 토큰</div><div data-codex-token-detail aria-live="polite">불러오는 중…</div></section>' : ''}
    ${claude ? `<section class="ugrp"><div class="ugrp-title">Claude 한도 초기화 티켓</div>
      <strong class="usage-target">${esc(a.email || a.label)}</strong>
      <ol class="usage-reset-steps">
        <li>Claude 웹에서 같은 계정으로 로그인했는지 확인하세요.</li>
        <li>Limit resets에서 Reset for free를 사용한 뒤 여기로 돌아와 한도를 다시 조회하세요.</li>
      </ol>
      <div class="row" style="gap:8px;margin-top:8px"><a class="btn-sm" href="https://claude.ai/settings/usage" target="_blank" rel="noopener noreferrer">Claude 티켓 사용 화면 열기</a>
      <button class="btn-sm" data-claude-reset-refresh>사용 후 한도 새로고침</button></div>
      <div data-claude-reset-status class="ums" role="status"></div></section>` : ''}
    ${footNotes.length ? `<div class="ugrp">${footNotes.map((t) => `<div class="ums">${t}</div>`).join('')}</div>` : ''}`;
  const drawer = openDrawer({ title: `${shortLabel(a)} · 상세`, bodyHTML: body, footerHTML: '<button data-drw-close>닫기</button>', width: 460 });
  if (codex) void loadCodexTokenDetail(drawer.querySelector('[data-codex-token-detail]'), a);
  if (codex) void loadCodexResetCredits(drawer.querySelector('[data-codex-reset-credits]'), a);
  if (claude) drawer.querySelector('[data-claude-reset-refresh]').onclick = async () => {
    const button = drawer.querySelector('[data-claude-reset-refresh]');
    const status = drawer.querySelector('[data-claude-reset-status]');
    button.disabled = true; status.textContent = '한도 조회 중…';
    try {
      await refreshUsage(true,true);
      const updated = !state.usage?.stale && state.usage?.accounts?.find(item => usageKindOf(item) === 'claude' && item.id === a.id && item.email===a.email);
      if (updated?.ok) {
        status.textContent = [usageStamp(state.usage.generatedAt),...(updated.meters||[]).filter(m=>Number.isFinite(m.usedPercent)).map(m=>`${m.name} ${usageLeft(m.usedPercent)}% 남음`)].join(' · ');
        const meters=drawer.querySelector('[data-usage-meters]');
        if (meters) meters.innerHTML=(updated.meters||[]).map(meterRow).join('');
      } else status.textContent = updated?.error || '한도를 확인하지 못했습니다. 잠시 후 다시 조회하세요.';
    } catch (e) { status.textContent = e.message; }
    finally { if (button.isConnected) button.disabled = false; }
  };
}
function usageEntryFilter(provider, from) {
  if (!provider && from.kind === 'term') provider = displayAgent(state.terms.find(t => String(t.id) === String(from.id)));
  if (!provider && ['recent','session','structured','console'].includes(from.kind))
    provider = from.sessionAgent || displayAgent(null, from.session || from.id);
  if (['codex','claude','agy','cursor','gemini'].includes(provider)) return provider;
  return from.kind === 'usage' ? state.usageFilter : 'all';
}
function usageKindOf(a) {
  const tag = `${a.type || ''} ${a.provider || ''}`;
  if (/cursor/i.test(tag)) return 'cursor';
  if (/claude/i.test(tag)) return 'claude';
  if (/codex|chatgpt|openai/i.test(tag)) return 'codex';
  if (/agy|antigravity/i.test(tag)) return 'agy';
  if (/gemini/i.test(tag)) return 'gemini';
  return 'other';
}
function usageWorstOf(a) {
  const pcts = (a.meters || []).map((m) => m.usedPercent).filter(Number.isFinite);
  return a.ok && pcts.length ? Math.max(...pcts) : null;
}
const usageLeft = value => Math.max(0, Math.min(100,(1000-Math.round(value*10))/10));
const limitLow = value => Number.isFinite(value) && usageLeft(value)<=10;
function usageMeterGroup(m) {
  const name = String(m?.name || '').trim();
  if (/(?:^|\s)(?:5|five)[\s-]*(?:시간|h\b|hours?\b)/i.test(name)) return '5시간';
  if (/^(?:Codex |Claude )?(?:주간(?: \(전체 모델\)| 한도)?|weekly(?: \(all models\)| limit)?)$/i.test(name)) return '주간';
  if (/월간|monthly/i.test(name)) return '월간';
  if (/모델|주간|weekly|model|gpt|claude|opus|sonnet|fable|gemini/i.test(name)) return '모델별';
  return '기타';
}
function lowWindowNames(meters) {
  const groups = new Set(meters.map(usageMeterGroup));
  return ['5시간', '주간', '모델별', '월간', '기타'].filter(name => groups.has(name)).join('·');
}
function usageLowInfo(a) {
  const meters = a?.ok ? (a.meters || []).filter(m => limitLow(m.usedPercent)) : [];
  if (!meters.length) return null;
  return { label:lowWindowNames(meters) + ' 부족', meters };
}
function agyLowInfo(groups) {
  const list = Array.isArray(groups) ? groups : [];
  const hasFive = list.some((g) => limitLow(g.fiveH));
  const hasWeekly = list.some((g) => limitLow(g.weekly));
  if (!hasFive && !hasWeekly) return null;
  const label = hasFive && hasWeekly ? '5시간·주간 부족' : hasFive ? '5시간 부족' : '주간 부족';
  return { hasFive, hasOther: hasWeekly, label };
}
function viewUsage() {
  setBar('');
  $('#view').onclick = async (e) => {
    const sysTab = e.target.closest('[data-systab]');
    if (sysTab) return activateSystemTab(sysTab);
    const connectBtn = e.target.closest('[data-usage-connect]');
    if (e.target.closest('#uAccounts') || connectBtn) return openAccounts(undefined, connectBtn?.dataset.usageConnect || '');
    if (e.target.closest('[data-usage-retry]')) return refreshUsage(true,true);
    if (e.target.closest('[data-agy-limit]')) return openAgyUsage(e.target.closest('[data-agy-limit]'));
    const more = e.target.closest('#uMore');
    if (more) {
      e.stopPropagation();
      return openMoreMenu(more, [
        { label:'사용량 대시보드만 새로고침',icon:ICO.refresh,onClick:()=>refreshUsage(true,true) },
        ...(usageReadOnly() ? [] : [{ label:'이 PC의 계정별 토큰 갱신',icon:ICO.chart,onClick:()=>refreshCodexTokenCards() }]),
        { label: state.usageLegacyGrid ? '원형 링 요약 보기로 전환' : '기존 카드 전체 보기', icon: ICO.list || ICO.chart, onClick: () => { state.usageLegacyGrid = !state.usageLegacyGrid; paintUsage(); } },
      ]);
    }
    const rb = e.target.closest('#uRefresh, #uRingRefresh');
    if (rb) {
      rb.disabled = true; rb.textContent = '조회 중…';
      await Promise.all([refreshUsage(true), refreshCodexTokenCards()]);
      return;
    }
    const group=e.target.closest('#usageAttention');
    if (group) {
      const list=$('#attentionAccounts');
      list.hidden=!list.hidden;
      group.setAttribute('aria-expanded',String(!list.hidden));
      return;
    }
    const f = e.target.closest('[data-ufilt]');
    if (f) { $('#usageAttention')?.setAttribute('aria-expanded','true'); state.usageFilter = f.dataset.ufilt; return paintUsage(); }
    const agySwapBtn = e.target.closest('[data-agy-swap]');
    if (agySwapBtn) {
      e.stopPropagation();
      return switchAgyAccount(agySwapBtn.dataset.agySwap, agySwapBtn);
    }
    const providerBox = e.target.closest('.uring-grp');
    if (providerBox && e.target.closest('summary')) return;
    const card = e.target.closest('[data-usage-card]') ||
      e.target.closest('.uring-subgrp')?.querySelector('[data-usage-card]');
    if (card) {
      const id = card.dataset.usageCard;
      const provider = card.dataset.usageProvider || providerBox?.dataset.provider;
      if (provider === 'agy') return openAgyDetailDrawer(id);
      const acc = dedupeUsageAccounts(state.usage?.accounts || []).find(a =>
        usageKindOf(a) === provider && String(a.id || a.label) === id);
      if (acc) openUsageDetailDrawer(acc);
    } else if (providerBox && !e.target.closest('button,a,input,select')) {
      const accounts = providerBox.querySelectorAll('[data-usage-card]');
      if (providerBox.open && accounts.length === 1) accounts[0].click();
      else providerBox.open = !providerBox.open;
    }
  };
  $('#view').onkeydown = (e) => {
    const ring = e.target.closest('.uring-item[data-usage-card]');
    if (!ring || e.target.closest('button')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      ring.click();
    }
  };
  paintUsage();
  if (!state.usage || !state.agyQuota) void refreshUsage();
  void refreshCodexTokenCards();
}
function shortMonthDay(iso) {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

// The underlying stroke retains the exact percentage, including fractional limits.
function ringDigits(r, count) {
  const x=[], y=[];
  for(let i=0;i<count;i++){
    const a=2*Math.PI*(i+.5)/count;
    x.push((50+r*Math.sin(a)).toFixed(1));
    y.push((50-r*Math.cos(a)+2.6).toFixed(1));
  }
  const digits='0181080100'.repeat(Math.ceil(count/10)).slice(0,count);
  return `<text class="ax-dial" transform="rotate(90 50 50)" text-anchor="middle" x="${x.join(' ')}" y="${y.join(' ')}">${digits}</text>`;
}
const usageDigits = {43:ringDigits(43,44),33:ringDigits(33,34)};

function ringArc(r, pct, cls) {
  const c = +(2 * Math.PI * r).toFixed(2);
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = +(c * (1 - clamped / 100)).toFixed(2);
  return `<circle class="uring-track" cx="50" cy="50" r="${r}" />
    <circle class="uring-fill ${cls}" cx="50" cy="50" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${offset}" />${usageDigits[r] || ''}`;
}

function dedupeUsageAccounts(accounts) {
  const groups = new Map();
  for (const a of accounts || []) {
    const email = usageEmail(a).toLowerCase();
    const provider = String(a.provider || a.type || '').trim().toLowerCase().replace(/^codex$/, 'chatgpt');
    const key = email && provider ? provider+':'+email : a;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  const score = a => (a.ok ? 16 : a.previous ? 8 : 0) + (a.meters?.length ? 4 : 0)
    + (usagePlan(a) ? 2 : 0) + Number(!String(a.id || '').startsWith('auto-'));
  const organization = a => {
    const value = a.organization || a.org;
    return String(a.organizationId || a.orgId || value?.id || value?.uuid || value?.name || value || '').trim();
  };
  const planKey = a => usagePlan(a).toLowerCase().replace(/^(?:oauth (?:token|토큰)|unknown|n\/a|-)$/, '');
  return [...groups.values()].flatMap(rows => {
    if (rows.length === 1) return rows;
    // Keep distinct subscriptions. An unlabelled failure can't replace a successful reading.
    const plans = new Set(rows.map(planKey).filter(Boolean));
    const orgs = new Set(rows.map(organization).filter(Boolean));
    const byPlan = new Map();
    for (const a of rows) {
      const key = JSON.stringify([plans.size > 1 && planKey(a), orgs.size > 1 && organization(a)]);
      if (!byPlan.has(key)) byPlan.set(key, []);
      byPlan.get(key).push(a);
    }
    return [...byPlan.values()].map(list=>{
      list.sort((a,b)=>score(b)-score(a) || (Date.parse(b.fetchedAt)||0)-(Date.parse(a.fetchedAt)||0));
      const best = list[0], alias = list.map(usageAlias).find(Boolean);
      return {...best, label:alias || best.label, live:list.some(a=>a.live),
        plan:usagePlan(list.find(a=>a.ok && planKey(a)) || best) || list.map(usagePlan).find(Boolean)};
    });
  });
}

function usageRingGaugeHTML({ title, plan, cardId, outerUsed, innerUsed, outerReset, outerLabel = '주간', innerReset, extraLabel, tone, statusText, connectLabel, selected }) {
  const outerRem = Number.isFinite(outerUsed) ? usageLeft(outerUsed) : null;
  const innerRem = Number.isFinite(innerUsed) ? usageLeft(innerUsed) : null;
  const hasInner = innerRem != null;
  const mainRem = outerRem ?? innerRem;
  const low = limitLow(outerRem != null ? outerUsed : innerUsed);
  const ringTone = used => limitLow(used) ? 'bad' : used >= 75 ? 'warn' : (tone === 'gemini' ? 'ok' : tone || 'ok');
  const mainLabel = outerRem == null ? '5시간 남음' : hasInner ? outerLabel + ' 남음' : '남음';
  const outerLine = statusText || (outerRem != null
    ? `${tone === 'cursor' ? '잔여' : outerLabel} ${outerRem}%${outerRem === 0 ? ' · 소진' : limitLow(outerUsed) ? ' · 부족' : ''}${outerReset ? ` · ${outerReset}` : ''}`
    : hasInner ? '주간 정보 없음' : '한도 수치 없음');
  const innerLine = hasInner && (outerRem != null || limitLow(innerUsed))
    ? `5시간 ${innerRem}%${innerRem === 0 ? ' · 소진' : limitLow(innerUsed) ? ' · 부족' : ''}${innerReset ? ` · ${innerReset}` : ''}`
    : (extraLabel || '');
  const action = cardId == null ? '' : `data-usage-card="${esc(cardId)}" role="button" tabindex="0" aria-pressed="${!!selected}" title="${esc(title)} 상세 보기"`;
  return `<div class="uring-item${low ? ' tight' : ''}${selected ? ' selected' : ''}" ${action}>
    <span class="uring-title"><span>${esc(title)}</span>${planBadge(plan)}</span>
    <span class="uring-svg-wrap"${mainRem == null ? ' data-unavailable' : ''}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        ${mainRem != null ? ringArc(43, mainRem, ringTone(outerRem != null ? outerUsed : innerUsed)) : '<circle class="uring-track" cx="50" cy="50" r="43" />'}
        ${hasInner && outerRem != null ? ringArc(33, innerRem, `${ringTone(innerUsed)} inner`) : ''}
      </svg>
      <span class="uring-center">
        <strong class="${low ? 'bad' : ''}">${mainRem != null ? `${mainRem}%` : '—'}</strong>
        <small>${mainRem != null ? esc(mainLabel) : (statusText === '미연결' ? '로그인' : '상태')}</small>
      </span>
    </span>
    <span class="uring-sub" title="${esc(outerLine)}">${esc(outerLine)}</span>
    ${innerLine ? `<span class="uring-sub uring-sub2${limitLow(innerUsed) ? ' bad' : ''}" title="${esc(innerLine)}">${esc(innerLine)}</span>` : ''}
    ${connectLabel ? `<button type="button" class="btn-sm uring-connect" data-usage-connect="${esc(tone)}">${esc(connectLabel)}</button>` : ''}
  </div>`;
}

function usageAccountRingItem(a) {
  const meters = a.meters || [];
  const five = meters.find(m => usageMeterGroup(m) === '5시간');
  const weekly = meters.find(m => usageMeterGroup(m) === '주간') || meters.find(m => m !== five && Number.isFinite(m.usedPercent));
  const extra = meters.find(m => m !== five && m !== weekly && Number.isFinite(m.usedPercent));
  const kind = usageKindOf(a);
  const tone = kind === 'other' ? 'ok' : kind;
  const cardId = String(a.id || a.label);
  const hasNumbers = Number.isFinite(weekly?.usedPercent) || Number.isFinite(five?.usedPercent);
  return usageRingGaugeHTML({
    title: shortLabel(a), plan: usagePlan(a),
    cardId,
    outerUsed: weekly?.usedPercent,
    innerUsed: five?.usedPercent,
    outerReset: shortMonthDay(weekly?.resetsAt),
    outerLabel: weekly ? usageMeterGroup(weekly) : '주간',
    innerReset: five?.resetsAt ? shortResetAt(five.resetsAt) : '',
    extraLabel: !five && extra ? `${extra.name?.replace(/주간|weekly/gi, '').trim() || '추가'} ${usageLeft(extra.usedPercent)}%` : '',
    tone,
    statusText: a.previous ? '이전 값 · '+usageStamp(a.lastSuccess) : !a.ok ? '미연결' : (!hasNumbers ? '인증 유효' : ''),
    connectLabel: !a.ok && !usageReadOnly() ? '연결하기' : '',
    selected: state.selectedUsageCard === cardId,
  });
}

function usageOverviewRingsHTML(allAccs, swapAccs, generatedAt, filter, showFallbackAgy) {
  const agySections = [];
  const readOnly = usageReadOnly();
  const missing = readOnly ? '한도 정보 없음' : '조회 필요';
  if (state.features?.agy !== false) {
    const agyList = swapAccs.length ? swapAccs : showFallbackAgy && state.agyQuota?.groups?.length
      ? [{ ...state.agyQuota, id: 'agy', active: true }] : [];
    for (const sa of agyList) {
      const cardId = sa.id || 'agy';
      const q = agyReport(sa);
      const accTitle = agyAccountName(sa);
      const loading = state.agySwapRefreshing || state.agyRefreshing;
      const issue = cardId === 'agy' ? state.agyError : sa.error || state.agySwapError;
      const badge = sa.active ? '<span class="badge ok">사용 중</span>' : '<span class="badge">대기 계정</span>';
      const change = !readOnly && !sa.active && sa.email ? `<button type="button" class="btn-sm" data-agy-swap="${esc(sa.email)}">전환</button>` : '';
      const query = readOnly ? '' : `<button type="button" class="ghost btn-sm" data-agy-limit="${esc(cardId)}" ${loading?'disabled':''}>${loading?'조회 중…':issue?'다시 확인':'조회'}</button>`;
      const rings = q?.groups?.length
        ? q.groups.map(g => usageRingGaugeHTML({
          title: g.name,
          outerUsed: g.weekly,
          innerUsed: g.fiveH,
          outerReset: shortMonthDay(g.weeklyResetAt),
          tone: 'agy',
          statusText: (g.weekly == null && g.fiveH == null) ? missing : '',
          selected: state.selectedUsageCard === cardId,
        })).join('')
        : usageRingGaugeHTML({
          title: 'Antigravity',
          tone: 'agy',
          statusText: loading ? '조회 중…' : issue ? '조회 실패' : missing,
          selected: state.selectedUsageCard === cardId,
        });
      agySections.push(`<div class="uring-subgrp">
        <div class="uring-subhd"><button type="button" class="ghost uring-account-open" data-usage-card="${esc(cardId)}" aria-label="${esc(accTitle)} 상세 보기">${esc(accTitle)}</button>
          ${planBadge(usagePlan(sa))}${badge}${change}${query}</div>
        ${issue && q?.groups?.length && !loading ? `<div class="err">${esc(issue)}</div>` : ''}
        <div class="uring-grid">${rings}</div>
      </div>`);
    }
  }

  const groups = [];
  const labels = {claude:'Claude',codex:'Codex (ChatGPT)',agy:AGY_USAGE_LABEL,gemini:'Gemini API',cursor:'Cursor',other:'기타 / API 키'};
  for (const [kind,label] of Object.entries(labels)) {
    const accounts = allAccs.filter(a => usageKindOf(a) === kind);
    const agy = kind === 'agy' && agySections.length > 0;
    const populated = agy || accounts.length > 0;
    if (!populated && (readOnly || (filter !== 'all' && filter !== kind) || kind === 'other' || kind === 'gemini' || (kind === 'agy' && state.features?.agy === false))) continue;
    const ready = agy || accounts.some(a => a.ok);
    const previous = $(`[data-ufilt="${filter}"][aria-pressed="true"]`) &&
      $(`.uring-grp[data-provider="${kind}"][data-ready="${ready}"]`);
    const open = previous ? previous.open : readOnly || ready || filter === kind;
    const content = agy ? `<div class="uring-agy-list">${agySections.join('')}</div>`
      : populated ? `<div class="uring-grid">${accounts.map(usageAccountRingItem).join('')}</div>`
      : kind === 'agy' ? agyCardHTML()
      : `<button type="button" class="btn-sm uring-connect" data-usage-connect="${kind}">${label} 연결하기</button>`;
    groups.push(`<details class="uring-grp" data-provider="${kind}" data-ready="${ready}" ${open?'open':''}>
      <summary class="uring-grp-hd">${kind==='agy'?agyUsageIcon():agentIcon(kind==='other'?'bot':kind)}<span>${label}</span>
        ${ready?'':'<small class="ums">미연결</small>'}${ICO.chevRight}</summary>
      ${content}</details>`);
  }

  if (!groups.length) return '';
  const stamp = generatedAt ? usageStamp(generatedAt) : '';
  return `<section class="uring-card" aria-label="AI 사용량 요약">
    <div class="uring-head">
      <div>
        <h2>AI 사용량 요약</h2>
        <p class="ums">${stamp ? `${esc(stamp)} 업데이트 · ` : ''}잔여량 · 계정 선택 시 상세 보기</p>
      </div>
      <button type="button" class="ghost icon-btn btn-sm" id="uRingRefresh" aria-label="사용량 새로고침" title="사용량 새로고침" ${state.usageLoading ? 'disabled' : ''}>${ICO.refresh}</button>
    </div>
    <div class="uring-stack">${groups.join('')}</div>
  </section>`;
}

function paintUsage() {
  const u = state.usage;
  const readOnly = usageReadOnly();
  const manage = readOnly ? '<span class="badge">읽기 전용</span>' : '<button type="button" class="btn-sm" id="uAddAccount" data-usage-connect="codex">계정 추가</button><button class="btn-sm" id="uAccounts">계정 관리</button>';
  const sysActs = `${manage}
    <button class="primary btn-sm" id="uRefresh" title="${readOnly?'사용량 새로고침':'사용량 대시보드와 Antigravity 한도, 이 PC의 토큰을 갱신합니다.'}" ${state.usageLoading?'disabled':''}>${ICO.refresh} ${state.usageLoading?'조회 중…':readOnly?'새로고침':'전체 조회'}</button>
    <button class="ghost icon-btn btn-sm" id="uMore" aria-label="AI 사용량 메뉴" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>`;
  const sysTop = systemTopHTML('usage', sysActs);
  if (!u) return replaceTabbedContent($('#view'), `<div class="sys-shell">${sysTop}<div class="sys-body"><div class="page-wrap"><div class="empty">불러오는 중…</div></div></div></div>`);
  if (!u.available) {
    const agy=state.features?.agy===false ? '' : `<div class="usage-page"><div class="ugrid">${state.agySwapAccounts?.length?state.agySwapAccounts.map(agyCardHTML).join(''):agyCardHTML()}</div></div>`;
    replaceTabbedContent($('#view'), `<div class="sys-shell">${sysTop}<div class="sys-body"><div class="page-wrap"><div class="h-empty-card" style="align-items:flex-start;text-align:left;gap:10px">
      <div class="row" style="gap:8px"><span class="dot busy"></span><b style="font-size:15px">사용량을 불러오지 못했습니다.</b></div>
      <div class="ums" style="margin:0">${esc(u.error || 'AI 사용량 대시보드에 연결할 수 없습니다.')}</div>
      <div class="row" style="gap:8px;margin-top:4px">
        ${!readOnly && !state.services?.usage?.ok && state.services?.usage?.hasLocalServer ? `<button class="primary" id="btnUsageStartNow">${ICO.play} 사용량 서버 지금 켜기</button>` : ''}
        <button id="btnUsageRetry" ${state.usageLoading?'disabled':''}>${ICO.refresh} 대시보드 다시 조회</button>
      </div>
    </div>${agy}</div></div></div>`);
    const sb = $('#btnUsageStartNow');
    if (sb) {
      sb.onclick = async () => {
        sb.disabled = true; sb.textContent = '서버 시작 중…';
        try {
          const r = await api('/api/services/usage/start', { method: 'POST', body: {} });
          if (!r.ok) throw new Error(r.error || '시작 실패');
          toast(r.alreadyRunning ? '사용량 서버가 이미 실행 중입니다.' : 'AI 사용량 서버(:4777)를 시작했습니다');
          await Promise.all([refreshOverview(), refreshUsage(true)]);
        } catch (er) {
          toast(er.message, 5000, 'danger');
          if (sb.isConnected) { sb.disabled = false; sb.innerHTML = `${ICO.play} 사용량 서버 지금 켜기`; }
        }
      };
    }
    const rb = $('#btnUsageRetry');
    if (rb) rb.onclick = () => refreshUsage(true,true);
    return;
  }

  const allAccs = dedupeUsageAccounts(u.accounts || []);
  const swapAccs = state.features?.agy===false ? [] : state.agySwapAccounts || [];
  const swapWorstOf = (sa) => {
    const pcts = (agyReport(sa)?.groups || []).flatMap((g) => [g.fiveH, g.weekly]).filter(Number.isFinite);
    return pcts.length ? Math.max(...pcts) : null;
  };
  const hasAgy = !!agyReport()?.groups?.length;
  const agyWorst = swapWorstOf();
  const agyCount = state.features?.agy===false ? 0 : swapAccs.length || Number(!state.agySwapAvailable && (hasAgy || (!readOnly && state.usageLegacyGrid)));

  const counts = { all: allAccs.length + agyCount, tight: 0, claude: 0, codex: 0, agy: agyCount, cursor: 0, other: 0 };
  const activeWindows = new Set();
  for (const a of allAccs) {
    const k = usageKindOf(a);
    counts[k] = (counts[k] || 0) + 1;
    const lowInfo = usageLowInfo(a);
    if (lowInfo) {
      counts.tight++;
      for (const meter of lowInfo.meters) activeWindows.add(usageMeterGroup(meter));
    }
  }
  const reports = swapAccs.length ? swapAccs.map(agyReport) : agyCount ? [agyReport()] : [];
  for (const report of reports) {
    const info = agyLowInfo(report?.groups);
    if (!info) continue;
    counts.tight++;
    if (info.hasFive) activeWindows.add('5시간');
    if (info.hasOther) activeWindows.add('주간');
  }
  const tightLabel = activeWindows.size === 1 ? [...activeWindows][0] + ' 부족' : '10% 이하 남음';

  const uf = counts[state.usageFilter] || ['claude','codex','cursor','agy'].includes(state.usageFilter) ? state.usageFilter : 'all';
  const us = state.usageSort || 'headroom-desc';
  const filtered = allAccs.filter((a) => {
    if (uf === 'all') return true;
    if (uf === 'tight') { const w = usageWorstOf(a); return limitLow(w); }
    return usageKindOf(a) === uf;
  });
  const shownSwapAgy = swapAccs.filter((sa) => uf === 'all' || uf === 'agy' || (uf === 'tight' && limitLow(swapWorstOf(sa))));
  const showFallbackAgy = agyCount>0 && !swapAccs.length && (uf === 'all' || uf === 'agy' || (uf === 'tight' && limitLow(agyWorst)));

  const seg = (val, label, cnt) => `<button data-ufilt="${val}" aria-pressed="${uf===val}" class="${uf === val ? 'on' : ''}">${label}${cnt ? ` <span class="seg-cnt">${cnt}</span>` : ''}</button>`;
  const controls = `<div class="row" style="justify-content:space-between;gap:10px">
    <select id="uFilter" aria-label="AI 사용량 필터"></select>
    <div class="seg" role="group" aria-label="AI 사용량 필터">
      ${seg('all', '전체', counts.all)}
      ${counts.tight ? seg('tight', tightLabel, counts.tight) : ''}
      ${counts.claude || uf === 'claude' ? seg('claude', 'Claude', counts.claude) : ''}
      ${counts.codex || uf === 'codex' ? seg('codex', 'Codex', counts.codex) : ''}
      ${counts.agy || uf === 'agy' ? seg('agy', AGY_USAGE_LABEL, counts.agy) : ''}
      ${counts.gemini ? seg('gemini', 'Gemini API', counts.gemini) : ''}
      ${!readOnly || counts.cursor || uf==='cursor' ? seg('cursor', 'Cursor', counts.cursor) : ''}
      ${counts.other ? seg('other', '기타', counts.other) : ''}
    </div>
    <select id="uSort" class="btn-sm" aria-label="정렬">
      <option value="headroom-desc" ${us === 'headroom-desc' ? 'selected' : ''}>최소 잔여량 높은순</option>
      <option value="headroom-asc" ${us === 'headroom-asc' ? 'selected' : ''}>최소 잔여량 낮은순</option>
      <option value="name" ${us === 'name' ? 'selected' : ''}>이름순</option>
    </select>
  </div>`;

  function compareUsage(a, b, worst, label) {
    if (us === 'name') return String(label(a)).localeCompare(String(label(b)), 'ko');
    const wa=worst(a), wb=worst(b);
    if (wa == null || wb == null) return Number(wa == null) - Number(wb == null);
    return us === 'headroom-asc' ? wb - wa : wa - wb;
  }
  if (!state.usageLegacyGrid) {
    filtered.sort((a,b)=>compareUsage(a,b,usageWorstOf,shortLabel));
    const agyName = a => a.name || a.email || 'Antigravity';
    shownSwapAgy.sort((a,b)=>compareUsage(a,b,swapWorstOf,agyName));
  }
  const cards = !state.usageLegacyGrid ? [] : filtered.map((a) => {
    const worst = usageWorstOf(a);
    const rem = worst != null ? usageLeft(worst) : null;
    const soon = a.ok && (a.meters || []).some((m) => /주간|weekly/i.test(m.name || '') && (isResetTodayIso(m.resetsAt) || isResetTodayText(m.detail)));
    const kind = usageKindOf(a) === 'other' ? 'bot' : usageKindOf(a);
    const showWindows = kind === 'claude' || kind === 'codex';
    const tightMeter = (a.meters || []).slice().sort((x, y) => (y.usedPercent ?? -1) - (x.usedPercent ?? -1))[0];
    const resetHint = !a.ok
      ? (a.error || '조회 실패')
      : showWindows ? '상세 보기'
      : tightMeter?.resetsAt
        ? `${tightMeter.name} · ${untilText(tightMeter.resetsAt)}`
        : tightMeter?.detail || a.plan || '상세 보기';
    const lowInfo = usageLowInfo(a);
    return { attention: !a.ok || limitLow(worst), worst, label: shortLabel(a), html: `<div class="ucard click${soon ? ' reset-soon' : ''}" data-usage-provider="${usageKindOf(a)}" data-usage-card="${esc(a.id || a.label)}">
      <div class="uh">${agentIcon(kind, a.live ? 'idle' : '')}<button type="button" class="usage-open" data-usage-open="${esc(a.id||a.label)}" title="${esc(shortLabel(a))}">${esc(shortLabel(a))}</button>${kind==='gemini' ? '<span class="badge">Gemini API</span>' : ''}${planBadge(usagePlan(a))}${!a.ok ? '<span class="badge lim">조회 실패</span>' : ''}${lowInfo ? `<span class="badge lim">${esc(lowInfo.label)}</span>` : ''}${soon ? `<span class="badge soon">${ICO.clock} 금일 리셋</span>` : ''}</div>
      ${!a.ok ? `<button class="ghost btn-sm" data-usage-retry="${esc(a.id)}" ${state.usageLoading?'disabled':''}>대시보드 다시 조회</button>`:''}
      ${showWindows ? usageAccountWindows(a, kind) : `<div>
        <div class="ucard-hero"><span class="ucard-big ${worst != null ? level(worst) : ''}"${rem == null ? ' style="font-size:18px;font-weight:650;color:var(--muted)"' : ''}>${rem != null ? `${rem}%` : a.ok ? '유효' : '—'}</span><span class="ums" style="margin:0">${rem != null ? '남음' : a.ok ? '인증 상태' : '조회 실패'}</span></div>
        <div style="margin-top:8px">${worst != null ? remainingBar(worst, rem) : ''}</div>
      </div>`}
      ${!readOnly && isCodexTokenAccount(a) ? codexTokenCardHTML(a) : ''}
      <div class="ums">${u.stale || a.previous ? '이전 값 · ' : ''}${a.ok || a.previous ? esc(usageStamp(a.previous?a.lastSuccess:a.fetchedAt||u.generatedAt)) : ''}</div>
      <div class="ucard-foot"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(resetHint)}</span><span class="ico">${ICO.chevRight}</span></div>
    </div>` };
  });
  for (const sa of state.usageLegacyGrid ? shownSwapAgy : []) {
    const sw = swapWorstOf(sa);
    cards.push({ attention: !!sa.error || limitLow(sw), worst: sw, label: String(sa.name || sa.email || 'Antigravity'), html: agyCardHTML(sa) });
  }
  if (state.usageLegacyGrid && showFallbackAgy) {
    cards.push({ attention: !!state.agyError || limitLow(agyWorst), worst: agyWorst, label: 'Antigravity', html: agyCardHTML() });
  }
  cards.sort((a, b) => {
    if (a.attention!==b.attention) return a.attention ? -1 : 1;
    return compareUsage(a,b,card=>card.worst,card=>card.label);
  });
  const delayed = readOnly && !swapAccs.length && (state.agySwapRefreshing ? '조회 중…' : state.agySwapError);
  const notice = u.stale ? `<p role="status" class="usage-stale">대시보드 조회 실패 · 마지막 성공 ${esc(usageStamp(u.generatedAt))}
    <button class="btn-sm" data-usage-retry ${state.usageLoading?'disabled':''}>다시 확인</button></p>`
    : delayed ? `<p role="status" class="usage-stale">${AGY_USAGE_LABEL} · ${esc(delayed)}</p>` : '';
  const count=cards.filter(x=>x.attention).length;
  const grouped=count>1 && count<cards.length;
  const folded=$('#usageAttention')?.getAttribute('aria-expanded')==='false';
  const priority=grouped ? `<button type="button" class="ghost btn-sm" id="usageAttention" aria-expanded="${!folded}" aria-controls="attentionAccounts">
    ${folded ? ICO.chevRight : ICO.chevDown} 확인할 계정 ${count}개</button>` : count ? `확인할 계정 ${count}개 우선 · ` : '';
  const html=cards.map(x=>x.html);
  const grid=grouped ? `<div id="attentionAccounts" ${folded?'hidden':''}>${html.slice(0,count).join('')}</div>${html.slice(count).join('')}` : html.join('');
  const ringsHTML = state.usageLegacyGrid ? '' : usageOverviewRingsHTML(filtered, shownSwapAgy, u.generatedAt || state.agyQuota?.fetchedAt, uf, showFallbackAgy);
  const bodyBlock = state.usageLegacyGrid
    ? `${cards.length ? `<p class="ums">${priority}가장 적게 남은 주기를 기준으로 비교합니다.</p>` : ''}<div class="ugrid">${grid}</div>`
    : '';
  replaceTabbedContent($('#view'), `<div class="sys-shell">${sysTop}<div class="sys-body"><div class="page-wrap usage-page">${notice}${controls}${ringsHTML}
    ${cards.length || ringsHTML ? bodyBlock : '<div class="h-empty-card"><b>조건에 맞는 계정이 없습니다</b></div>'}</div></div></div>`);
  window.HUB_UX?.rollUsageNumbers?.($('#view'));
  const filter = $('#uFilter');
  if (filter) {
    const buttons = [...filter.nextElementSibling.querySelectorAll('[data-ufilt]')];
    for (const button of buttons) {
      let label = button.dataset.ufilt === 'tight' ? `10% 이하 ${counts.tight}` : button.textContent.trim();
      if (button.dataset.ufilt === 'all' && counts.gemini && counts.agy)
        label += ` · Gemini API ${counts.gemini}·AGY ${counts.agy}`;
      filter.add(new Option(label, button.dataset.ufilt, false, button.dataset.ufilt === uf));
    }
    filter.onchange = () => buttons[filter.selectedIndex]?.click();
  }
  const sortEl = $('#uSort');
  if (sortEl) sortEl.onchange = (e) => { state.usageSort = e.target.value; paintUsage(); };
}

// ---------- AI usage: add/remove accounts (stored by the usage dashboard on this PC) ----------
const ACCOUNT_TYPES = {
  'claude-token': { name: 'Claude 장기 토큰', fields: [['token', '토큰 (sk-ant-oat01-…)', 'password']], help: '터미널에서 <code>claude setup-token</code> → 브라우저 승인 후 출력되는 sk-ant-oat01-… 값' },
  claude: { name: 'Claude Code 로그인 (다른 폴더)', fields: [['credentialsPath', '.credentials.json 경로', 'text']], help: '<code>$env:CLAUDE_CONFIG_DIR="$HOME\\.claude-work"; claude</code> → /login 후 그 폴더의 .credentials.json' },
  cursor: { name: 'Cursor 세션', fields: [['sessionToken', 'WorkosCursorSessionToken 값', 'password']], help: 'cursor.com 로그인 → F12 → Application → Cookies → WorkosCursorSessionToken' },
  codex: { name: 'ChatGPT (Codex CLI)', fields: [['authPath', 'auth.json 경로', 'text']], help: '보통은 위의 <b>＋ Codex 계정 추가</b> 버튼을 쓰세요 (기기 코드 로그인, 자동 등록). 이미 로그인한 폴더가 있으면 그 auth.json 경로' },
  'openai-api': { name: 'OpenAI API 비용', fields: [['adminKey', 'Admin 키 (sk-admin-…)', 'password'], ['monthlyBudget', '월 예산 USD (선택)', 'number']], help: 'platform.openai.com → Admin keys' },
  meshy: { name: 'Meshy API 키', fields: [['apiKey', 'API 키 (msy_…)', 'password'], ['keyPath', '또는 키 파일 경로', 'text'], ['monthlyCredits', '월 제공 크레딧 (선택, 사용률 표시용)', 'number']], help: 'Meshy 3D 생성 API — 잔여 크레딧 표시 (meshy.ai → API 키)' },
  gemini: { name: 'Gemini API 키', fields: [['apiKey', 'API 키', 'password'], ['keyPath', '또는 키 파일 경로', 'text']], help: 'Google은 잔여량 조회를 지원하지 않아 키 유효 여부만 표시' },
};
// The launch endpoint can authorize only a confirmed, active Google login.
function bindGoogleLogins(drawer, select, localAgy, explain) {
  function sync() {
    if (!drawer.isConnected) return;
    const en = document.documentElement.lang==='en';
    const accounts = state.agySwapAccounts || [];
    const tile = drawer.querySelector('input[name=k][value=agy]:enabled')?.closest('.nt-tile');
    if (tile && Array.isArray(state.agySwapAccounts)) {
      tile.querySelector('.nt-tile-name').textContent = AGY_USAGE_LABEL;
      tile.querySelector('.nt-tile-sub').textContent = en ? `Google CLI · Accounts ${accounts.length}` : `Google CLI · 계정 ${accounts.length}`;
    }
    if (!localAgy()) return;
    select.querySelectorAll('[data-login-info]').forEach(row=>row.remove());
    const login = select.options[0];
    if (login) {
      login.dataset.defaultLabel ??= login.text;
      login.text = login.dataset.defaultLabel;
      login.hidden = false;
    }
    const group = document.createElement('optgroup');
    group.label = usageReadOnly() ? (en ? 'Standby' : '대기 계정') : en ? 'Switch in Accounts' : '계정 관리에서 전환';
    const linked = new Map([...select.options].filter(o=>o.value.startsWith('agyswap:') ||
      o.dataset.googleLogin || accounts.some(a=>a.id===o.value)).map(o=>[o.value,o]));
    if (Array.isArray(state.agySwapAccounts) && !state.agySwapRefreshing && !state.agySwapError) {
      for (const [id,option] of linked) {
        option.disabled = !accounts.some(a=>a.active && a.id===id);
        if (option.disabled && !option.selected) { option.remove(); linked.delete(id); }
      }
    }
    for (const [index,profile] of accounts.entries()) {
      const name = sessionAccountAlias(profile.name || profile.email || '');
      const label = typeof accountDisplayLabel === 'function'
        ? accountDisplayLabel({...profile,label:name},'agy',index)
        : [name,usagePlan(profile)].filter(Boolean).join(' · ');
      const existing = linked.get(profile.id);
      if (existing) existing.dataset.googleLogin='1';
      if (profile.active) {
        const current = en ? 'Current' : '사용 중';
        if (existing) existing.textContent = label+' · '+current;
        if (login && (!existing || login.selected)) {
          login.textContent = label+' · '+current;
          login.hidden = !!existing;
        }
      } else if (existing) {
        existing.disabled = true;
        existing.textContent = label+' · '+group.label;
      } else {
        const option = new Option(label,'');
        option.disabled = true;
        group.append(option);
      }
    }
    if (group.childElementCount) {
      group.dataset.loginInfo='';
      select.append(group);
    }
  }
  const update = () => { sync(); if (localAgy()) explain?.(); };
  document.addEventListener('agy-quota',update);
  select.addEventListener('change',sync);
  drawer.addEventListener('close',()=>document.removeEventListener('agy-quota',update),{once:true});
  sync();
  return sync;
}

async function openAccounts(onChange, defaultProvider = '') {
  if (usageReadOnly()) return;
  const d = openDrawer({
    title: 'AI 사용량 계정 관리', focus:true,
    bodyHTML: '<div id="acBody">불러오는 중…</div>',
    footerHTML: '<button data-drw-close>닫기</button>',
    width: 480,
  });
  const paintSwap = () => {
    const host = $('[data-ac-swap]', d);
    if (!host) return;
    const accounts = state.agySwapAccounts || [];
    const current = accounts.find(a=>a.active);
    $('.account-current strong', d).textContent = current
      ? `${AGY_USAGE_LABEL} · ${sessionAccountAlias(current.name || current.email)} · 현재 사용 중` : '이 PC의 계정';
    $('[data-ac-swap-count]', d).textContent = accounts.length ? ` · Antigravity ${accounts.length}개` : '';
    const empty = $('[data-ac-none]', d);
    if (empty) empty.hidden = !!accounts.length;
    const focused = host.querySelector(':focus')?.dataset.acAgyswap;
    host.hidden = !accounts.length;
    host.innerHTML = accounts.map((a) => `<div class="swrow" style="${a.active ? 'background:color-mix(in srgb, var(--ok) 7%, transparent);border-radius:6px;padding:6px 8px' : ''}">
      <span class="swl" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">${agyUsageIcon()}<span>${esc(sessionAccountAlias(a.name ? `${a.name} (${a.email})` : a.email))}</span>${planBadge(usagePlan(a))}${a.active ? '<span class="badge ok">● 현재 사용 중</span>' : '<span class="badge">대기 계정</span>'}</span>
      ${a.active ? '' : `<button type="button" class="btn-sm" data-ac-agyswap="${esc(a.email)}">${ICO.swap} 전환</button>`}
    </div>`).join('');
    for (const button of host.querySelectorAll('[data-ac-agyswap]')) {
      if (button.dataset.acAgyswap === focused) button.focus({preventScroll:true});
      button.onclick = async () => {
        if (await switchAgyAccount(button.dataset.acAgyswap, button)) {
          paintSwap();
          if (typeof onChange==='function') onChange('agy');
        }
      };
    }
  };
  document.addEventListener('agy-quota', paintSwap);
  d.addEventListener('close', () => document.removeEventListener('agy-quota', paintSwap));
  const paint = async () => {
    const r = await api('/api/usage/accounts').catch((e) => ({ error: e.message }));
    const body = $('#acBody', d);
    if (!d.isConnected) return;
    const source = state.usage?.registrations || state.usage?.accounts || [];
    const describe = a => {
      const info = source.find(x=>x.id===a.id && (x.type===a.type || usageKindOf(x)===a.type));
      return {id:a.id, type:a.type, label:a.label, ...(info || {})};
    };
    const manual = (r.accounts || []).map(describe);
    const detected = (r.detected || []).map(describe).filter(a=>!manual.some(m=>
      dedupeUsageAccounts([a,m]).length===1));
    const empty = !detected.length && !r.accounts?.length && !state.agySwapAccounts?.length;
    const providers = {codex: 'ChatGPT (Codex)', ...(state.agySwapAvailable ? {agy:AGY_USAGE_LABEL} : {}),
      claude:'Claude Code',cursor:'Cursor',gemini:'Gemini API','openai-api':'OpenAI API',meshy:'Meshy'};
    const opts = Object.entries(providers).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    body.innerHTML = `
      <div class="account-current">
        <strong></strong>
        <small>${esc(new Date().toLocaleTimeString())} 확인</small>
        ${detected.map(a=>`<span>${esc(ACCOUNT_TYPES[a.type]?.name || a.type)} · ${esc(shortLabel(a))} ${planBadge(usagePlan(a))}</span>`).join('')}
      </div>
      <div class="empty" style="padding:0">이 PC에서 자동 감지 ${r.detected?.length || 0}개 (Claude Code·Cursor·Codex 로그인) · 직접 추가 ${r.accounts?.length || 0}개<span data-ac-swap-count></span></div>
      <div class="swlist" data-ac-swap></div>
      <div class="swlist">${manual.map((a) => `<div class="swrow"><span class="swl">${esc(shortLabel(a))} ${planBadge(usagePlan(a))} <span class="badge">${esc(ACCOUNT_TYPES[a.type]?.name || a.type)}</span></span>
        <button class="danger ghost btn-sm" data-del="${esc(a.id)}">삭제</button></div>`).join('') || '<div class="empty" data-ac-none>직접 추가한 계정 없음</div>'}</div>
      <details class="ac-add"${empty || defaultProvider ? ' open' : ''}><summary>계정 추가</summary>
      <label>제공자<select id="acProvider">${opts}</select></label>
      <label>등록 방식<select id="acType"></select></label>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button id="acCodex" title="터미널이 열리고 코드가 나옵니다. 아무 브라우저(폰도 가능)에서 그 주소를 열어 코드를 넣고, 추가할 ChatGPT 계정으로 로그인하면 끝">＋ Codex 계정 추가 (ChatGPT 로그인)</button>
        ${state.agySwapAvailable ? '<button id="acAgy" title="agy-swap 로그인 터미널을 열어 새 Google Antigravity 계정을 추가합니다">＋ Antigravity 계정 추가 (Google 로그인)</button>' : ''}
      </div>
      <div data-ac-manual>
      <label>이름(라벨)<br><input id="acLabel" style="width:100%" placeholder="예: 연구실 계정"></label>
      <div id="acFields"></div>
      <div class="empty" id="acHelp" style="padding:0"></div>
      <div class="empty" style="padding:0">토큰·키는 이 PC의 AI 사용량 대시보드 설정 파일에만 저장되고, 화면에는 가려서 표시됩니다.</div>
      <button type="button" class="primary" id="acAdd">입력한 계정 추가</button></div></details>`;
    if (defaultProvider || empty) body.prepend($('.ac-add',body));
    if (r.error) body.insertAdjacentHTML('afterbegin', `<div class="err">${esc(r.error)}</div>`);
    const provider = $('#acProvider',d), method = $('#acType',d);
    if (defaultProvider && provider && [...provider.options].some(o => o.value === defaultProvider)) {
      provider.value = defaultProvider;
    }
    const fields = () => {
      const t = ACCOUNT_TYPES[method.value];
      $('#acCodex',d).hidden = method.value!=='codexLogin';
      const agy = $('#acAgy',d);
      if (agy) agy.hidden = method.value!=='agyLogin';
      $('[data-ac-manual]',d).hidden = !t;
      $('#acFields',d).replaceChildren();
      if (!t) return;
      $('#acFields',d).innerHTML = t.fields.map(([k,lab,typ])=>`<label>${esc(lab)}<input data-f="${k}" type="${typ}" autocomplete="off"></label>`).join('');
      $('#acHelp',d).innerHTML = t.help;
    };
    provider.onchange = () => {
      const methods = {codex:[['codexLogin','ChatGPT 로그인'],['codex','로그인 파일 경로']],
        agy:[['agyLogin','Google 로그인']],claude:[['claude','로그인 파일 경로'],['claude-token','장기 토큰']]};
      method.replaceChildren(...(methods[provider.value] || [[provider.value,ACCOUNT_TYPES[provider.value].name]]).map(([id,text])=>new Option(text,id)));
      method.onchange = fields;
      fields();
    };
    provider.onchange(); if (defaultProvider && d.contains(document.activeElement)) provider.focus();
    $('#acCodex', d).onclick = async () => {
      const t = await api('/api/codex/add', { method: 'POST', body: {} }).catch((e) => ({ error: e.message }));
      if (t.error) return toast(t.error, 6000, 'danger');
      d.close();
      await refreshOverview();
      select({ kind: 'term', id: t.id });
      toast('터미널에 나온 주소와 코드로 로그인하세요 — 끝나면 자동 등록됩니다', 8000);
    };
    const agyAddBtn = $('#acAgy', d);
    if (agyAddBtn) {
      agyAddBtn.onclick = async () => {
        const t = await api('/api/agy/add', { method: 'POST', body: {} }).catch((e) => ({ error: e.message }));
        if (t.error) return toast(t.error, 6000, 'danger');
        d.close();
        await refreshOverview();
        select({ kind: 'term', id: t.id });
        toast('터미널 안내에 따라 Google 계정을 로그인·추가하세요', 8000);
      };
    }
    paintSwap();
    body.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!await confirmHubMessage('이 계정을 목록에서 삭제할까요?')) return;
      const x = await api('/api/usage/accounts', { method: 'POST', body: { action: 'delete', id: b.dataset.del } });
      if (x.error) return toast(x.error, 6000, 'danger');
      paint(); refreshUsage();
    }));
    $('#acAdd', d).onclick = async () => {
      const account = { type: $('#acType', d).value, label: $('#acLabel', d).value.trim() };
      d.querySelectorAll('[data-f]').forEach((i) => { if (i.value.trim()) account[i.dataset.f] = i.type === 'number' ? Number(i.value) : i.value.trim(); });
      if (!account.label) return toast('이름을 입력하세요');
      const add = $('#acAdd',d); add.disabled = true;
      const x = await api('/api/usage/accounts', { method: 'POST', body: { account } }).catch(e=>({error:e.message})); add.disabled = false;
      if (x.error) return toast(x.error, 8000, 'danger');
      toast('추가됨 — 사용량을 조회합니다');
      paint(); await refreshUsage(true);
      if (typeof onChange==='function') onChange(account.type);
    };
  };
  paint();
}
