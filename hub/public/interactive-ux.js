// Context-aware interactive UX cues & micro-feedback (Items #1-#18)
'use strict';

async function openSessionWorkspaceTool(cwd, tool='backups') {
  const owner = state.sel?.kind==='term' ? state.terms.find(t=>String(t.id)===String(state.sel.id)) : null;
  let activeCwd=cwd, revision=0;
  if (owner && owner.exited===null && !owner.remoteRun) {
    try {
      const params=new URLSearchParams({term:owner.id,startedAt:owner.startedAt});
      const target=await api('/api/git/target?'+params,{requireOk:true});
      if (!target.cwd || !Number.isInteger(target.revision)) throw Error('작업 폴더를 확인할 수 없습니다.');
      activeCwd=target.cwd;
      revision=target.revision;
    } catch (err) { return toast(err.message); }
  }
  if (tool==='review') return openCrossReviewDrawer();
  const drawer=openDrawer({title:'작업 폴더 백업',width:680,focus:true,
    bodyHTML:'<div class="pg-wrap" data-session-backups></div>'});
  const host=drawer.querySelector('[data-session-backups]');
  let expectedRoot, reviewed={};
  const bodyBase=()=>({cwd:activeCwd, ...(owner ? {
    ownerTerm:String(owner.id),ownerStarted:owner.startedAt,targetRevision:revision,
    expectedRoot,...reviewed,sharedConfirmed:!!host.querySelector('[data-confirm-shared]')?.checked
  } : {})});
  async function render() {
    if (!host.isConnected) return;
    host.innerHTML='<div role="status">백업을 불러오는 중…</div>';
    const query=new URLSearchParams({cwd:activeCwd,view:'checkpoints'});
    if (owner) {
      query.set('ownerTerm',owner.id);
      query.set('ownerStarted',owner.startedAt);
      query.set('targetRevision',revision);
    }
    try {
      const r=await api('/api/git/review?'+query,{requireOk:true});
      if (!host.isConnected) return;
      if(r.nativeGit&&!r.backups) throw Error('실행 중인 작업 세션에서 백업을 여세요.');
      reviewed=r.nativeGit?{review:r.review,expectedHead:r.commits?.[0]?.hash,expectedBranch:r.branch}:{};
      expectedRoot=r.root;
      const checkpointDraft=(r.branch || '').slice(0,120);
      const recovery = '같은 폴더를 쓰는 모든 세션의 파일 변경이 포함됩니다. Git이 무시하는 새 파일은 제외됩니다.';
      const checkpoints = r.checkpoints || [];
      const checkpointsHtml = `<div class="pg-card">
        <div class="pg-top">
          <h3 tabindex="-1">저장된 백업 (${checkpoints.length}개)</h3>
          <div class="row" style="gap:6px;flex:1;justify-content:flex-end">
            <input type="text" class="btn-sm" data-gr-ckpt-label maxlength="120" aria-label="체크포인트 메모" value="${esc(checkpointDraft)}" placeholder="체크포인트 메모 (선택)">
            <button type="button" class="primary btn-sm" data-gr-save-ckpt>지금 저장</button>
          </div>
        </div>
        <div class="ums" style="margin:0"><code style="overflow-wrap:anywhere">${esc(r.root?.startsWith('hub-git/')?'세션 작업 폴더':r.root)}</code><br>${esc(recovery)} ${r.nativeGit?'인증 파일과 내부 작업 폴더는 백업에서 제외합니다. ':''}복원 전에 현재 상태를 자동 백업합니다.</div>
        <div class="pg-ckpt-list">
          ${checkpoints.length ? checkpoints.map((c) => `<div class="pg-ckpt-row">
            <div class="pg-ckpt-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${sourceBadge(c.source)}
                <strong class="pg-ckpt-lbl">${esc(c.label)}</strong>
              </div>
              <div class="ums">${esc(fmtCkTime(c.createdAt))} · ${esc(c.branch || 'HEAD')} · 변경 ${Number(c.dirtyCount || 0)}건${c.termId ? ` · t:${esc(c.termId)}` : ''}${c.sessionId && Number.isInteger(c.msgIndex) ? ` · 대화 #${c.msgIndex + 1}` : ''}</div>
            </div>
            <button type="button" class="btn-sm" data-gr-restore="${esc(c.id)}">복원…</button>
          </div>`).join('') : '<div class="ums">저장된 백업이 아직 없습니다. 채팅 전송 시 자동 생성되거나 위 버튼으로 직접 저장할 수 있습니다.</div>'}
        </div>
      </div>`;
      host.innerHTML=(owner && r.shared ? `<label class="row"><input type="checkbox" data-confirm-shared>다른 세션 ${Number(r.shared)}개와 공유하는 폴더입니다. 백업 및 복원 허용</label>` : '') + checkpointsHtml;
      host.onclick=async e=>{
        const btn=e.target.closest('button');
        if (!btn || btn.disabled) return;
        if (owner && r.shared && !bodyBase().sharedConfirmed) return toast('공유 폴더를 먼저 확인하세요.');
        if (btn.hasAttribute('data-gr-restore')) {
          const ckpt=checkpoints.find(c=>c.id===btn.dataset.grRestore);
          if (ckpt) openSplitRestoreDrawer(ckpt);
          return;
        }
        if (!btn.hasAttribute('data-gr-save-ckpt')) return;
        const label=host.querySelector('[data-gr-ckpt-label]').value.trim() || '수동 백업';
        btn.disabled=true;
        btn.textContent='저장 중…';
        try {
          await api('/api/git/checkpoint',{method:'POST',body:{...bodyBase(),label,source:'manual'},requireOk:true});
          toast('작업 폴더 백업 완료');
          await render();
        } catch (err) { toast(err.message); }
        finally { btn.disabled=false; btn.textContent='지금 저장'; }
      };
    } catch (err) { host.textContent=err.message || '백업을 불러오지 못했습니다.'; }
  }
  function fmtCkTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return ''; }
  }

  function sourceBadge(src) {
    if (src === 'turn') return '<span class="badge c">채팅 전 자동 저장</span>';
    if (src === 'backup') return '<span class="badge warn">자동 백업</span>';
    if (src === 'card-reply') return '<span class="badge c">카드 답변</span>';
    return '<span class="badge">수동 저장</span>';
  }

  const openSplitRestoreDrawer = (ckpt) => {
    const hasConv = !!(ckpt.sessionId && Number.isInteger(ckpt.msgIndex));
    const d = openDrawer({
      title: '체크포인트 복원',
      focus: true,
      bodyHTML: `<div style="display:flex;flex-direction:column;gap:10px">
        <div><strong>${esc(ckpt.label || '체크포인트')}</strong></div>
        <div class="ums">${esc(fmtCkTime(ckpt.createdAt))} · ${esc(ckpt.branch || 'HEAD')} · 변경 ${Number(ckpt.dirtyCount || 0)}건${hasConv ? ` · 대화 #${ckpt.msgIndex + 1}` : ' · 연결된 대화 시점 없음'}</div>
        <code style="overflow-wrap:anywhere">${esc(expectedRoot)}</code>
        <p class="ums">코드를 복원하면 이 폴더를 쓰는 모든 세션의 파일이 바뀝니다. 복원 전에 현재 파일을 자동 백업합니다.${hasConv ? ' 대화는 원본을 유지하고 새 분기로 엽니다.' : ''}</p>
        <div style="display:flex;flex-direction:column;gap:6px">
          <button type="button" class="btn-sm primary" data-sr-mode="code">${hasConv?'파일만 복원':'작업 폴더 파일 복원'}</button>
          ${hasConv ? `<button type="button" class="btn-sm" data-sr-mode="conv">이 시점에서 대화 분기</button>
          <button type="button" class="btn-sm" data-sr-mode="both">파일 복원 및 대화 분기</button>` : ''}
        </div>
        <div data-sr-status role="status"></div>
      </div>`,
    });
    const st = $('[data-sr-status]', d);
    d.onclick = async (ev) => {
      const btn = ev.target.closest('[data-sr-mode]');
      if (!btn || btn.disabled) return;
      const mode = btn.dataset.srMode;
      d.querySelectorAll('[data-sr-mode]').forEach((b) => { b.disabled = true; });
      st.textContent = '복원 중…';
      try {
        if (mode === 'code' || mode === 'both') {
          const res = await api('/api/git/checkpoint/restore', { method: 'POST', body: { ...bodyBase(), checkpointId: ckpt.id }, requireOk: true });
          toast(`코드 복원 완료 (자동 백업 저장됨 · 제거 ${res.removedCount || 0}건)`);
        }
        if (mode === 'conv' || mode === 'both') {
          const forkRes = await api('/api/transcript/fork', {
            method: 'POST',
            requireOk: true,
            body: { id: ckpt.sessionId, atIndex: ckpt.msgIndex, cwd: activeCwd, prompt: '' },
          });
          toast('대화 시점으로 새 분기 대화를 열었습니다.');
          if (forkRes?.term?.id && typeof select === 'function') {
            d.close();
            drawer.close();
            await refreshOverview?.();
            select({ kind: 'term', id: forkRes.term.id }, typeof getSavedTermTab === 'function' ? (getSavedTermTab(null) || 'split') : 'split');
            return;
          }
        }
        d.close();
        await render();
      } catch (err) {
        st.textContent = err.message || '복원 실패';
        d.querySelectorAll('[data-sr-mode]').forEach((b) => {
          if (b.dataset.srMode === 'code' || hasConv) b.disabled = false;
        });
      }
    };
  };

  function openCrossReviewDrawer() {
    const sesAg = owner?.agent || '';
    const defRev = sesAg === 'codex' ? 'claude' : sesAg === 'claude' ? 'codex' : 'claude';
    const d = openDrawer({
      title: '이종 모델 자동 교차 리뷰',
      focus: true,
      bodyHTML: `<div style="display:flex;flex-direction:column;gap:8px">
        <code style="overflow-wrap:anywhere">${esc(activeCwd)}</code>
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <label class="row" style="gap:4px"><span class="ums">리뷰어:</span>
            <select class="btn-sm" data-xr-agent>
              <option value="claude" ${defRev === 'claude' ? 'selected' : ''}>Claude</option>
              <option value="codex" ${defRev === 'codex' ? 'selected' : ''}>Codex</option>
              <option value="agy" ${defRev === 'agy' ? 'selected' : ''}>Antigravity</option>
            </select>
          </label>
          <label class="row" style="gap:4px"><input type="checkbox" data-xr-staged> Staged만</label>
          <button type="button" class="primary btn-sm" data-xr-run>리뷰 실행</button>
        </div>
        <div class="ums">현재 Diff에서 시크릿을 자동 마스킹한 뒤 읽기 전용으로 1차 검토를 받습니다.${sesAg ? ` (현재 세션: ${esc(sesAg)})` : ''}</div>
        <div data-xr-status role="status"></div>
        <pre data-xr-out class="pg-diff-pre wrap" style="min-height:140px;max-height:55vh;overflow:auto;white-space:pre-wrap" hidden></pre>
        <div class="row" style="justify-content:flex-end;gap:6px" data-xr-acts hidden>
          <button type="button" class="btn-sm" data-xr-copy>결과 복사</button>
        </div>
      </div>`,
    });
    const runBtn = $('[data-xr-run]', d);
    const st = $('[data-xr-status]', d);
    const outPre = $('[data-xr-out]', d);
    const acts = $('[data-xr-acts]', d);
    let lastText = '';
    runBtn.onclick = async () => {
      runBtn.disabled = true;
      outPre.hidden = true;
      acts.hidden = true;
      st.textContent = '교차 리뷰를 실행하는 중… (최대 2분)';
      try {
        const res = await api('/api/git/cross-review', {
          method: 'POST', requireOk: true,
          body: {
            cwd: activeCwd,
            sessionAgent: sesAg,
            reviewerAgent: $('[data-xr-agent]', d).value,
            stagedOnly: $('[data-xr-staged]', d).checked,
          },
        });
        if (!d.isConnected) return;
        lastText = res.summary || '';
        st.textContent = `${res.reviewer} 리뷰 완료 (${res.diffBytes || 0} bytes${res.truncated ? ', 일부 생략' : ''})`;
        outPre.textContent = lastText;
        outPre.hidden = false;
        acts.hidden = false;
      } catch (err) {
        if (d.isConnected) st.textContent = err.message || '교차 리뷰 실패';
      } finally {
        if (runBtn.isConnected) runBtn.disabled = false;
      }
    };
    $('[data-xr-copy]', d).onclick = () => {
      window.writeHubClipboard(lastText, $('[data-xr-copy]', d)).then(() => toast('리뷰 결과를 복사했습니다.')).catch(() => toast('복사에 실패했습니다.'));
    };
  };
  await render();
}

function sessionScope(term, sid) {
  const id = resolveTermSessionId(term) || sid;
  const temp = term ? 'term:'+term.id+':'+term.startedAt : '';
  if (!id && !temp) return null;
  const key = 'hub.checks.'+(id ? 'session:'+id : temp);
  const fallback = temp && id ? 'hub.checks.'+temp : '';
  const read = () => {
    try {
      if (fallback && localStorage.getItem(fallback) && !localStorage.getItem(key)) {
        localStorage.setItem(key,localStorage.getItem(fallback));
        const revision=localStorage.getItem(fallback+'.revision');
        if (revision) localStorage.setItem(key+'.revision',revision);
        localStorage.removeItem(fallback);
        localStorage.removeItem(fallback+'.revision');
      }
      return JSON.parse(localStorage.getItem(key) || '[]');
    } catch { return []; }
  };
  const agent = !term && recentSession(id)?.agent;
  const target = term ? 'term:'+term.id : 'session:'+(agent || 'claude')+':'+id;
  const endpoint = '/api/sessions/'+encodeURIComponent(target)+'/checks?generation='+(term?.startedAt || 0);
  return {key,read,endpoint,label:term ? 't:'+term.id : String(id).slice(0,10)};
}

function checklistLabel(scope) {
  const list=scope.read();
  return '체크리스트'+(list.length ? ' '+list.filter(i=>i.done).length+'/'+list.length : '');
}

function openSessionChecklist(scope, add=[], changed=()=>{}) {
  if (!scope) return;
  const drawer=openDrawer({title:'세션 체크리스트 · '+scope.label,focus:true,bodyHTML:
    `<section class="pg-card" data-session-checks>
      <div class="pg-top"><b role="status"></b><button class="btn-sm" data-template>Git 검토 항목 추가</button></div>
      <progress style="width:100%" aria-label="완료한 항목"></progress>
      <form class="row"><input required maxlength="240" aria-label="할 일" placeholder="할 일을 입력하세요"><button class="btn-sm primary">추가</button></form>
      <div data-rows></div>
      <span class="ums" role="status" data-sync>목록 확인 중…</span>
    </section>`});
  const host=drawer.querySelector('[data-session-checks]');
  bindChecklist(host,scope,add,changed);
}

async function bindChecklist(host, scope, initial, changed) {
  const form=host.querySelector('form'), field=form.querySelector('input');
  const rows=host.querySelector('[data-rows]');
  const status=host.querySelector('[data-sync]');
  let items=scope.read(), revision=null, busy=false;
  const request=opts=>api(scope.endpoint,{...opts,requireOk:true,signal:AbortSignal.timeout(8000)});
  const cacheRevision=scope.key+'.revision';
  function accept(data){
    revision=data.revision;
    items=data.items;
    status.textContent='Hub 동기화 · 체크해도 작업이 실행되지 않습니다.';
    try { localStorage.setItem(scope.key,JSON.stringify(items)); localStorage.setItem(cacheRevision,String(revision)); } catch {}
    paint();
  }
  async function sync(first=false){
    if (!host.isConnected || busy) return;
    busy=true;
    if (first) host.inert=true;
    try {
      const data=await request();
      if (!Number.isInteger(data.revision)||!Array.isArray(data.items)) throw Error();
      let unsynced=false;
      try { unsynced=!localStorage.getItem(cacheRevision); } catch {}
      const missing=first && unsynced ? items.filter(row=>!data.items.some(item=>
        row.url ? row.url===item.url : row.text===item.text)) : [];
      if (missing.length)
        accept(await request({method:'PUT',body:{revision:data.revision,items:[...data.items,...missing]}}));
      else if (revision!==data.revision) accept(data);
      else status.textContent='Hub 동기화';
    } catch(e) {
      status.textContent=revision===null?'이 브라우저에만 저장 · Hub 연결 확인 필요':'동기화 지연 · '+e.message;
    } finally {busy=false;host.inert=false;}
  }
  function paint(){
    host.querySelector('b').textContent='체크리스트 '+items.filter(x=>x.done).length+'/'+items.length;
    const progress=host.querySelector('progress');
    progress.max=items.length || 1;
    progress.value=items.filter(x=>x.done).length;
    rows.innerHTML=items.map(({text,done,url},i)=>`<div class="row">
      <label class="row"><input type="checkbox" data-check="${i}" ${done?'checked':''}>
      <span class="${done?'ums':''}">${esc(text)}</span></label>
      ${url && /^https:\/\//.test(url)?`<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">열기</a>`:''}
      <button class="btn-sm ghost" data-remove="${i}" aria-label="${esc(text)} 삭제">삭제</button>
    </div>`).join('') || '<p class="ums">작업 계획에서 선택하거나 직접 추가하세요.</p>';
    changed();
  }
  async function save(next){
    if (revision!==null) {
      if (busy) { paint();toast('목록을 확인 중입니다. 다시 시도하세요.');return false; }
      busy=host.inert=true;
      try {
        accept(await request({method:'PUT',body:{revision,items:next}}));
        return true;
      } catch(e) {
        if (e.status===409) try { accept(await request()); } catch {}
        paint();
        status.textContent='저장하지 못했습니다. '+e.message;
        return false;
      } finally { busy=host.inert=false; }
    }
    try {
      if (JSON.stringify(scope.read())!==JSON.stringify(items)) {
        items=scope.read(); paint(); toast('다른 창에서 변경했습니다. 다시 확인하세요.');return false;
      }
      localStorage.setItem(scope.key,JSON.stringify(next));
      localStorage.removeItem(cacheRevision);
    } catch { toast('저장 공간을 확인하세요.');return false; }
    items=next;
    paint();
    return true;
  }
  function add(lines){
    const next=items.slice();
    for (const item of lines) {
      const row=typeof item==='string'?{text:item.trim(),done:false}:item;
      if (!next.some(x=>row.url?x.url===row.url:x.text===row.text)) next.push(row);
    }
    if (items.length===next.length) {toast('이미 추가한 항목입니다.');return false;}
    return save(next);
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if (field.value.trim() && await add([field.value])) field.value='';
    field.focus();
  };
  rows.onchange=async e=>{
    const i=Number(e.target.dataset.check);
    await save(items.map((item,j)=>j===i?{...item,done:e.target.checked}:item));
    rows.querySelectorAll('input')[i]?.focus();
  };
  rows.onclick=async e=>{
    const i=Number(e.target.dataset.remove);
    const item=items[i];
    if (item && await confirmHubMessage('이 항목을 삭제할까요?\n'+item.text) && items[i]===item) save(items.filter((_,j)=>i!==j));
  };
  host.querySelector('[data-template]').onclick=()=>add(['브랜치와 변경 파일 확인','테스트 결과 확인','커밋 범위와 푸시 대상 확인','PR/MR 리뷰와 CI 확인']);
  paint();
  await sync(true);
  if (initial.length && host.isConnected) await add(initial);
  if (revision!==null) setTimeout(async function poll(){
    if (!host.isConnected) return;
    if (!document.hidden) await sync();
    setTimeout(poll,6000);
  },6000);
}

window.HUB_UX = (() => {
  const DRAFT_KEY = 'ach.chatDrafts.v1' + hubRelayPrefix;
  const SEEN_KEY = 'ach.lastSeenGi.v1' + hubRelayPrefix;
  const gitCache = new Map(); // cwd -> { at, data }
  const codeCache = new Map(); // key -> { at, data }
  let gpuCache = { at: 0, data: null };
  let lastNetDown = false;
  let netHideTimer = null;
  let doneBannerTimer = null;
  let directFloatTimer = null;

  const safeEsc = (s) => (typeof esc === 'function' ? esc(s) : String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  // ---------- #8 Session Draft Persistence ----------
  function loadMap(key) {
    try {
      const o = JSON.parse(localStorage.getItem(key) || '{}');
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch { return {}; }
  }
  function saveMap(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }
  // Share one read across a synchronous sidebar render, never across events or tabs.
  let draftSnapshot;
  function readDraft(k) {
    if (!k) return '';
    if (!draftSnapshot) {
      draftSnapshot = loadMap(DRAFT_KEY);
      queueMicrotask(() => { draftSnapshot = null; });
    }
    const text = draftSnapshot[k];
    return typeof text === 'string' ? text : '';
  }
  const mirrorText = value => String(value || '').slice(0, 8000);
  const drafts = {
    get: readDraft,
    set(k, val) {
      if (!k) return;
      draftSnapshot = null;
      const all = loadMap(DRAFT_KEY);
      const txt = String(val || '');
      const before = !!all[k];
      delete all[k];
      if (txt.trim()) all[k] = mirrorText(txt);
      // Keep most recent 40 drafts
      const keys = Object.keys(all);
      const evicted = keys.length > 40 ? keys[0] : null;
      if (evicted) delete all[evicted];
      saveMap(DRAFT_KEY, all);
      if (before !== !!all[k] || evicted) {
        if (typeof syncSideDrafts === 'function') syncSideDrafts(evicted ? [k, evicted] : [k]);
      }
    },
    clear(k, expected) {
      if (expected === undefined || readDraft(k) === mirrorText(expected)) this.set(k, '');
    },
    has(sid, termId) {
      return !!readDraft(sid || (termId && termDraftKey(termId))).trim();
    },
  };

  window.addEventListener('storage', event => {
    if (event.key !== DRAFT_KEY && event.key !== null) return;
    draftSnapshot = null;
    if (typeof syncSideDrafts === 'function') syncSideDrafts();
  });

  // ---------- #5 Last-Seen Message Index (Unread Divider) ----------
  const seen = {
    get(sid) {
      if (!sid) return -1;
      const v = loadMap(SEEN_KEY)[String(sid)];
      return typeof v === 'number' ? v : -1;
    },
    set(sid, gi) {
      if (!sid || typeof gi !== 'number' || gi < 0) return;
      const all = loadMap(SEEN_KEY);
      if ((all[String(sid)] ?? -1) >= gi) return;
      all[String(sid)] = gi;
      const keys = Object.keys(all);
      if (keys.length > 120) delete all[keys[0]];
      saveMap(SEEN_KEY, all);
    },
  };

  // ---------- #1 Situation-Aware Floating Bottom Chip ----------
  function updateFloatingChip(floatWrap, { working = false, deferred = false, newReplies = 0, hasMore = false, actionText = '' } = {}) {
    if (!floatWrap || !floatWrap.isConnected) return;
    const btn = floatWrap.querySelector('.scroll-bottom-btn');
    if (!btn) return;
    btn.classList.toggle('state-working', working && !newReplies);
    btn.classList.toggle('state-arrived', !!newReplies || (!working && deferred));
    const icoDown = (window.UI_ICO || {}).chevDown || '↓';
    let html;
    let label;
    if (newReplies) {
      label = '새 응답 ' + newReplies + '건 · 첫 새 응답으로 이동';
      html = '<span>새 응답 ' + newReplies + '건</span>' + icoDown;
    } else if (actionText === '선택 대기 중' && !hasMore) {
      label = '선택 대기 중 · 맨 아래로 이동';
      html = '<span>선택 대기 중</span>' + icoDown;
    } else if (working) {
      const work = !actionText ? '작업 중' : actionText.startsWith('작업 중') ? actionText : '작업 중 · ' + actionText;
      html = `<span class="dot busy" style="width:6px;height:6px"></span><span>${safeEsc(work)}</span>${icoDown}`;
      label = `${work} · 맨 아래로 이동`;
    } else if (deferred) {
      html = `<span>최근 변경 보기</span>${icoDown}`;
      label = '최근 변경 보기 · 맨 아래로 이동';
    } else if (hasMore) {
      html = `${icoDown}<span>최신 대화</span>`;
      label = '최신 대화 · 맨 아래로 이동';
    } else {
      html = `${icoDown}<span>최하단</span>`;
      label = '최하단 · 대화 끝으로 이동';
    }
    if (btn.dataset.chipSig !== html) {
      btn.dataset.chipSig = html;
      btn.innerHTML = html;
      btn.setAttribute('aria-label', label);
      btn.title = label;
      if (newReplies) window.hubStyleFx?.feedback?.(btn,'unread');
    }
  }

  // ---------- #2 Live Working Action 1-Line Summary ----------
  function summarizeLiveAction(previewText = '', messages = []) {
    const raw = String(previewText || '').trim();
    const lines = raw ? raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
    const tail = lines.slice(-6).join('\n');
    const latest = (messages || []).findLast(m=>m.role==='user'||m.role==='assistant');
    const lastTool = latest?.role==='assistant' && String(latest.text || '').startsWith('⚙') ? latest : null;
    const probe = `${tail}\n${lastTool?.text || ''}`;
    const fileM = probe.match(/([\w.-]+\.(?:js|ts|tsx|jsx|css|html|json|py|md|sh|ps1|yaml|yml))\b/i);
    const fname = fileM ? fileM[1] : '';

    if (/\b(?:edit_file|write_file|Edit|Write|NotebookEdit|replace_file)\b|수정 중|편집 중/i.test(probe)) {
      return fname ? `파일 수정 중 (${fname})` : '파일 수정 중';
    }
    if (/\b(?:npm\s+test|node\s+--test|pytest|jest|vitest|playwright)\b|테스트/i.test(probe)) {
      return '테스트 실행 중';
    }
    if (/\b(?:git\s+(?:status|diff|commit|push|log))\b/i.test(probe)) {
      return 'Git 확인 중';
    }
    if (/\b(?:run_command|Bash|shell|PowerShell)\b/i.test(probe)) {
      return '명령 실행 중';
    }
    if (/\b(?:search_web|WebSearch|WebFetch|fetch)\b/i.test(probe)) {
      return '웹 정보 조회 중';
    }
    if (/\b(?:grep|ripgrep|Select-String|Glob|find_by_name)\b|검색/i.test(probe)) {
      return '코드 검색 중';
    }
    if (/\b(?:read_file|Read|view_file)\b/i.test(probe)) {
      return fname ? `파일 읽는 중 (${fname})` : '파일 읽는 중';
    }
    return fname ? `작업 중 (${fname})` : '응답 생성 중';
  }

  // ---------- #3 Tool Group Mini Result Badges + File Jump Chips ----------
  function buildToolGroupSummaryHTML(toolBuf) {
    if (!Array.isArray(toolBuf) || !toolBuf.length) return {};
    let edits = 0, reads = 0, runs = 0, searches = 0;
    const files = [];
    const seenFiles = new Set();
    for (const x of toolBuf) {
      const txt = String(x?.m?.text || '');
      if (/\b(?:edit_file|write_file|Edit|Write|replace|multi_replace)\b/i.test(txt)) edits++;
      else if (/\b(?:read_file|Read|view_file)\b/i.test(txt)) reads++;
      else if (/\b(?:run_command|Bash|cmd|powershell|exec)\b/i.test(txt)) runs++;
      else if (/\b(?:grep|glob|search|find)\b/i.test(txt)) searches++;
      const fm = txt.match(/([A-Za-z]:[\\/][^\s"'`<>|]+?\.(?:js|ts|tsx|jsx|css|html|json|py|md|yml|yaml|txt)|[\w./\\-]+?\.(?:js|ts|tsx|jsx|css|html|json|py|md))\b/i);
      if (fm && files.length < 2) {
        const rawPath = fm[1];
        const baseName = rawPath.split(/[\\/]/).pop();
        if (baseName && !seenFiles.has(baseName.toLowerCase())) {
          seenFiles.add(baseName.toLowerCase());
          files.push({ rawPath, baseName });
        }
      }
    }
    const badges = [];
    if (edits) badges.push(`<span class="tg-mini edit">수정 ${edits}</span>`);
    if (reads) badges.push(`<span class="tg-mini read">읽기 ${reads}</span>`);
    if (runs) badges.push(`<span class="tg-mini run">명령 ${runs}건</span>`);
    if (searches) badges.push(`<span class="tg-mini search">검색 ${searches}</span>`);
    const fileChips = files.map((f) => {
      const tip = `${f.rawPath} 열기`;
      return `<button type="button" class="tg-file-chip" data-tool-jump-path="${safeEsc(f.rawPath)}" title="${safeEsc(tip)}">${safeEsc(f.baseName)}</button>`;
    }).join('');
    return {
      badges: badges.length ? `<span class="tg-badges">${badges.join('')}</span>` : '',
      links: fileChips ? `<div class="tg-files">${fileChips}</div>` : '',
    };
  }

  // ---------- #4 & #16 Turn Completion Summary Footer + Checkpoint Actions ----------
  function changedFiles(git) {
    if (Array.isArray(git.files)) return git.files.length;
    return new Set([...(git.staged || []), ...(git.unstaged || []), ...(git.untracked || [])]
      .map(file => file.path).filter(Boolean)).size;
  }
  function buildTurnFooterHTML({ elapsedMs = 0, toolCount = 0, gi = -1, ts = '', testStatus = '' }) {
    if (!toolCount && !testStatus && elapsedMs < 3000) return '';
    const bits = [];
    if (elapsedMs >= 1000 && elapsedMs < 3600_000) {
      bits.push(`${(elapsedMs / 1000).toFixed(1)}초`);
    }
    if (toolCount > 0) bits.push(`도구 ${toolCount}건`);
    const proof = [];
    if (testStatus === 'pass') proof.push('<span class="badge ok turn-proof-pill">테스트 통과</span>');
    else if (testStatus === 'fail') proof.push('<span class="badge warn turn-proof-pill">테스트 실패</span>');
    return `<div class="turn-ux-foot" data-turn-gi="${gi}" data-turn-ts="${safeEsc(ts)}">
      <span class="turn-ux-meta">✓ 완료${bits.length ? ` · ${safeEsc(bits.join(' · '))}` : ''}${proof.length ? ` ${proof.join(' ')}` : ''}</span>
    </div>`;
  }

  function extractPlanSteps(text) {
    const raw = String(text || '');
    if (!raw.trim()) return [];
    const lines = raw.split(/\r?\n/);
    const checkboxSteps = [];
    const numberedSteps = [];
    let inFence = false;
    for (const line of lines) {
      if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
      if (inFence) continue;
      const cb = /^\s*[-*]\s+\[\s\]\s+(.{3,200})$/.exec(line);
      if (cb) { checkboxSteps.push(cb[1].replace(/\*\*|`/g, '').trim()); continue; }
      const num = /^\s*\d{1,2}[.)]\s+(.{4,200})$/.exec(line);
      if (num) numberedSteps.push(num[1].replace(/\*\*|`/g, '').trim());
    }
    if (checkboxSteps.length >= 2) return checkboxSteps.slice(0, 12);
    const hasPendingAsk = /(?:진행할까요|실행할까요|적용할까요|진행해볼까요|수정할까요|구현할까요|골라주시면|선택해\s*주시면|원하시는\s*(?:번호|항목)|말씀해\s*주시면|원하시면\s*(?:바로|진행|적용)|승인해\s*주시면|\b(?:shall\s+i|would\s+you\s+like\s+me\s+to|ready\s+to\s+proceed|approve\s+this\s+plan|confirm\s+to\s+proceed)\b)/i.test(raw); const hasPlanHeading = /(?:실행\s*계획|구현\s*계획|작업\s*계획|수정\s*계획|진행\s*계획|적용\s*계획|다음\s*단계|체크리스트|개선안|할\s*일\s*목록|\b(?:implementation\s+plan|action\s+plan|execution\s+plan|next\s+steps|todo\s+list)\b)/i.test(raw); const isCompletedReport = /(?:^|\n)\s*#{1,4}\s*(?:적용\s*내용|변경\s*내용|수정\s*내용|구현\s*내용|검증\s*결과|완료\s*요약|작업\s*결과)/i.test(raw) || (/(?:완료했습니다|적용했습니다|수정했습니다|구현했습니다|검증했습니다|반영했습니다)/.test(raw) && !/(?:다음\s*단계|남은\s*작업|추가로\s*진행)/.test(raw)); const actionableSteps = numberedSteps.filter((s) => !/(?:완료됨|통과|PASS\b|적용됨|수정됨|반영됨)$/.test(s)); const explicitPlan = /^\s*(?:#{1,4}\s*)?(?:(?:실행|구현|작업|수정|진행|적용)\s*계획|체크리스트|다음\s*단계)(?:입니다)?\s*[:：.]?\s*$/m.test(raw);
    const hasPlanCue = (hasPendingAsk || explicitPlan) && hasPlanHeading && !isCompletedReport && actionableSteps.length >= 2;
    if (hasPlanCue) return actionableSteps.slice(0, 12);
    return [];
  }

  function buildPlanChecklistHTML(text, gi = -1) {
    const steps = extractPlanSteps(text);
    if (!steps.length) return '';
    return `<details class="plan-check-card" data-plan-card="${gi}">
      <summary>계획 체크리스트 (${steps.length}단계) — 선택 항목만 실행</summary>
      <div class="plan-check-list">${steps.map((s, idx) => `<label class="plan-check-item"><input type="checkbox" checked data-plan-idx="${idx}" data-plan-text="${safeEsc(s)}"><span>${safeEsc(s)}</span></label>`).join('')}</div>
      <div class="plan-check-acts">
        <button type="button" class="btn-sm" data-plan-save>체크리스트에 추가</button>
        <button type="button" class="btn-sm" data-plan-stage="${gi}">선택 항목 입력창에 넣기</button>
        <button type="button" class="primary btn-sm" data-plan-run="${gi}">선택 항목 바로 실행</button>
      </div>
    </details>`;
  }

  function cachedGit(cwd) {
    const hit = gitCache.get(String(cwd).toLowerCase());
    return hit && Date.now() - hit.at < 15_000 ? hit.data : null;
  }

  async function getGitReviewCached(cwd) {
    if (!cwd || typeof api !== 'function') return null;
    const key = String(cwd).toLowerCase();
    const hit = gitCache.get(key);
    if (hit?.pending) return hit.pending;
    if (cachedGit(cwd)) return hit.data;
    const entry = { at: 0 };
    gitCache.set(key, entry);
    entry.pending = api(`/api/git/review?summary=1&view=changes&cwd=${encodeURIComponent(cwd)}`)
      .then(data => {
        if (gitCache.get(key) === entry) gitCache.set(key, { at: Date.now(), data });
        return data;
      }).catch(() => {
        if (gitCache.get(key) === entry) gitCache.delete(key);
        return null;
      });
    return entry.pending;
  }

  async function openToolFile(file, cwd) {
    if (!file) return;
    const gen = viewGen;
    const open = (root, path) => {
      if (gen !== viewGen) return;
      if (/\.md$/i.test(path)) return openLinkedFile(path, 0, { cwd: root });
      return window.HUB_CODE?.open({ cwd: root, path, mode: 'files' });
    };
    const rel = file.replaceAll('\\', '/').replace(/^\.\//, '');
    if (!cwd || /^(?:[a-z]:|\/)/i.test(rel) || rel.split('/').includes('..')) return open(cwd, file);

    const canRead = async (root) => {
      const qs = new URLSearchParams({ cwd: root, path: rel });
      const result = await api(`/api/code/file?${qs}`).catch(() => null);
      return result?.ok === true;
    };
    if (await canRead(cwd)) return open(cwd, rel);
    const git = await getGitReviewCached(cwd);
    const root = git?.ok && git.root ? git.root : cwd;
    if (root !== cwd && await canRead(root)) return open(root, rel);
    if (!rel.includes('/')) {
      const qs = new URLSearchParams({ cwd: root, q: rel });
      const { files = [] } = await api(`/api/code/find?${qs}`).catch(() => ({}));
      const matches = files.filter(path => path.split('/').at(-1).toLowerCase() === rel.toLowerCase());
      if (matches.length === 1 && files.length < 12) return open(root, matches[0]);
      if (matches.length > 1 && gen === viewGen) return toast('같은 이름의 파일이 여러 개입니다. 전체 경로로 열어 주세요.');
    }
    const missing = '파일을 찾을 수 없습니다.';
    if (gen === viewGen) toast(`${missing} (${file})`, 5000, 'danger');
  }

  // Question rail. Assistant output can grow the transcript without adding a question.
  const qCache = new Map();
  async function fetchFullQuestions(sid, total, latest, signal) {
    if (!sid || signal?.aborted || typeof api !== 'function') return null;
    const hit = qCache.get(sid);
    if (hit?.pending && hit.owner === signal) return hit.pending;
    const cached = hit?.at && total >= hit.total && latest <= (hit.questions.at(-1)?.gi ?? -1) ? hit : null;
    if (cached && Date.now() - cached.at < 20000) return cached;
    const rec = { total, questions: [], at: 0, owner: signal };
    qCache.delete(sid);
    if (qCache.size >= 12) qCache.delete(qCache.keys().next().value);
    qCache.set(sid, rec);
    const timeout = AbortSignal.timeout(8000);
    const opts = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
    const path='/api/transcript/questions?id='+encodeURIComponent(sid);
    const delta=typeof remoteHubReads!=='undefined'&&remoteHubReads;
    rec.pending = api(path+(delta?'&rows='+encodeURIComponent(hit?.rowRevision||'new'):''),opts).then(async res => {
      if(delta && res?.rowBase && !signal?.aborted)res=expandHubRows(res,hit,['questions'])||await api(path,opts);
      if (signal?.aborted || !res?.ok || !Array.isArray(res.questions)) return null;
      rec.total = Number(res.total) || total;
      rec.questions = res.questions;
      rec.rowRevision=res.rowRevision;
      rec.at = Date.now();
      return rec;
    }).catch(() => cached).finally(() => {
      delete rec.pending;
      delete rec.owner;
      if (!rec.at && qCache.get(sid) === rec) qCache.delete(sid);
    });
    return rec.pending;
  }

  async function syncQuestionRail(container, msgsHost, { sid = '', total = 0, localQuestions = null, signal } = {}) {
    if (!container?.isConnected || !msgsHost || signal?.aborted) return;
    const shell = container.closest('.chat-shell');
    if (!shell) return;
    const request = container._railRequest = { since: container._railRequest?.since ?? Date.now() };
    const current = () => !signal?.aborted && container.isConnected && request === container._railRequest;
    const count = total || container._chatMsgTotal || 0;
    const paint = (questions, size, source = 'full') => {
      if (!current()) return;
      const rail = shell.querySelector('.chat-q-rail');
      if (rail?.classList.contains('scrubbing')) {
        rail._afterScrub = () => paint(questions, size, source);
        return;
      }
      paintQuestionRail(container, msgsHost, shell, questions, size, source);
    };
    if (localQuestions) {
      delete request.since;
      return paint(localQuestions, count);
    }

    const users = msgsHost.querySelectorAll('.msg.user[data-gi]');
    const latest = Number(users[users.length - 1]?.dataset.gi ?? -1);
    let loaded;
    const fromPage = () => loaded ??= [...users].map(el => ({
      gi: Number(el.dataset.gi),
      text: (el.querySelector('.msg-body')?.textContent || '').slice(0, 240).replace(/\s+/g, ' ').trim().slice(0, 120),
      ts: '',
    })).filter(x => x.text);
    // Offer the loaded page on a slow link. Streaming updates must not restart the wait.
    let fallback;
    if (sid && users.length >= 3 && !shell.querySelector('.chat-q-rail')) {
      fallback = setTimeout(() => {
        if (current()) paint(fromPage(), count, 'pending');
      }, Math.max(0, 120 - (Date.now() - request.since)));
    }
    try {
      let full = await fetchFullQuestions(sid, total, latest, signal);
      if (!current()) return;
      if (full && latest >= full.total && total > full.total) {
        full = await fetchFullQuestions(sid, total, latest, signal);
        if (!current()) return;
      }
      if (full?.questions.length) paint(full.questions, Math.max(full.total, count));
      else paint(fromPage(), count, 'page');
    } finally {
      clearTimeout(fallback);
      delete request.since;
    }
  }

  function paintQuestionRail(container, msgsHost, shell, questions, totalMsgs, source) {
    let rail = shell.querySelector('.chat-q-rail');
    if (questions.length < 3) {
      if (rail) rail.remove();
      shell.querySelector('.chat-q-tip')?.remove();
      return;
    }
    if (!rail) {
      rail = document.createElement('div');
      rail.tabIndex = 0;
      rail.setAttribute('role','slider');
      rail.setAttribute('aria-orientation','vertical');
      rail.setAttribute('aria-valuemin','1');
      rail.setAttribute('aria-valuenow','1');
      rail.setAttribute('aria-description','방향키로 질문을 고르고 Enter로 이동합니다. Esc로 취소합니다.');
      rail.className = 'chat-q-rail';
      shell.append(rail);
    }
    rail._uxTotal = totalMsgs;
    if (rail._uxQuestions === questions && rail._uxSource === source) {
      rail._queueDot?.();
      return;
    }
    rail._uxSource = source;
    rail.setAttribute('aria-busy', String(source === 'pending'));
    rail.setAttribute('aria-label', source === 'full' ? '전체 질문 빠른 이동' : '질문 빠른 이동');
    rail._uxQuestions = questions;
    rail.setAttribute('aria-valuemax',questions.length);
    const setIndex = idx => {
      const list = rail._uxQuestions;
      const text = `${idx+1}/${list.length} · ${list[idx].text.slice(0,64)}`;
      if (rail.getAttribute('aria-valuetext') === text) return;
      rail.setAttribute('aria-valuenow',idx+1);
      rail.setAttribute('aria-valuetext',text);
    };

    // Represent the FULL conversation (#1 to #N) with up to 20 evenly distributed dots; scrubbing accesses every single question 1..N
    const maxDots = 20;
    const dotIndices = [];
    if (questions.length <= maxDots) {
      for (let i = 0; i < questions.length; i++) dotIndices.push(i);
    } else {
      for (let i = 0; i < maxDots; i++) {
        dotIndices.push(Math.round((i * (questions.length - 1)) / (maxDots - 1)));
      }
    }
    const sig = JSON.stringify([questions.length, ...dotIndices.map(i => questions[i].text.slice(0, 48))]);
    if (rail._dotSig !== sig) {
      rail._dotSig = sig;
      rail.innerHTML = dotIndices.map((qIdx, dIdx) => {
        const q = questions[qIdx];
        const tip = `#${qIdx + 1}/${questions.length} · ${q.text.slice(0, 48)}`;
        return `<span class="chat-q-dot" data-dot-idx="${dIdx}" data-q-idx="${qIdx}" title="${safeEsc(tip)}"></span>`;
      }).join('');
    }

    function highlightQuestion(idx, animate = false) {
      setIndex(idx);
      let bestDot = null, bestDiff = Infinity;
      for (const d of rail.querySelectorAll('.chat-q-dot')) {
        const diff = Math.abs(Number(d.dataset.qIdx) - idx);
        if (diff < bestDiff) { bestDiff = diff; bestDot = d; }
      }
      const old = rail.querySelector('.chat-q-dot.on');
      if (old === bestDot) return;
      if (animate) {
        for (const a of rail.getAnimations({subtree:true})) if (a.id === 'sk-question') a.cancel();
        window.hubStyleFx?.traceDot?.(bestDot, old);
      }
      old?.classList.remove('on');
      bestDot?.classList.add('on');
    }
    const updateActiveDot = () => {
      const qs = rail._uxQuestions || [];
      if (!qs.length || rail.classList.contains('scrubbing') || shell.querySelector('.chat-q-tip:not([hidden])')) return;
      const cTop = container.getBoundingClientRect().top + 48;
      let visGi = -1;
      // Messages are in scroll order. Avoid measuring every offscreen bubble.
      const rows = msgsHost.querySelectorAll('.msg[data-gi]');
      let lo = 0, hi = rows.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (rows[mid].getBoundingClientRect().top <= cTop) lo = mid + 1;
        else hi = mid;
      }
      if (lo) visGi = Number(rows[lo - 1].dataset.gi);
      // Several short questions can share the same final scroll position.
      const atEnd = container.scrollHeight - container.clientHeight - container.scrollTop <= 1;
      if (rail._uxAtEnd && !atEnd) delete rail._uxTarget;
      rail._uxAtEnd = atEnd;
      if (atEnd && rows.length) {
        const end = Number(rows[rows.length - 1].dataset.gi);
        const chosen = rail._uxTarget;
        visGi = chosen >= visGi && chosen <= end ? chosen : end;
      }
      if (visGi < 0) return;
      lo = 0;
      hi = qs.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (qs[mid].gi <= visGi) lo = mid + 1;
        else hi = mid;
      }
      highlightQuestion(Math.max(0, lo - 1));
    };
    // Merge history refreshes and scroll events before measuring the active question.
    const queueDot = () => {
      if (container._railFrame) return;
      // Let the chat paint before measuring the secondary scroll indicator.
      container._railFrame = requestAnimationFrame(() => setTimeout(() => {
        container._railFrame = 0;
        if (rail.isConnected && !rail.classList.contains('scrubbing') &&
            rail.matches('.visible,:hover,:focus-within')) updateActiveDot();
      }, 0));
    };
    rail._queueDot = queueDot;
    queueDot();

    if (!rail._uxScrubBound) {
      rail._uxScrubBound = true;
      rail.addEventListener('pointerenter', () => rail._queueDot?.());
      rail.addEventListener('focusin', () => rail._queueDot?.());
      let tipEl = null;
      let dragging = false;
      let startY = null, moveY, moveFrame;
      function cancelMove() {
        if (moveFrame) cancelAnimationFrame(moveFrame);
        moveFrame = 0;
      }

      const ensureTip = () => {
        if (!tipEl || !tipEl.isConnected) {
          tipEl = document.createElement('div');
          tipEl.className = 'chat-q-tip';
          tipEl.innerHTML = '<span class="qtip-num"></span><span class="qtip-txt"></span>';
          tipEl.hidden = true;
          shell.append(tipEl);
        }
        return tipEl;
      };
      const hideTip = () => {
        if (tipEl) tipEl.hidden = true;
      };
      const pickAtY = (clientY, keyIndex) => {
        const qs = rail._uxQuestions || [];
        if (!qs.length) return -1;
        const dots = rail.querySelectorAll('.chat-q-dot');
        const first = dots[0];
        const top = rail.getBoundingClientRect().top + rail.clientTop + first.offsetTop + first.offsetHeight/2;
        const span = Math.max(1, dots[dots.length - 1].offsetTop - first.offsetTop);
        if (startY !== null && Math.abs(clientY - startY) > 4) startY = null;
        const ratio = Math.max(0, Math.min(1, ((startY ?? clientY) - top) / span));
        // Tap the displayed question. Drag continuously through the omitted ones.
        const idx = keyIndex ?? (dragging && startY === null ? Math.round(ratio * (qs.length - 1))
          : Number(dots[Math.round(ratio * (dots.length - 1))].dataset.qIdx));
        const shellR = shell.getBoundingClientRect();
        const relY = Math.max(16, Math.min(shellR.height - 44, clientY - shellR.top - 14));
        const t = ensureTip();
        const num = `#${idx + 1}/${qs.length}`, text = qs[idx].text.slice(0, 64);
        if (t.firstChild.textContent !== num) t.firstChild.textContent = num;
        if (t.lastChild.textContent !== text) t.lastChild.textContent = text;
        if (t.hidden) t.hidden = false;
        t.style.top = `${relY}px`;
        highlightQuestion(idx, true);
        return idx;
      };
      const commitJump = (idx) => {
        const qs = rail._uxQuestions || [];
        if (idx < 0 || idx >= qs.length) return;
        const q = qs[idx];
        rail._uxTarget = q.gi;
        container._jumpToIndex?.(q.gi, rail._uxTotal || 0);
      };
      function endPreview() {
        if (dragging) return;
        cancelMove();
        rail.classList.remove('scrubbing');
        hideTip();
        const apply = rail._afterScrub;
        rail._afterScrub = null;
        apply?.();
        if (rail.isConnected) rail._queueDot?.();
      }
      rail.addEventListener('blur',endPreview);
      rail.addEventListener('keydown',e=>{
        if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || dragging) return;
        const last = rail._uxQuestions.length - 1;
        const current = Math.min(last,Number(rail.getAttribute('aria-valuenow'))-1);
        const step = {ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1,Home:-last,End:last};
        if (Object.hasOwn(step,e.key)) {
          cancelMove();
          const idx = Math.min(last,Math.max(0,current+step[e.key]));
          const r = rail.getBoundingClientRect();
          rail.classList.add('scrubbing');
          pickAtY(r.top+idx*r.height/last,idx);
        } else if (e.key==='Enter' || e.key===' ') {
          commitJump(current);
          endPreview();
        } else if (e.key==='Escape') endPreview();
        else return;
        e.preventDefault();
        e.stopPropagation();
      });

      rail.addEventListener('pointerdown', (e) => {
        cancelMove();
        dragging = true;
        startY = e.clientY;
        rail.classList.add('scrubbing');
        try { rail.setPointerCapture(e.pointerId); } catch {}
        pickAtY(e.clientY);
      });
      rail.addEventListener('pointermove', (e) => {
        if (!dragging && (e.pointerType !== 'mouse' || rail.classList.contains('scrubbing'))) return;
        moveY = e.clientY;
        if (moveFrame) return;
        moveFrame = requestAnimationFrame(() => {
          moveFrame = 0;
          if (rail.isConnected) pickAtY(moveY);
        });
      });
      rail.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        const idx = pickAtY(e.clientY);
        dragging = false;
        startY = null;
        try { rail.releasePointerCapture(e.pointerId); } catch {}
        commitJump(idx);
        endPreview();
      });
      rail.addEventListener('pointercancel', () => {
        dragging = false;
        startY = null;
        endPreview();
      });
      rail.addEventListener('pointerleave', () => {
        if (!rail.classList.contains('scrubbing')) endPreview();
      });
    }

    if (!container._uxRailBound) {
      container._uxRailBound = true;
      container.addEventListener('scroll', () => {
        const rEl = shell.querySelector('.chat-q-rail');
        if (!rEl) return;
        rEl.classList.add('visible');
        clearTimeout(container._railHideTimer);
        container._railHideTimer = setTimeout(() => rEl.classList.remove('visible'), 1800);
        rEl._queueDot?.();
      }, { passive: true });
    }
  }

  // ---------- #6 Contextual One-Tap Follow-Up Chips ----------
  async function syncSmartFollowups(hostEl, { cwd = '', agent = '', chatHost = null, isBusy = false, hasText = false, onRunPrompt, onOpenGit } = {}) {
    if (!hostEl || !hostEl.isConnected) return;
    if (isBusy || hasText) {
      if (!hostEl.hidden) hostEl.hidden = true;
      return;
    }
    const feed = chatHost?.querySelector('#chatMsgsHost');
    let lastA = feed?.lastElementChild;
    while (lastA && !lastA.matches('.msg.assistant[data-mi]')) lastA = lastA.previousElementSibling;
    const lastText = lastA?.querySelector('.msg-bubble')?.textContent?.trim() || '';
    const hasDomFailure = !!(lastA && (lastA.querySelector('.chat-work-failure, [data-work-fix], [data-verify-fix]') || (feed._hasDirectCalls && feed.querySelector('.msg-direct-a:last-of-type [style*="--danger"]'))));
    const looksResolved = /(?:오류\s*0건|0\s*errors?|모두\s*통과|전체\s*통과|수정\s*완료|해결\s*완료|검증\s*완료|정상\s*확인)/i.test(lastText);
    const hasRealError = hasDomFailure || (!looksResolved && /(?:Traceback \(most recent call last\)|AssertionError|SyntaxError:|TypeError:|ReferenceError:|Command exited with code [1-9]|ERR_ASSERTION|실패했습니다|오류가 발생했습니다|실행하지 못했습니다)/i.test(lastText));
    const git = cwd ? cachedGit(cwd) : null;
    if (!hostEl.isConnected || hostEl.closest('.chat-reply-bar')?.querySelector('[data-chat-prompt]')?.value.trim()) return;
    const dirtyCount = git?.ok ? changedFiles(git) : 0;

    const curAg = String(agent || '').toLowerCase();
    const otherClis = ['claude', 'codex', ...(state?.features?.agy === false ? [] : ['agy'])].filter((a) => a !== curAg);

    const chips = [];
    if (dirtyCount > 0) {
      chips.push({ id: 'git-review', label: `저장소 변경 검토 (${dirtyCount})`, kind: 'git' });
      chips.push({ id: 'commit-push', label: '커밋 · 푸시', prompt: '변경된 파일 확인하고 커밋 후 푸시 진행해줘' });
    }
    if (hasRealError) {
      chips.push({ id: 'fix-err', label: '원인 분석 후 수정', prompt: '방금 발생한 오류의 원인을 분석해서 바로 수정해줘' });
      if (otherClis.length) {
        chips.push({ id: 'cross-check', label: '다른 CLI 교차 검증 ▾', kind: 'cross-check', targets: otherClis });
      }
    } else if (lastText.length > 480 && chips.length < 3) {
      if (/(?:제안|추천|방안|계획|진행할까요|해 드릴까요|적용해 드릴까요)/i.test(lastText)) {
        chips.push({ id: 'proceed', label: '이대로 진행', prompt: '제안한 대로 바로 진행해줘' });
      }
      chips.push({ id: 'summarize', label: '핵심만 요약', prompt: '위 내용을 핵심 3줄로 요약해줘' });
    }
    const finalChips = chips.slice(0, 3);
    if (!finalChips.length) {
      if (!hostEl.hidden) hostEl.hidden = true;
      return;
    }
    const sig = finalChips.map((c) => `${c.id}:${c.label}:${(c.targets || []).join(',')}`).join('|');
    if (hostEl.dataset.sig !== sig) {
      hostEl.dataset.sig = sig;
      hostEl.innerHTML = finalChips.map((c, idx) => `<button type="button" class="smart-chip" data-sc-idx="${idx}">${safeEsc(c.label)}</button>`).join('');
      hostEl.querySelectorAll('.smart-chip').forEach((btn) => {
        btn.onclick = () => {
          const item = finalChips[Number(btn.dataset.scIdx)];
          if (!item) return;
          if (item.kind === 'git') onOpenGit?.();
          else if (item.kind === 'cross-check') {
            const fillFor = (ag) => onRunPrompt?.(`@${ag} 방금 오류 원인과 해결 방향을 검증해줘`, false);
            if (typeof openMoreMenu === 'function' && item.targets.length > 1) {
              openMoreMenu(btn, item.targets.map((ag) => ({
                label: `@${typeof providerName === 'function' ? providerName(ag) : ag} 로 교차 검증`,
                onClick: () => fillFor(ag),
              })));
            } else if (item.targets[0]) {
              fillFor(item.targets[0]);
            }
          }
          else if (item.fill) onRunPrompt?.(item.fill, false);
          else if (item.prompt) onRunPrompt?.(item.prompt, true);
        };
      });
    }
    if (hostEl.hidden) hostEl.hidden = false;
  }

  // ---------- #7 Composer Input Intent Detection ----------
  function detectComposerIntent(text, isBusy) {
    const trimmed = String(text || '').trimStart();
    const m = /^@(claude|codex|agy)(?:\s|$)/i.exec(trimmed);
    if (m) return { mode: 'direct', agent: m[1].toLowerCase(), cls: `intent-${m[1].toLowerCase()}` };
    if (/^\/[^\s]*/.test(trimmed)) return { mode: 'slash', agent: '', cls: 'intent-slash' };
    if (isBusy && trimmed) return { mode: 'busy', agent: '', cls: 'intent-busy' };
    return { mode: 'normal', agent: '', cls: '' };
  }

  // ---------- #9 Paste Context Auto-Detect ----------
  function detectPasteIntent(text) {
    const s = String(text || '').trim();
    if (!s || s.length < 16) return null;
    if (/^https?:\/\/\S+$/i.test(s)) {
      return { label: '이 링크 분석', prefix: '이 링크 내용을 분석해서 핵심 정리해줘:\n' };
    }
    if (/(?:Error:|Exception:|Traceback|at\s+\S+:\d+:\d+|ERR_|EPERM|ENOENT|SyntaxError|TypeError)/i.test(s)) {
      return { label: '에러 원인 분석', prefix: '아래 에러의 원인을 찾고 해결 방법을 알려줘:\n' };
    }
    const lines = s.split(/\r?\n/);
    if (lines.length >= 6 && /[{};()=>]|function\s|const\s|def\s|class\s|import\s/.test(s)) {
      return { label: '코드 리뷰', prefix: '아래 코드를 리뷰하고 문제점과 개선안을 알려줘:\n' };
    }
    return null;
  }

  // ---------- #10 Floating Background Direct-Call Pill ----------
  function syncFloatingDirectPill() {
    if (document.hidden || !window.HUB_DIRECT_CLI) return;
    const curSid = typeof currentSessionId === 'function' ? currentSessionId() : '';
    const curTermKey = state?.sel?.kind === 'term' ? `term:${state.sel.id}` : '';
    const now = Date.now();
    let hit = null;
    for (const [k, arr] of window.HUB_DIRECT_CLI.storedCallGroups()) {
      if (!Array.isArray(arr)) continue;
      for (let i = arr.length - 1; i >= 0; i--) {
        const c = arr[i];
        if (!c) continue;
        const isCurrent = (curSid && (k === curSid || c.sessionId === curSid)) || (curTermKey && (k === curTermKey || `term:${c.termId}` === curTermKey));
        if (isCurrent) continue;
        const running = c.status === 'running' && window.HUB_DIRECT_CLI.hasRunning(c.sessionId || k, c.termId || '');
        const justDone = (c.status === 'done' || c.status === 'error') && c.startedAt && (now - (c.startedAt + (c.ms || 0))) < 15_000;
        if (running || justDone) {
          hit = { key: k, entry: c, running };
          break;
        }
      }
      if (hit) break;
    }

    let pill = document.getElementById('hubDirectFloat');
    if (!hit) {
      if (pill) pill.remove();
      if (directFloatTimer) { clearInterval(directFloatTimer); directFloatTimer = null; }
      return;
    }
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'hubDirectFloat';
      pill.type = 'button';
      pill.className = 'hub-direct-float';
      document.body.append(pill);
    }
    const ag = typeof providerName === 'function' ? providerName(hit.entry.agent || 'claude') : (hit.entry.agent || 'CLI');
    const sec = hit.running
      ? `${((Date.now() - (hit.entry.startedAt || hit.entry.ts || Date.now())) / 1000).toFixed(0)}초`
      : `${((hit.entry.ms || 0) / 1000).toFixed(1)}초`;
    pill.classList.toggle('is-done', !hit.running);
    pill.innerHTML = hit.running
      ? `<span class="dot busy" style="width:7px;height:7px"></span><span>@${safeEsc(ag)} 실행 중 · ${safeEsc(sec)}</span><span>${window.UI_ICO.arrowUpRight}</span>`
      : `<span>${window.UI_ICO.check} @${safeEsc(ag)} 완료 (${safeEsc(sec)}) · 보기</span><span>${window.UI_ICO.arrowUpRight}</span>`;
    pill.onclick = () => {
      if (hit.entry.termId && (state?.terms || []).some((t) => String(t.id) === String(hit.entry.termId))) {
        select({ kind: 'term', id: String(hit.entry.termId) }, 'dock', true);
      } else if (hit.entry.sessionId) {
        select({ kind: 'recent', id: hit.entry.sessionId }, 'dock', true);
      }
    };
    if (hit.running && !directFloatTimer) {
      directFloatTimer = setInterval(syncFloatingDirectPill, 1000);
    } else if (!hit.running && directFloatTimer) {
      clearInterval(directFloatTimer);
      directFloatTimer = null;
      setTimeout(syncFloatingDirectPill, 15_500);
    }
  }

  // ---------- #11 Top Icon Bar Micro Status Dots / Badges ----------
  async function syncTopIconBadges({ term = null, cwd = '', sid = '' } = {}) {
    const bar = document.getElementById('bar');
    if (!bar) return;
    const termBtn = bar.querySelector('[data-dock-toggle="term"]');
    const gitBtn = bar.querySelector('[data-session-git-open]');
    const moreBtn = bar.querySelector('[data-session-views]');

    const setDot = (btn, show, tone = '') => {
      if (!btn) return;
      let dot = btn.querySelector('.bar-ico-dot');
      if (!show) { if (dot) dot.remove(); return; }
      if (!dot) { dot = document.createElement('span'); dot.className = 'bar-ico-dot'; btn.append(dot); }
      dot.className = `bar-ico-dot${tone ? ` ${tone}` : ''}`;
    };

    const needsAttention = !!(term && !term.startupHandling && (['conversation-lock', 'permission', 'confirmation', 'folder-trust', 'login', 'hooks-menu'].includes(term.startupBlock) || term.needsInput));
    setDot(termBtn, needsAttention, 'warn');

    const git = cwd ? cachedGit(cwd) : null;
    if (!bar.isConnected) return;
    const dirtyN = git?.ok ? changedFiles(git) : 0;

    setDot(gitBtn, dirtyN > 0, 'info');
    if (gitBtn) gitBtn.title = dirtyN ? `Git 변경 파일 ${dirtyN}개` : 'Git 변경 검토 · 브랜치 · 그래프';
    const subBusy = !!bar.querySelector('[data-ts-subagents].busy');
    setDot(moreBtn, subBusy, 'warn');
  }

  // ---------- #12 Background Session Completion Interactive Banner ----------
  function showSessionDoneBanner({ termId, title, nextState = 'idle' }) {
    if (!termId) return;
    let el = document.getElementById('hubDoneBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hubDoneBanner';
      el.className = 'hub-done-banner';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.querySelector('main').append(el);
    }
    el.dataset.termId = String(termId);
    const statusTxt = nextState === 'exited' ? '세션 종료됨' : '작업 완료';
    el.innerHTML = `<span class="hub-done-ico">✓</span>
      <span class="hub-done-txt"><b>${safeEsc(title || `t:${termId}`)}</b> · ${safeEsc(statusTxt)}</span>
      <button type="button" class="btn-sm primary" data-done-go>바로 보기</button>
      <button type="button" class="ghost icon-btn btn-sm" data-done-close aria-label="닫기">${(window.UI_ICO || {}).close || '✕'}</button>`;
    el.classList.add('show'); window.hubVfx?.notify?.(nextState === 'input' || nextState === 'approval' ? 'approval' : 'done', el);
    el.querySelector('[data-done-go]').onclick = () => {
      el.classList.remove('show');
      select({ kind: 'term', id: String(termId) }, 'dock', true);
    };
    el.querySelector('[data-done-close]').onclick = () => el.classList.remove('show');
    clearTimeout(doneBannerTimer);
    doneBannerTimer = setTimeout(() => el.classList.remove('show'), 5200);
  }

  // ---------- #13 Mobile Touch Swipe on Messages (Right=Quote, Left=Copy) ----------
  function bindMessageSwipe(msgsHost) {
    if (!msgsHost || msgsHost._uxSwipeBound) return;
    msgsHost._uxSwipeBound = true;
    const trigger = 52;
    let startX = 0, startY = 0, activeMsg = null, locked = null, dx = 0;

    msgsHost.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { endSwipe(false); return; }
      const msg = e.target.closest('.msg[data-mi]');
      if (!msg || e.target.closest('pre, code, table, button, a, input, textarea')) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      activeMsg = msg;
      locked = null;
      dx = 0;
    }, { passive: true });

    msgsHost.addEventListener('touchmove', (e) => {
      if (!activeMsg || e.touches.length !== 1) return;
      const curX = e.touches[0].clientX - startX;
      const curY = e.touches[0].clientY - startY;
      if (locked === null) {
        if (Math.abs(curX) < 10 && Math.abs(curY) < 10) return;
        locked = Math.abs(curX) > Math.abs(curY) * 1.4 ? 'h' : 'v';
        if (locked === 'h') activeMsg.style.setProperty('--swipe-y', (startY - activeMsg.getBoundingClientRect().top) + 'px');
      }
      if (locked !== 'h') return;
      dx = Math.max(-88, Math.min(88, curX));
      activeMsg.style.transition = 'none';
      activeMsg.style.transform = `translateX(${dx * 0.65}px)`;
      const action = dx > trigger ? 'quote' : dx < -trigger ? 'copy' : '';
      if (action !== (activeMsg.dataset.swipeDir || ''))
        window.hubStyleFx?.swipe?.(activeMsg,dx,e.touches[0].clientY,!!action);
      activeMsg.dataset.swipeDir = action;
    }, { passive: true });

    const endSwipe = (commit, touch) => {
      if (!activeMsg) return;
      const msg = activeMsg;
      const finalDx = commit ? dx : 0;
      activeMsg = null;
      locked = null;
      dx = 0;
      msg.style.transition = window.hubMotion?.reduced() ? 'none' : 'transform .18s ease';
      msg.style.transform = '';
      delete msg.dataset.swipeDir;
      msg.style.removeProperty('--swipe-y');
      if (finalDx > trigger) {
        msg.querySelector('[data-quote-mi]')?.click();
      } else if (finalDx < -trigger) {
        const button = msg.querySelector('[data-copy-mi]');
        if (!button) return;
        button._swipePoint = {x:(touch?.clientX ?? startX + finalDx) + scrollX, y:(touch?.clientY ?? startY) + scrollY};
        try { button.click(); } finally { delete button._swipePoint; }
      }
    };
    msgsHost.addEventListener('touchend', e => endSwipe(true, e.changedTouches?.[0]), { passive: true });
    msgsHost.addEventListener('touchcancel', () => endSwipe(false), { passive: true });
  }

  // ---------- #14 / #43 Account Quota Chip ----------
  function syncQuotaChip(connBar, { agent = '', accountId = '', term = null, sid = '' } = {}) {
    if (!connBar || !connBar.isConnected) return;
    const apply = (list) => {
      if (!connBar.isConnected) return;
      const existing = [...connBar.querySelectorAll('[data-ux-quota-chip]')];
      let chip = existing[0] || null;
      for (let i = 1; i < existing.length; i++) existing[i].remove();

      const pool = (list || []).filter((c) => c && c.agent === agent);
      const explicitAcc = accountId && accountId !== 'auto' ? String(accountId) : '';
      const email = String(term?.account?.email || '').trim().toLowerCase();
      const labelHint = String(term?.accountLabel || '').trim().toLowerCase();
      const hasMeter = (c) => Number.isFinite(c?.fiveH) || Number.isFinite(c?.weekly);
      const cur = (explicitAcc && pool.find((c) => c.id === explicitAcc || (explicitAcc === 'default' && c.default === true)))
        || ((email || labelHint) && pool.find((c) => {
          const ce = String(c.email || '').trim().toLowerCase();
          const cl = String(c.label || '').trim().toLowerCase();
          return (email && (ce === email || cl === email || cl.includes(email)))
            || (labelHint && (cl === labelHint || ce === labelHint));
        }))
        || pool.find((c) => c.current || c.active)
        || pool.find((c) => c.default === true)
        || pool.find(hasMeter)
        || null;

      const hasFive = Number.isFinite(cur?.fiveH);
      const hasWeekly = Number.isFinite(cur?.weekly);
      if (!hasFive && !hasWeekly) {
        if (chip) chip.remove();
        return;
      }

      const remOf = (v) => Math.max(0, Math.min(100, Math.round(100 - v)));
      const fiveUsed = hasFive ? Math.round(cur.fiveH) : 0;
      const weeklyUsed = hasWeekly ? Math.round(cur.weekly) : 0;
      const fiveRem = hasFive ? remOf(cur.fiveH) : null;
      const weeklyRem = hasWeekly ? remOf(cur.weekly) : null;
      const isWarn = (hasFive && fiveUsed >= 85) || (hasWeekly && weeklyUsed >= 85);
      const meterText = [
        hasFive ? `5h ${fiveRem}%` : '',
        hasWeekly ? `주 ${weeklyRem}%` : '',
      ].filter(Boolean).join(' · ');
      const label = isWarn ? `⚠ ${meterText}` : meterText;
      const tipParts = [];
      if (cur.label || cur.id) tipParts.push(String(cur.label || cur.id));
      if (hasFive) tipParts.push(`5시간: ${fiveRem}% 남음 (${fiveUsed}% 사용)`);
      if (hasWeekly) tipParts.push(`주간: ${weeklyRem}% 남음 (${weeklyUsed}% 사용)`);
      tipParts.push(isWarn ? '클릭하여 계정 전환' : '클릭하여 추천 계정으로 전환');
      const title = tipParts.join(' · ');

      if (!chip) {
        chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ghost btn-sm ux-quota-chip';
        chip.dataset.uxQuotaChip = '1';
        connBar.insertBefore(chip, connBar.querySelector('[data-chat-tools]') || null);
      }
      if (chip.textContent !== label) chip.textContent = label;
      if (chip.classList.contains('warn') !== isWarn) chip.classList.toggle('warn', isWarn);
      if (chip.title !== title) chip.title = title;
      if (chip.getAttribute('aria-label') !== title) chip.setAttribute('aria-label', title);
      chip._quotaTarget = { sid: sid || term?.sessionId || '', termId: term?.id || '' };
      if (!chip._quotaBound) {
        chip._quotaBound = true;
        chip.onclick = () => {
          const target = chip._quotaTarget || {};
          if (typeof switchRecommended === 'function') switchRecommended(target.sid, target.termId, chip);
        };
      }
    };
    if (window.HUB_DIRECT_CLI?.getCandidates) {
      window.HUB_DIRECT_CLI.getCandidates().then(apply).catch(() => {});
    }
  }

  // Shared hint for dynamically rendered controls. Keep native titles on touch.
  let hintTarget, hintText, hintTimer, hintNode, hintAnchor, stopHint;
  const mutedTitles=new Map();
  function muteTitle(el) {
    if (!el?.title) return;
    mutedTitles.set(el,el.title);
    el.title='';
  }
  function releaseHintAnchor() {
    if (hintAnchor?.hasAttribute('aria-describedby') && hintNode) {
      const ids=(hintAnchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id=>id && id!==hintNode.id);
      if (ids.length) hintAnchor.setAttribute('aria-describedby',ids.join(' '));
      else hintAnchor.removeAttribute('aria-describedby');
    }
    for (const [node,text] of mutedTitles) if (node.getAttribute('title')==='') node.title=text;
    mutedTitles.clear();
    hintTarget = hintAnchor = null;
  }
  function dismissHint() {
    clearTimeout(hintTimer);
    stopHint?.();
    stopHint=null;
    releaseHintAnchor();
    if (hintNode?.classList.contains('session-hint')) hintNode.remove();
    else if (hintNode && !hintNode.hidden) {
      hintNode.hidden = true;
      hintNode.classList.remove('hub-hint');
      hintNode.removeAttribute('id');
      if (hintNode.firstChild) hintNode.firstChild.data = '';
    }
  }
  function describeHint(el,tip,session) {
    hintAnchor=session ? el.querySelector('.srow-open,.m-row-t,.hd .t') || el : el;
    const ids=hintAnchor.getAttribute('aria-describedby') || '';
    hintAnchor.setAttribute('aria-describedby',(ids+' '+tip.id).trim());
  }
  function hintSessionRow(node,titled) {
    const row=typeof sessionRowSelector==='string' && node?.closest(sessionRowSelector);
    if (!row || (titled && titled!==row && !titled.matches('.ag-ico,.srow-tag,.srow-model,.branch,.branch-src')) ||
        node.closest('.srow-end,.m-row-end,button:not(.srow-open,.m-row-t,.t),[role=button]') ||
        row.matches('.card') && !node.closest('.hd')) return null;
    return row;
  }
  function placeHint(el,tip,session) {
    const r=el.getBoundingClientRect(), w=tip.offsetWidth;
    const right=session && r.right+w+16<=innerWidth;
    const left=session && !right && r.left>=w+16;
    const below=innerHeight-r.bottom;
    if (session) {
      tip.classList.remove('compact');
      const room=right || left ? innerHeight : Math.max(r.top,below);
      if (tip.scrollHeight+18>room) tip.classList.add('compact');
    }
    const h=tip.offsetHeight;
    const x=right ? r.right+8 : left ? r.left-w-8 : r.left+(r.width-w)/2;
    const y=right || left ? r.top+(r.height-h)/2 :
      below>=h+16 || below>r.top ? r.bottom+8 : r.top-h-8;
    tip.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';
    tip.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
  }
  function showSessionHint(el,tip,event) {
    const info=sessionHintInfo(el);
    const {target}=info;
    tip.classList.add('session-hint');
    tip.innerHTML='<strong></strong><div class="hint-progress" hidden></div><dl></dl>';
    function populate({name,fields}) {
      tip.firstChild.textContent=name || '';
      tip.lastChild.innerHTML=fields.map(([label,value])=>
        `<dt>${safeEsc(label)}</dt><dd>${safeEsc(value)}</dd>`).join('');
    }
    populate(info);
    const details=tip.querySelector('.hint-progress');
    // A sidebar redraw replaces rows even when the pointer hasn't moved.
    const root=el.closest('#side,#view');
    const keyboard=event.type==='focusin';
    const move=e=>{event=e;};
    if (!keyboard) root.addEventListener('pointermove',move);
    const observer=new MutationObserver(()=>{
      if (el.isConnected) return;
      const node=keyboard ? document.activeElement : document.elementFromPoint(event.clientX,event.clientY);
      const titled=node?.closest('[title]');
      const next=hintSessionRow(node,titled);
      const replacement=next && sessionHintInfo(next);
      if (replacement?.key!==info.key || JSON.stringify(replacement.target)!==JSON.stringify(target)) return dismissHint();
      paintRowProgress(next);
      releaseHintAnchor();
      hintTarget=el=next;
      if (!keyboard) {muteTitle(el);muteTitle(titled);}
      describeHint(el,tip,true);
      populate(replacement);
      placeHint(el,tip,true);
    });
    observer.observe(root,{subtree:true,childList:true});
    let percent;
    function paintRowProgress(row) {
      if (percent == null) row.style.removeProperty('--task-done');
      else row.style.setProperty('--task-done', percent + '%');
    }
    const stop=target && window.ChatProgress?.watch(target,(data,offline)=>{
      if (!el.isConnected || hintTarget!==el) return;
      if(details.hidden===!!data.enabled) details.hidden=!data.enabled;
      percent=null;
      if (data.enabled) {
        const {row,status,measured,label}=progressSummary(data,offline);
        const reference=isGoalRound(row) && progressWindow(row,measured,data.recent,data.timings);
        const {number,label:reading,basis,plan,title}=smartReading(row,measured,reference);
        const known=Number.isInteger(number) && number>=0 && number<=100;
        if (known) percent=number;
        const text=status==='running' && !row.confirming && !known ? title ? title+' · '+reading : reading || '진행률 보고 대기' : label;
        if(details.dataset.status!==(status || 'idle')) details.dataset.status=status || 'idle';
        if(!details.firstChild) details.innerHTML='<div><b>진행 보고</b><span></span></div>';
        setProgressText(details.querySelector('span'),text);
        let meter=details.querySelector('.smart-meter');
        if(known) {
          if(!meter) {
            details.firstChild.insertAdjacentHTML('beforeend','<strong></strong>');
            details.firstChild.insertAdjacentHTML('afterend','<div class="smart-meter" role="progressbar" aria-label="AI 작업 진행률"><i></i></div>');
            meter=details.querySelector('.smart-meter');
          }
          meter.setAttribute('aria-label',basis?'시간 기준 추정 진행률':plan?'계획 완료 비율':'AI 작업 진행률');
          setProgressText(details.querySelector('strong'),reading);
          if(meter.getAttribute('aria-valuenow')!==String(number)){
            meter.setAttribute('aria-valuenow',number);
            meter.firstChild.style.width=number+'%';
          }
        } else if(meter) {
          meter.remove();
          details.querySelector('strong').remove();
        }
        let message=details.querySelector('p');
        if(row?.message) {
          if(!message) {
            message=document.createElement('p');
            message.innerHTML='<span class="smart-tag"></span> ';
            details.append(message);
          }
          paintProgressTag(message.firstChild,progressPhase(row.message,number));
          const body=' '+progressText(row.message);
          if(message.lastChild.data!==body) message.lastChild.data=body;
        } else message?.remove();
      } else if(details.firstChild) details.replaceChildren();
      paintRowProgress(el);
      placeHint(el,tip,true);
    });
    stopHint=()=>{el.style.removeProperty('--task-done');observer.disconnect();root.removeEventListener('pointermove',move);stop?.();};
  }
  function bindHints() {
    function reveal(e) {
      if (e.pointerType === 'touch' || e.buttons || (e.type === 'pointerover' && !matchMedia('(any-hover: hover)').matches)) return;
      const keyboard = e.type === 'focusin';
      if (keyboard && !e.target.matches(':focus-visible')) return;
      const titled=e.target.closest('[title]');
      const session=hintSessionRow(e.target,titled);
      const el=session || titled;
      if (el === hintTarget) { if (session && !keyboard) muteTitle(titled); return; }
      dismissHint();
      if (!session && (!el?.title?.trim?.() || el.matches('input,textarea,iframe,option,.srow[data-key^="term:"],.srow[data-key^="recent:"]') || el.closest('.xterm,[contenteditable=true]'))) return;
      hintTarget = el;
      hintText = el.title;
      if (!keyboard) {
        muteTitle(el);
        if (session) muteTitle(titled);
      }
      hintTimer = setTimeout(() => {
        if (!el.isConnected || el.title && el.title !== hintText || el.matches('[aria-expanded=true][aria-haspopup]')) return dismissHint();
        const tip = hintNode ||= document.createElement('div');
        tip.className = 'hub-hint';
        tip.setAttribute('role','tooltip');
        if (!session) {
          if (tip.firstChild?.nodeType === 3) tip.firstChild.data = hintText;
          else tip.textContent = hintText;
        }
        tip.hidden = false;
        tip.id='hubControlHint';
        const parent = el.closest('dialog[open],[role="dialog"]') || document.querySelector('main') || document.body;
        if (tip.parentNode !== parent) parent.append(tip);
        describeHint(el,tip,session);
        if (session) showSessionHint(el,tip,e);
        placeHint(el,tip,session);
      }, keyboard ? 240 : 420);
    }
    document.addEventListener('pointerover',reveal);
    document.addEventListener('focusin',reveal);
    document.addEventListener('pointerout',e=>{
      if (hintTarget && !(e.relatedTarget instanceof Node && hintTarget.contains(e.relatedTarget))) dismissHint();
    });
    document.addEventListener('focusout',dismissHint);
    document.addEventListener('pointerdown',dismissHint,true);
    document.addEventListener('click',dismissHint,true);
    document.addEventListener('scroll',dismissHint,true);
    document.addEventListener('keydown',e=>{ if (e.key==='Escape') dismissHint(); });
    window.addEventListener('resize',dismissHint);
    window.addEventListener('blur',dismissHint);
  }

  // File link hover / long-press code preview.
  let peekPop = null;
  let peekRequest = 0;
  let peekShowTimer = null;
  let peekHideTimer = null;

  function hidePeek() {
    peekRequest++;
    clearTimeout(peekShowTimer);
    if (peekPop) peekPop.hidden = true;
  }

  async function showFilePeek(el, rawPath, lineNum, cwd) {
    if (!el || !el.isConnected || !rawPath || typeof api !== 'function') return;
    const request = ++peekRequest;
    const key = `${cwd || ''}|${rawPath}`;
    let data = codeCache.get(key);
    if (!data || Date.now() - data.at > 30_000) {
      try {
        const q = new URLSearchParams({ path: rawPath });
        if (cwd) q.set('cwd', cwd);
        const r = await api(`/api/code/file?${q.toString()}`);
        if (!r?.ok || typeof r.content !== 'string') return;
        data = { at: Date.now(), content: r.content, path: r.path || rawPath };
        codeCache.set(key, data);
      } catch { return; }
    }
    if (!el.isConnected || request !== peekRequest) return;
    if (hintTarget === el) dismissHint();
    const lines = data.content.split(/\r?\n/);
    const targetLine = Math.max(1, Math.min(lines.length, Number(lineNum) || 1));
    const start = Math.max(1, targetLine - 5);
    const end = Math.min(lines.length, targetLine + 6);
    const codeHtml = lines.slice(start - 1, end).map((ln, idx) => {
      const n = start + idx;
      const hi = n === targetLine && lineNum ? ' hi' : '';
      return `<div class="peek-ln${hi}"><span class="peek-num">${n}</span><code>${safeEsc(ln)}</code></div>`;
    }).join('');

    if (!peekPop) {
      peekPop = document.createElement('div');
      peekPop.className = 'ux-code-peek';
      peekPop.setAttribute('role', 'tooltip');
      peekPop.hidden = true;
      peekPop.addEventListener('mouseenter', () => clearTimeout(peekHideTimer));
      peekPop.addEventListener('mouseleave', () => { peekHideTimer = setTimeout(hidePeek, 180); });
      document.body.append(peekPop);
    }
    const shortName = String(data.path || rawPath).split(/[\\/]/).pop();
    const markdown = /\.md$/i.test(rawPath);
    peekPop.innerHTML = `<div class="peek-hd">
        <span class="peek-title">${safeEsc(shortName)}${lineNum ? `:${lineNum}` : ''}</span>
        <button type="button" class="ghost btn-sm" data-peek-open>${markdown ? '미리보기' : '워크스페이스 열기'}</button>
      </div>
      <div class="peek-body">${codeHtml}</div>`;
    peekPop.querySelector('[data-peek-open]').onclick = () => {
      hidePeek();
      if (markdown) return openLinkedFile(rawPath, Number(lineNum) || 0, { cwd });
      window.HUB_CODE?.open({ cwd: cwd || '', path: rawPath, line: Number(lineNum) || 0, mode: 'files' });
    };
    peekPop.hidden = false;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const pw = Math.min(480, vw - 24);
    peekPop.style.width = `${pw}px`;
    const ph = peekPop.offsetHeight || 200;
    const left = Math.max(12, Math.min(r.left, vw - pw - 12));
    const top = (r.bottom + ph + 12 < vh) ? (r.bottom + 6) : Math.max(12, r.top - ph - 6);
    peekPop.style.left = `${left}px`;
    peekPop.style.top = `${top}px`;
  }

  function bindGlobalFilePeek() {
    if (window._uxFilePeekBound) return;
    window._uxFilePeekBound = true;
    const resolveLink = (target) => target?.closest?.('.filechip[data-apath], .artlink[data-apath]');
    const getCwd = () => {
      const curTerm = state?.sel?.kind === 'term' ? (state.terms || []).find((t) => String(t.id) === String(state.sel.id)) : null;
      return curTerm?.cwd || '';
    };
    document.addEventListener('mouseover', (e) => {
      const chip = resolveLink(e.target);
      if (!chip || resolveLink(e.relatedTarget) === chip) return;
      clearTimeout(peekHideTimer);
      clearTimeout(peekShowTimer);
      peekShowTimer = setTimeout(() => showFilePeek(chip, chip.dataset.apath, chip.dataset.aline, getCwd()), 360);
    });
    document.addEventListener('mouseout', (e) => {
      const chip = resolveLink(e.target);
      if (!chip || resolveLink(e.relatedTarget) === chip) return;
      peekRequest++;
      clearTimeout(peekShowTimer);
      peekHideTimer = setTimeout(hidePeek, 220);
    });
    // Touch long-press support
    let lpTimer = null;
    document.addEventListener('touchstart', (e) => {
      const chip = resolveLink(e.target);
      if (!chip) { if (peekPop && !peekPop.contains(e.target)) hidePeek(); return; }
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => showFilePeek(chip, chip.dataset.apath, chip.dataset.aline, getCwd()), 480);
    }, { passive: true });
    document.addEventListener('touchend', () => clearTimeout(lpTimer), { passive: true });
    document.addEventListener('touchmove', () => clearTimeout(lpTimer), { passive: true });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePeek(); });
    document.addEventListener('scroll', e => { if (!peekPop?.contains(e.target)) hidePeek(); }, true);
    window.addEventListener('blur', hidePeek);
  }

  // ---------- #17 Mobile LTE / Hub Reconnect Micro-Bar ----------
  function syncNetStatus(isDown) {
    const down = !!isDown || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (!down && !lastNetDown) return;
    let bar = document.getElementById('hubNetBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hubNetBar';
      bar.setAttribute('role', 'status');
      document.querySelector('main').append(bar);
    }
    if (down) {
      lastNetDown = true;
      clearTimeout(netHideTimer);
      bar.className = 'hub-net-bar show down';
      bar.innerHTML = '<span class="dot busy" style="width:6px;height:6px"></span><span>연결이 불안정합니다 · 재연결 중…</span>';
      return;
    }
    if (lastNetDown) {
      lastNetDown = false;
      bar.className = 'hub-net-bar show ok';
      bar.innerHTML = '<span>✓ 연결 복구 · 최신 상태 동기화됨</span>'; window.hubVfx?.notify?.('reconnect', bar);
      clearTimeout(netHideTimer);
      netHideTimer = setTimeout(() => { bar?.classList.remove('show'); }, 2600);
    }
  }

  // ---------- #18 GPU Live Mini Gauge in Session Header ----------
  async function syncGpuChip() {
    if (document.hidden || matchMedia('(max-width: 760px)').matches) return;
    const actions = document.querySelector('#bar .session-actions');
    if (!actions || typeof api !== 'function') return;
    let data = typeof state !== 'undefined' && state.gpu || gpuCache.data;
    if (!data || (!state.gpu && Date.now() - gpuCache.at > 15_000)) {
      try {
        data = await api('/api/gpu');
        gpuCache = { at: Date.now(), data };
      } catch { return; }
    }
    if (!actions.isConnected || !data) return;
    const gpus = Array.isArray(data.gpus) ? data.gpus : [];
    const active = gpus.find((g) => Number(g.util ?? g.utilization ?? 0) >= 10) || null;
    const qBusy = Boolean(data.active?.length || data.waiting?.length);
    let chip = actions.querySelector('[data-ux-gpu-chip]');
    if (!active && !qBusy) {
      if (chip) chip.remove();
      return;
    }
    const g = active || gpus[0];
    if (!g) return;
    const util = Math.round(Number(g.util ?? g.utilization ?? 0));
    const temperature = g.tempC ?? g.temp;
    const temp = temperature != null ? ` · ${Math.round(Number(temperature))}°C` : '';
    const idx = g.index ?? 0;
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ghost btn-sm ux-gpu-chip';
      chip.dataset.uxGpuChip = '1';
      chip.title = 'GPU 실시간 상태 · 클릭하여 열기';
      chip.onclick = () => { if (typeof select === 'function') select({ kind: 'gpu' }); };
      chip.innerHTML = '<span class="dot" style="width:6px;height:6px"></span><span></span>';
      actions.prepend(chip);
    }
    const label = `GPU${idx} ${util}%${temp}`;
    if (chip.lastElementChild.textContent === label) return;
    chip.classList.toggle('hot', Number(temperature || 0) >= 80);
    chip.firstElementChild.className = util >= 10 ? 'dot busy' : 'dot idle';
    chip.lastElementChild.textContent = label;
  }

  // ---------- #19 Systemic Motion Engine (Shared-Element Glider, Gestures, Scroll Elevation, Micro-Interactions, Number Rolling) ----------
  const prefersReducedMotion = () => window.hubMotion.reduced();

  function bindSegmentedGlider() {
    document.addEventListener('pointerdown', (e) => {
      if (prefersReducedMotion()) return;
      const btn = e.target.closest('.seg button, .tablist button');
      if (!btn || btn.classList.contains('on') || btn.disabled) return;
      const group = btn.closest('.seg, .tablist');
      const prev = group?.querySelector('button.on');
      if (!prev || prev === btn) return;
      const fromRect = prev.getBoundingClientRect();
      if (!fromRect.width) return;
      requestAnimationFrame(() => {
        if (!btn.isConnected || !btn.classList.contains('on')) return;
        const toRect = btn.getBoundingClientRect();
        if (!toRect.width) return;
        const dx = fromRect.left - toRect.left;
        const sx = Math.max(0.5, Math.min(2, fromRect.width / toRect.width));
        if (Math.abs(dx) < 2 && Math.abs(sx - 1) < 0.05) return;
        btn.animate(
          [
            { transform: `translateX(${dx}px) scaleX(${sx})`, opacity: 0.78 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        );
      });
    }, true);
  }

  function bindToastSwipe() {
    let drag = null;
    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const toastEl = e.target.closest('.toast-item');
      if (!toastEl || toastEl.classList.contains('toast-out')) return;
      drag = { el: toastEl, id: e.pointerId, x0: e.clientX, t0: performance.now(), dx: 0, moved: false };
      toastEl.style.willChange = 'transform, opacity';
      try { toastEl.setPointerCapture(e.pointerId); } catch {}
    });
    document.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) < 6) return;
      drag.moved = true;
      drag.dx = dx;
      const damp = dx < 0 ? dx * 0.35 : dx;
      const op = Math.max(0.25, 1 - Math.abs(damp) / 220);
      drag.el.style.transition = 'none';
      drag.el.style.transform = `translateX(${damp}px)`;
      drag.el.style.opacity = String(op);
    });
    const finish = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { el, dx, t0, moved } = drag;
      drag = null;
      el.style.willChange = '';
      if (!moved) return;
      const dt = Math.max(16, performance.now() - t0);
      const vel = dx / dt;
      if (dx > 72 || vel > 0.45) {
        if (!prefersReducedMotion()) {
          el.animate(
            [{ transform: el.style.transform, opacity: el.style.opacity || '1' }, { transform: 'translateX(120%)', opacity: 0 }],
            { duration: 150, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' },
          );
          setTimeout(() => el.remove(), 145);
        } else {
          el.remove();
        }
      } else {
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
        if (!prefersReducedMotion()) {
          el.animate(
            [{ transform: `translateX(${dx < 0 ? dx * 0.35 : dx}px)` }, { transform: 'none' }],
            { duration: 240, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)' },
          );
        }
      }
    };
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', finish);
  }

  function bindScrollElevation() {
    document.addEventListener('scroll', (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.id === 'view' || target.classList.contains('chat-scroll') || target.classList.contains('scroll')) {
        document.getElementById('bar')?.classList.toggle('is-scrolled', target.scrollTop > 8);
      } else if (target.classList.contains('drw-body')) {
        target.closest('.drw-panel')?.querySelector('.drw-head')?.classList.toggle('is-scrolled', target.scrollTop > 8);
      }
    }, { capture: true, passive: true });
  }

  function bindMicroInteractions() {
    document.addEventListener('change', ({ target }) => {
      if (!target.matches?.('input[type=checkbox]:checked') || prefersReducedMotion()) return;
      target.animate?.([{ scale: '0.9' }, { scale: '1.15' }, { scale: '1' }],
        { duration: 180, easing: 'ease-out' });
    }, true);
    document.addEventListener('click', (e) => {
      if (prefersReducedMotion()) return;
      const fav = e.target.closest('.fav');
      if (fav) {
        fav.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(0.92)' }, { transform: 'scale(1)' }],
          { duration: 260, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)' },
        );
        return;
      }
      const copyLabel = '복사';
      const copyBtn = e.target.closest(`[data-copy], .code-copy, button[aria-label*="${CSS.escape(copyLabel)}"]`);
      if (copyBtn && !copyBtn.disabled) {
        copyBtn.animate(
          [{ transform: 'scale(0.88)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
          { duration: 200, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)' },
        );
      }
    }, true);
  }

  const usageNumPrev = new Map();
  const usageNumRafs = new WeakMap();
  function rollUsageNumbers(view) {
    if (document.hidden || prefersReducedMotion()) return;
    const roll = (el, from, to, suffix) => {
      if (usageNumRafs.has(el)) cancelAnimationFrame(usageNumRafs.get(el));
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - start) / 240);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = `${Math.round(from + (to - from) * eased)}${suffix}`;
        if (p < 1 && el.isConnected) usageNumRafs.set(el, requestAnimationFrame(tick));
        else { el.textContent = `${to}${suffix}`; usageNumRafs.delete(el); }
      };
      usageNumRafs.set(el, requestAnimationFrame(tick));
    };
    const previous = new Map(usageNumPrev);
    usageNumPrev.clear();
    for (const el of view.querySelectorAll('.ucard-big')) {
      const card = el.closest('.ucard');
      const key = card?.dataset.usageCard || card?.querySelector('.uh b')?.textContent?.trim();
      const m = key && /^(-?\d+)(%)$/.exec(el.textContent.trim());
      if (!m) continue;
      const next = Number(m[1]);
      const prev = previous.get(key);
      usageNumPrev.set(key, next);
      if (prev !== undefined && prev !== next && !el.closest('[hidden]')) roll(el, prev, next, m[2]);
    }
  }

  // Global listeners
  bindHints();
  bindGlobalFilePeek();
  bindSegmentedGlider();
  bindToastSwipe();
  bindScrollElevation();
  bindMicroInteractions();
  window.addEventListener('offline', () => syncNetStatus(true));
  window.addEventListener('online', () => syncNetStatus(false));

  return {
    rollUsageNumbers,
    drafts,
    seen,
    updateFloatingChip,
    summarizeLiveAction,
    buildToolGroupSummaryHTML,
    openToolFile,
    buildTurnFooterHTML,
    extractPlanSteps,
    buildPlanChecklistHTML,
    rememberGit(cwd, data) {
      gitCache.set(String(cwd).toLowerCase(), { at:Date.now(), data });
      document.querySelector('#view .chat-comp-host')?._syncWorkspaceState?.(cwd);
    },
    invalidateGit: (cwd) => gitCache.delete(String(cwd).toLowerCase()),
    syncQuestionRail,
    forgetQuestions: sid => qCache.delete(sid),
    syncSmartFollowups,
    detectComposerIntent,
    detectPasteIntent,
    syncFloatingDirectPill,
    syncTopIconBadges,
    showSessionDoneBanner,
    bindMessageSwipe,
    syncQuotaChip,
    showFilePeek,
    hidePeek,
    syncNetStatus,
    syncGpuChip,
  };
})();
