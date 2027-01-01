// ---------- Hub Operations UX: Unified Event Inbox, Compare helpers, Layout Presets & Shortcuts ----------
'use strict';

(function () {
  const PRESETS = [
    { id: 'coding', label: '코딩 (터미널 + 채팅)', desc: '터미널과 채팅 창을 나란히 배치합니다.', panes: ['term', 'chat'], preview: false },
    { id: 'review', label: '리뷰 (채팅 + 미리보기)', desc: '채팅 창과 산출물·문서 미리보기에 집중합니다.', panes: ['chat'], preview: true },
    { id: 'terminal', label: '터미널 집중', desc: '전체 화면으로 CLI 터미널만 표시합니다.', panes: ['term'], preview: false },
  ];

  async function applyLayoutPreset(presetId, target = state.sel) {
    const p = PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    if (target?.kind !== 'term') return toast('레이아웃을 적용할 터미널을 선택하세요.');
    const tab = p.panes.length > 1 ? 'split' : (p.panes[0] === 'chat' ? 'chat' : 'screen');
    await select(target, tab, true);
    if (state.sel.kind !== 'term' || String(state.sel.id) !== String(target.id)) return;
    const pv = document.querySelector('[data-pv-side="preview"]');
    if (p.preview && !pv) return toast('이 세션은 미리보기를 제공하지 않습니다.');
    if (pv && p.preview !== pv.classList.contains('on')) pv.click();
    toast(`레이아웃 전환됨: ${p.label}`);
  }

  const openedRecoveries=new WeakSet(),dismissedRecoveries=new WeakSet();
  let refreshInbox;
  function collectInboxEvents() {
    const events = [];
    for (const t of (state.terms || [])) {
      if (t.exited !== null) continue;
      const reason = typeof sideAttentionReason === 'function' ? sideAttentionReason(t) : '';
      if (reason) {
        events.push({
          key: `reply:${t.id}:${reason}`,
          cat: 'reply',
          severity: 'warn',
          title: typeof termLabel === 'function' ? termLabel(t) : `t:${t.id}`,
          reason, link:'터미널에서 확인',
          dismissible: false,
          onOpen: () => select({ kind: 'term', id: t.id }, 'screen'),
        });
      }
    }
    if (typeof chatSendRecovery !== 'undefined') {
      for (const [key, rec] of chatSendRecovery) {
        if (!rec?.error || key === 'console:null' || dismissedRecoveries.has(rec)) continue;
        const term = (state.terms || []).find(t => `term:${t.id}` === key);
        const recent = !key.includes(':') && typeof recentSession === 'function' ? recentSession(key) : null;
        const consoleItem = (state.consoles || []).find(c => `console:${c.id}` === key);
        if (!term && !recent && !consoleItem) continue;
        const label = term && typeof termLabel === 'function' ? termLabel(term)
          : recent && typeof sessionLabel === 'function' ? sessionLabel(recent)
          : consoleItem && typeof consoleLabel === 'function' ? consoleLabel(consoleItem)
          : key;
        events.push({
          key: `send-error:${key}:${rec.sentAt||''}`,
          cat: 'error',
          severity: 'danger',
          title: label,
          reason: rec.uncertain ? '전달 여부 확인 필요' : '메시지 전송 실패',
          detail:[rec.sentAt?new Date(rec.sentAt).toLocaleString(uiLocale()):'',rec.error].filter(Boolean).join(' · '),
          link:rec.uncertain?'전송 기록 확인':'대화에서 초안 확인',
          dismissible: !rec.uncertain||openedRecoveries.has(rec),
          onDismiss:()=>dismissedRecoveries.add(rec),
          onOpen:async()=>{
            const pos=key.indexOf(':');
            const sel=pos>0 ? {kind:key.slice(0,pos),id:key.slice(pos+1)} : {kind:'recent',id:key};
            await select(sel,'chat');
            if(state.sel.kind===sel.kind && String(state.sel.id)===String(sel.id))openedRecoveries.add(rec);
          },
        });
      }
    }
    for (const item of (state.attention || [])) {
      if (window.isAttentionAcked?.(item) || (item.kind==='chbook' && !window.HUB_ADDONS?.isChbookConfigured?.())) continue;
      events.push({
        key: `attention:${item.kind}:${item.id}:${item.task || ''}:${item.at ?? ''}:${item.event || item.reason || ''}`,
        cat: item.plan?'reply':'error',
        severity: item.plan?'warn':'danger',
        title: item.title || `${item.kind}:${item.id}`,
        reason: item.reason || '확인 필요',
        rawAttention: item,
        link:'대상 열기',
        dismissible: item.kind !== 'structured',
        onOpen: () => {
          window.acknowledgeAttention?.(item);
          if (typeof renderSide === 'function') renderSide();
          select({ kind: item.kind, id: item.id, at: item.at, task: item.task, version: item.version,plan:item.plan }, item.kind === 'recent' ? 'chat' : '');
        },
      });
    }
    const accounts = state.usage?.accounts || [];
    for (const a of accounts) {
      if (a.ok === false) continue;
      const acctKey = quotaAccountKey(a);
      const lowMeters = unacknowledgedMeters(a, acctKey);
      if (!lowMeters.length) continue;
      const reason = lowWindowNames(lowMeters) + ' 한도 임박';
      const detail = lowMeters.slice().sort((x, y) => y.usedPercent - x.usedPercent)
        .map((m) => `${m.name || ''} ${usageLeft(m.usedPercent)}% 남음${m.resetsAt ? ' · ' + shortResetAt(m.resetsAt) + ' 초기화' : ''}`).join(' / ');
      events.push({
        key: `quota:${acctKey}`,
        cat: 'quota',
        severity: 'warn',
        title: a.label || a.email || a.id || 'AI 계정',
        reason, detail, link: '계정 상세',
        dismissible: true,
        onDismiss: () => {
          ackQuotaAlert(a, lowMeters);
          syncInboxBadge();
        },
        onOpen: async () => {
          ackQuotaAlert(a, lowMeters);
          syncInboxBadge();
          await select({ kind: 'usage', provider: usageKindOf(a) });
          const live = state.usage?.accounts?.find((x) => quotaAccountKey(x) === acctKey);
          if (live && state.sel.kind === 'usage') openUsageDetailDrawer(live);
        },
      });
    }
    return events;
  }

  const QUOTA_ACK_KEY = 'hub.inbox.quotaAck.v1';
  function quotaAccountKey(a) {
    if (!a || typeof a === 'string') return String(a || '').trim();
    const id = String(a.id || a.email || a.label || '').trim();
    return id ? usageKindOf(a) + ':' + id : '';
  }
  function quotaMetersOf(a) {
    if (!a || typeof a !== 'object') return [];
    return a.meters?.length
      ? a.meters
      : [
          { name: '5시간', usedPercent: a.fiveHour?.pct ?? a.fiveHourPct, resetsAt: a.fiveHour?.resetsAt },
          { name: '주간', usedPercent: a.weekly?.pct ?? a.weeklyPct, resetsAt: a.weekly?.resetsAt },
        ];
  }
  function quotaLowMetersOf(a) {
    return quotaMetersOf(a).filter((m) => limitLow(m.usedPercent));
  }
  function quotaMeterId(meter) {
    const reset = Date.parse(meter.resetsAt);
    return JSON.stringify([String(meter.name || '').trim(), Number.isFinite(reset) ? reset : null]);
  }
  function readQuotaAckMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(QUOTA_ACK_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }
  function writeQuotaAckMap(map) {
    try { localStorage.setItem(QUOTA_ACK_KEY, JSON.stringify(Object.fromEntries(Object.entries(map).slice(-100)))); }
    catch {}
  }
  function unacknowledgedMeters(account, key) {
    const map = readQuotaAckMap();
    const meters = quotaMetersOf(account);
    if (typeof map[key] === 'string') {
      // Migrate earlier signatures, which also included the 5% usage bucket.
      const old = ',' + map[key].slice(key.length + 1);
      map[key] = meters.filter(m => old.includes(`,${String(m.name || '').trim()}:${m.resetsAt || ''}:`)).map(quotaMeterId);
      writeQuotaAckMap(map);
    }
    const seen = new Set(Array.isArray(map[key]) ? map[key] : []);
    // The same warning stays read until that meter recovers or its reset window changes.
    if (!state.usage?.stale && seen.size) {
      for (const m of meters) {
        if (Number.isFinite(m.usedPercent) && !limitLow(m.usedPercent)) seen.delete(quotaMeterId(m));
      }
      if (seen.size !== map[key].length) {
        map[key] = [...seen];
        writeQuotaAckMap(map);
      }
    }
    return meters.filter(m => limitLow(m.usedPercent) && !seen.has(quotaMeterId(m)));
  }
  function ackQuotaAlert(account, meters = quotaLowMetersOf(account)) {
    const key = quotaAccountKey(account);
    if (!key || !meters.length) return;
    const map = readQuotaAckMap();
    const prior = Array.isArray(map[key]) ? map[key] : [];
    delete map[key];
    map[key] = [...new Set([...prior, ...meters.map(quotaMeterId)])].slice(-64);
    writeQuotaAckMap(map);
  }

  let previousInboxKeys = null;
  let bellMotion;
  let badgeMotion;
  function syncInboxBadge() {
    const btn = document.getElementById('btnEventInbox');
    if (!btn) return;
    const events = collectInboxEvents();
    refreshInbox?.(events);
    const keys = new Set(events.map(event => event.key));
    const hasNew = booted && previousInboxKeys && [...keys].some(key => !previousInboxKeys.has(key));
    previousInboxKeys = booted ? keys : null;
    const count = events.length;
    let badge = btn.querySelector('.ops-inbox-dot');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'ops-inbox-dot';
        btn.appendChild(badge);
      }
      const label = count > 9 ? '9+' : String(count);
      if (badge.textContent !== label) {
        badge.textContent = label;
        btn.setAttribute('aria-label', '통합 이벤트 인박스 · ' + label);
      }
    } else if (badge) {
      badge.remove();
      btn.setAttribute('aria-label', '통합 이벤트 인박스');
    }
    if (!hasNew || window.hubVfx?.level() === 'off' || document.hidden || !badge?.isConnected || !btn.getClientRects().length) return;
    const reduceMotion = window.hubMotion.reduced();
    const easing = getComputedStyle(btn).getPropertyValue('--ease-out').trim() || 'ease-out';
    if (!reduceMotion && bellMotion?.playState !== 'running') {
      bellMotion = window.hubMotion.icon?.(btn,'bell');
    }
    if (document.documentElement.dataset.motion !== 'off' && badgeMotion?.playState !== 'running') {
      badgeMotion = badge.animate(reduceMotion ? [{ opacity: 0.72 }, { opacity: 1 }]
        : [1, 1.15, 1].map(scale => ({ transform: `scale(${scale})` })), { duration: 180, easing });
    }
  }

  function openEventInbox(){
    const open=document.getElementById('hubEventInboxHost')?.closest('.drw-backdrop, dialog');
    if(open){(open.close||open.remove).call(open);return;}
    let filter='all',signature='';
    const drw=openDrawer({title:'통합 이벤트 인박스',width:560,focus:true,
      bodyHTML:'<div id="hubEventInboxHost"></div>',onClose:()=>{if(refreshInbox===render)refreshInbox=null;}});
    const host=$('#hubEventInboxHost',drw);
    const labels={all:'전체',reply:'응답 필요',error:'실패·확인',quota:'한도 경고'};
    function render(all=collectInboxEvents()){
      if(!host.isConnected)return;
      const next=JSON.stringify([filter,all.map(({key,title,reason,detail,dismissible})=>[key,title,reason,detail,dismissible])]);
      if(signature===next)return;
      signature=next;
      const active=document.activeElement?.closest('[data-ib-key]');
      const top=active?.getBoundingClientRect().top;
      const rows=filter==='all'?all:all.filter(ev=>ev.cat===filter);
      const clearable=rows.filter(ev=>ev.dismissible);
      const tabs=Object.entries(labels).map(([id,label])=>`<button type="button" role="tab" aria-selected="${filter===id}" tabindex="${filter===id?0:-1}" class="${filter===id?'on':''}" data-ib-f="${id}">${label} <span class="seg-cnt">${id==='all'?all.length:all.filter(ev=>ev.cat===id).length}</span></button>`).join('');
      const empty={all:'새 알림이 없습니다.',reply:'지금 답할 요청이 없습니다.',error:'확인할 전송이나 오류가 없습니다.',quota:'남은 한도 경고가 없습니다.'};
      const other=['reply','error','quota'].find(k=>k!==filter && all.some(e=>e.cat===k));
      const row=ev=>`<div class="ops-row" data-ib-key="${esc(ev.key)}">
        <button type="button" class="ops-row-main" data-ib-open>
          <strong class="ops-row-title">${esc(ev.title)}</strong>
          <span class="badge ${ev.severity==='danger'?'lim':'warn'}">${esc(ev.reason)}</span>
          ${ev.detail?`<span class="ums">${esc(ev.detail)}</span>`:''}
          <span class="ops-link">${esc(ev.link||'대화에서 확인')} ${ICO.chevRight}</span>
        </button>
        ${ev.dismissible?'<button type="button" class="ghost btn-sm" data-ib-ack>알림 지우기</button>':''}</div>`;
      replaceTabbedContent(host,`<div class="ops-stack">
        <div class="seg" role="tablist" aria-label="알림 분류" data-keyboard-tabs>${tabs}</div>
        <div class="ops-toolbar"><button type="button" class="btn-sm" data-ib-work>작업 요약</button>
          <button type="button" class="btn-sm" data-ib-push>${ICO.phone} 세션 푸시 알림</button>
          <button type="button" class="ghost btn-sm" data-ib-webhooks>웹훅 설정</button></div>
        <div class="ops-toolbar">
          <span class="ums" role="status">확인 가능 ${clearable.length} · 조치 필요 ${rows.length-clearable.length}</span>
          <button type="button" class="btn-sm" data-ib-ack-all ${clearable.length?'':'disabled'}>표시된 알림 ${clearable.length}개 지우기</button></div>
        <div class="ops-list">${rows.map(row).join('')||`<div class="empty">${empty[filter]}
          ${other?`<button type="button" data-ib-f="${other}">${labels[other]} 보기</button>`:''}</div>`}</div></div>`);
      if(active){
        const item=host.querySelector(`[data-ib-key="${CSS.escape(active.dataset.ibKey)}"]`);
        const target=item?.querySelector('[data-ib-open]')||host.querySelector('[aria-selected=true]');
        target.focus({preventScroll:true});
        if(item)host.closest('.drw-body').scrollTop+=item.getBoundingClientRect().top-top;
      }
    }
    host.onclick=async e=>{
      if(e.target.closest('[data-ib-work]')){drw.close();return openWorkSummary();}
      if(e.target.closest('[data-ib-push]')){drw.close();return openSessionPush();}
      if(e.target.closest('[data-ib-webhooks]')){drw.close();return openWebhookSettings();}
      const f=e.target.closest('[data-ib-f]');
      if(f){
        const changed=filter!==f.dataset.ibF;
        filter=f.dataset.ibF;
        render();
        if(changed)host.querySelector('.ops-stack')?.classList.add('ib-filtered');
        return host.querySelector('[aria-selected=true]').focus();
      }
      const key=e.target.closest('[data-ib-key]')?.dataset.ibKey;
      const all=collectInboxEvents();
      const ev=all.find(a=>a.key===key);
      if(ev && e.target.closest('[data-ib-open]')){
        drw.close();await ev.onOpen();syncInboxBadge();return;
      }
      const bulk=e.target.closest('[data-ib-ack-all]');
      if(!bulk&&!e.target.closest('[data-ib-ack]'))return;
      const clear=all.filter(a=>a.dismissible && (bulk ? (filter==='all'||filter===a.cat):a.key===key));
      if(bulk&&!await confirmHubMessage(`알림 ${clear.length}개를 지울까요? 승인·입력 요청을 포함한 ${all.length-clear.length}개가 남습니다. 대화와 초안은 유지됩니다.`))return;
      for(const a of clear){
        if(a.rawAttention)window.acknowledgeAttention?.(a.rawAttention);
        a.onDismiss?.();
      }
      renderSide();
      syncInboxBadge();
      render();
      if(clear.length)host.querySelector('.ops-stack')?.classList.add('ib-cleared');
    };
    refreshInbox=render;
    render();
  }

  async function openWorkSummary() {
    const drw = openDrawer({ title: '작업 요약과 결과', width: 620, focus: true, bodyHTML: `
      <div class="ops-stack work-summary">
        <div class="ops-toolbar">
          <select data-days aria-label="조회 기간">
            <option value="1">오늘</option><option value="7" selected>최근 7일</option>
            <option value="31">최근 31일</option><option value="custom">날짜 지정</option>
          </select>
          <input type="date" data-day aria-label="특정 날짜" hidden>
          <button type="button" class="btn-sm" data-reload>새로고침</button>
        </div>
        <div role="status" data-summary></div>
        <div data-repeat hidden></div>
        <div class="ops-toolbar">
          <input type="search" data-query aria-label="작업 검색" placeholder="작업 검색">
          <select data-source aria-label="작업 종류">
            <option value="">전체</option><option value="result">결과 보관함</option>
            <option value="error">실패·확인</option><option value="schedules">스케줄</option>
            <option value="apps">앱</option><option value="projects">프로젝트</option>
            <option value="sessions">최근 대화</option><option value="recent">고정 산출물</option>
          </select>
        </div>
        <div class="ops-list" data-timeline></div>
      </div>` });
    const host = drw?.querySelector('.work-summary');
    if (!host) return;
    const el = key => host.querySelector('[data-' + key + ']');
    const status = el('summary'), timeline = el('timeline');
    const dayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const earliest=new Date();
    earliest.setDate(earliest.getDate()-30);
    el('day').min=dayKey(earliest);
    el('day').max=dayKey(new Date());
    let data, limit = 40;
    function paint() {
      if (!data) return;
      const day = el('days').value==='custom'?el('day').value:'';
      if(el('days').value==='custom' && (!day || !el('day').validity.valid)){
        status.textContent='최근 31일 중 날짜를 선택하세요.'; timeline.replaceChildren();return;
      }
      const start = day ? new Date(day + 'T00:00:00') : new Date();
      start.setHours(0,0,0,0);
      if (!day) start.setDate(start.getDate() + 1 - Number(el('days').value));
      const end = new Date(start);
      end.setDate(end.getDate() + (day ? 1 : Number(el('days').value)));
      const range = data.rows.filter(r=>r.at>=start && r.at<end);
      const runs=new Map();
      for(const r of range)if(r.kind==='schedules' && r.sessionId){
        if(!runs.has(r.sessionId))runs.set(r.sessionId,[]);
        runs.get(r.sessionId).push(r);
      }
      const linked=new Map();
      const rows=range.filter(r=>{
        if(r.kind!=='sessions' || el('source').value==='sessions')return true;
        const run=runs.get(r.id)?.find(s=>s.startedAt && r.at>=s.startedAt && r.at<=s.at);
        if(run)linked.set(run,r);
        return !run;
      });
      const failed = r => ['error','failed','interrupted','timed_out','timeout','uncertain','missing','unavailable'].includes(r.state)
        || ['fail','unknown'].includes(r.check);
      const filter = el('source').value, q = el('query').value.trim().toLowerCase();
      const shown = rows.filter(r => (!filter || r.kind === filter || filter === 'result' && r.result
        || filter === 'error' && failed(r)) && [r.title,r.action,r.agent,r.version,linked.get(r)?.title].some(v=>String(v||'').toLowerCase().includes(q)));
      const stamp=d=>d.toLocaleDateString(uiLocale(),{month:'short',day:'numeric'});
      const last=new Date(end-1);
      const done=shown.filter(r=>['succeeded','ok','done'].includes(r.state)&&!failed(r)).length;
      status.textContent=`${stamp(start)}${dayKey(last)===dayKey(start)?'':' – '+stamp(last)} · ${shown.length}건 · 실행 성공 ${done} · 실패·확인 ${shown.filter(failed).length} · 결과 ${shown.filter(r=>r.result).length}`
        +(data.limited?' · 최근 500건 기준':'')+(data.legacy?' · 서버 업데이트 전에는 일정별 최근 실행만 표시합니다.':data.local?'':' · 원격에서는 스케줄 이력만 표시');
      timeline.innerHTML = shown.slice(0,limit).map((r,i)=>workRow(r,i,failed(r),linked.get(r))).join('')
        || '<div class="empty">해당 기간에 표시할 기록이 없습니다.</div>';
      if (shown.length>limit) timeline.insertAdjacentHTML('beforeend','<button type="button" data-more>더 보기</button>');
      timeline.onclick = async event => {
        if (event.target.closest('[data-more]')) { limit+=40; paint(); return; }
        const link=event.target.closest('[data-work-session]');
        if(link){drw.close();return select({kind:'recent',id:link.dataset.workSession},'chat');}
        const row = event.target.closest('[data-work]');
        if (!row) return;
        const {kind,id,task,version,pinId} = shown[Number(row.dataset.work)];
        if(kind==='recent' && pinId){
          if(row.disabled)return;
          row.disabled=true;
          row.setAttribute('aria-busy','true');
          try {
            const result=await api('/api/artifacts?'+new URLSearchParams({session:id,details:'1',fresh:'1'}),{requireOk:true});
            if(!row.isConnected)return;
            const item=result.items.find(it=>it.pinId===pinId);
            if(item){
              drw.close();
              return await openArtifact(id,item,artUrl(id,item.path),{kind:'recent',id});
            }
            const lost=result.missing?.find(it=>it.pinId===pinId);
            if(!lost){toast('고정 내역이 변경됐습니다.');return load();}
            drw.close();
            return addArtifactDialog(id,()=>select({kind:'recent',id},'files'),'',{termId:'',replacePin:pinId,find:lost.name});
          }catch{toast('산출물을 불러오지 못했습니다. 연결을 확인하세요.');}
          finally{row.disabled=false;row.removeAttribute('aria-busy');}
          return;
        }
        drw.close();
        if (kind==='sessions') return select({kind:'recent',id}, 'chat');
        select({kind,id,task,version}, kind==='recent' ? 'files' : '');
      };
    }
    async function load() {
      el('reload').disabled = true;
      status.textContent = '작업 기록을 불러오는 중…';
      try {
        const result = await api('/api/work-summary',{requireOk:true,signal:AbortSignal.timeout(10000)}).catch(async error => {
          if (error.status !== 404) throw error;
          const {items} = await scheduleRequest('',{signal:AbortSignal.timeout(10000)});
          return {legacy:true,rows:items.filter(s=>s.lastRun).map(({id,name,lastRun:r})=>({
            id,title:name,kind:'schedules',at:Date.parse(r.finishedAt || r.createdAt),run:r.id,
            result:r.hasAppOutput,state:r.status,check:r.verificationStatus,
          }))};
        });
        if (!host.isConnected) return;
        if (!Array.isArray(result.rows)) throw Error();
        if (result.local) {
          for (const s of visibleRecentSessions()) {
            if (s.auto || s.projectId || !s.sessionId || !s.mtime) continue;
            result.rows.push({kind:'sessions',id:s.sessionId,agent:s.agent,title:sessionLabel(s),
              at:s.mtime,state:'updated'});
          }
        }
        result.rows.sort((a,b) => b.at-a.at);
        data = result;
        showRepeats(el('repeat'), data.suggestions, drw);
        paint();
      } catch {
        status.textContent = '작업 기록을 불러오지 못했습니다. 서버 연결과 업데이트 상태를 확인하세요.';
      } finally { el('reload').disabled = false; }
    }
    el('reload').onclick=load;
    host.oninput = event => {
      if(event.target===el('days')){
        el('day').hidden=el('days').value!=='custom';
        if(!el('day').hidden){
          if(!el('day').value)el('day').value=dayKey(new Date());
          el('day').focus();
          try{el('day').showPicker?.();}catch{}
        }
      }
      limit=40;
      paint();
    };
    await load();
  }

  function workRow(r,i,failed,session) {
    const stateLabel = { succeeded:'실행 성공', ok:'실행 성공', done:'응답 완료', failed:'실패', timeout:'시간 초과',
      timed_out:'시간 초과', error:'실패', interrupted:'중단', skipped:'건너뜀', cancelled:'취소', running:'실행 중',
      queued:'대기 중', starting:'시작 중', uncertain:'확인 필요', waiting:'입력 대기', pinned:'고정 산출물',
      missing:'파일 없음 · 다시 연결', unavailable:'경로 확인 필요',
      projectUpdated:'프로젝트 변경', versionCreated:'버전 생성',
      record:'실행 기록', exited:'종료', started:'시작 요청', updated:'최근 대화', deployed:'배포 확인' }[r.state] || '확인 필요';
    const check = {pass:'검증 통과', fail:'검증 실패', unknown:'검증 확인 필요'}[r.check];
    const kind = { schedules:'스케줄', apps:'앱', projects:'프로젝트', recent:'산출물', sessions:'세션' }[r.kind];
    const label = [kind, r.agent, stateLabel, check, new Date(r.at).toLocaleString(uiLocale())].filter(Boolean).join(' · ');
    const result = r.kind==='schedules' && r.result
      ? `<a class="btn-sm" href="${esc(hubAuthUrl(`/api/schedules/${encodeURIComponent(r.id)}/runs/${encodeURIComponent(r.run)}/result`))}" target="_blank" rel="noopener noreferrer">결과 열기</a>` : '';
    return `<div class="ops-row">
      <button type="button" class="ops-row-main" data-work="${i}">
        <strong>${esc([r.title,r.action].filter(Boolean).join(' · '))}</strong>
        <span class="ums${failed?' err':''}">${esc(label)}</span>
      </button>${session?`<button class="btn-sm" data-work-session="${esc(session.id)}">${esc(session.title)} · 대화</button>`:''}${result}</div>`;
  }

  function showRepeats(host, suggestions, drawer) {
    host.hidden = !suggestions?.length;
    if (host.hidden) return;
    host.innerHTML = `<details><summary>반복 작업 예약 제안 · ${suggestions.length}</summary>
      <p class="ums">최근 31일간 3회 이상 성공한 앱입니다. 실행 시각과 기본값을 확인한 후 저장하세요.</p>
      ${suggestions.map((s,i)=>`<div class="ops-row"><span>${esc(s.title)} · ${esc(s.action)} (${s.count})</span>
        <button type="button" class="btn-sm" data-suggest="${i}">예약 설정</button></div>`).join('')}</details>`;
    host.onclick = async event => {
      const button = event.target.closest('[data-suggest]');
      if (!button) return;
      const s = suggestions[Number(button.dataset.suggest)];
      button.disabled = true;
      try {
        const [schedule, { projects }] = await Promise.all([scheduleRequest(),api('/api/projects',{requireOk:true})]);
        if (!button.isConnected) return;
        const {apps,cli,activateOnSave} = schedule.capabilities;
        if (!apps?.some(a=>a.id===s.appId && a.actions.some(x=>x.id===s.actionId))) throw Error('예약할 수 있는 실행 동작이 없습니다.');
        drawer.close();
        openScheduleForm({ projects, apps, capabilities:cli, support:schedule.capabilities, schedules:schedule.items, activateOnSave, defaults:{
          name:(s.title + ' · ' + s.action).slice(0,120), target:{appId:s.appId, actionId:s.actionId},
          trigger:{kind:'cron',expression:`${s.minute} ${s.hour} * * *`,timeZone:s.timeZone}
        } });
      } catch(e) { toast(e.message,5000,'danger'); }
      finally { button.disabled = false; }
    };
  }

  async function readComparisonLines({id,startedAt,sessionId}, lines, signal) {
    const query = new URLSearchParams({id,lines});
    if (startedAt) query.set('expectedStartedAt', startedAt);
    if (sessionId) query.set('expectedSessionId', sessionId);
    const data = await api('/api/term/read?' + query, {requireOk:true,signal});
    if (!data?.ok || !Array.isArray(data.lines)) throw Error('터미널 조회 실패');
    if (String(data.id)!==String(id) || (startedAt && data.startedAt!==startedAt) ||
        (sessionId && data.sessionId && data.sessionId!==sessionId)) {
      throw Object.assign(Error('연결된 세션이 변경되었습니다.'),{status:409});
    }
    return data.lines;
  }

  function comparisonPlan(t, text) {
    if(sideAttentionReason(t) || t.startupHandling || t.startupBlock==='hooks-running')return 'hold';
    if(termStatusMeta(t).state!=='busy' && !t.queuedChatCount)return 'send';
    return t.agent==='codex' && !text.trim().startsWith('/')?'queue':'hold';
  }
  async function sendComparison(t, text) {
    const mode=comparisonPlan(t,text);
    if(mode==='hold')return {retry:true,summary:'보류',message:'전송 보류 · 현재 응답이나 실행을 확인하세요.'};
    try {
      const r=await sendTerminalAction('/api/term/send',{
        id:t.id, expectedStartedAt:t.startedAt, expectedSessionId:t.sessionId || undefined,
        text, submit:true, waitForReady:true, queueIfBusy:t.agent==='codex', defer:mode==='queue',
      });
      return {accepted:true,message:r.queued?'대기열 등록':'전달 완료'};
    } catch(err) {
      if(err.delivery!=='not-sent')return {uncertain:true,summary:'미확정',message:'전달 미확정 · 재전송 전에 대화를 확인하세요.'};
      return {retry:true,summary:'미전송',message:err.message+' · 전송 실패'};
    }
  }

  function openShortcutsModal() {
    const current = state.sel.kind === 'term';
    const terms = sortTermsByState(state.terms.filter(t => t.exited === null));
    const shown = [...document.querySelectorAll('#view [data-dock-pane]:not([hidden])')].map(el => el.dataset.dockPane);
    const preview = !!document.querySelector('[data-pv-side="preview"].on');
    const mobile = matchMedia('(max-width:760px)').matches;
    const active = current && PRESETS.find(p => p.panes && p.preview === preview && shown.length === p.panes.length && shown.every(id => p.panes.includes(id)));
    const SC=window.HUB_SHORTCUTS;
    const shortcuts = (SC?.list?.()||[]).filter(x=>x.chord).map(x=>[x.chord.replace(/\+/g,' + '),x.label+(x.desc?' · '+x.desc:'')]);
    const drw = openDrawer({
      title: '단축키 & 레이아웃 프리셋',
      width: 520,
      bodyHTML: `<div class="ops-stack">
        <div class="pg-card">
          <h3>워크스페이스 레이아웃 프리셋</h3>
          ${current ? '' : terms.length ? `<label class="ops-target">적용할 터미널<select data-preset-term><option value="">터미널 선택</option>${terms.map(t => `<option value="${esc(t.id)}">${esc(termLabel(t))}</option>`).join('')}</select></label>` : '<p class="ums">터미널을 열면 코딩·리뷰·집중 모드를 적용할 수 있습니다.</p>'}
          <div class="ops-preset-grid">
            ${PRESETS.map((p) => `<button type="button" class="ops-preset-btn" data-ops-preset="${esc(p.id)}"${!current && !terms.length && !p.action ? ' disabled' : ''}${active === p ? ' aria-current="true"' : ''}>
              <strong><i class="ops-scheme" aria-hidden="true"></i>${esc(p.label)} ${active === p ? '<span class="badge ok">현재</span>' : ''}</strong>
              <span class="ums">${mobile && p.id === 'coding' ? '채팅에서 터미널로 전환하며 작업합니다.' : mobile && p.id === 'review' ? '채팅 위에 산출물 미리보기를 엽니다.' : esc(p.desc)}</span>
            </button>`).join('')}
          </div>
        </div>
        <div class="pg-card">
          <h3>키보드 단축키 <button type="button" class="btn-sm" data-sc-customize>단축키 변경</button></h3>
          <div class="ops-kbd-list">
            ${shortcuts.map(([k, desc]) => `<div class="ops-kbd-row"><kbd class="snav-kbd">${esc(k)}</kbd><span>${esc(desc)}</span></div>`).join('')}
          </div>
        </div>
      </div>`,
    });
    drw?.addEventListener('click', (e) => {
      if (e.target.closest('[data-sc-customize]')) { drw.close(); return SC?.openModal?.(); }
      const btn = e.target.closest('[data-ops-preset]');
      if (!btn) return;
      const target = drw.querySelector('[data-preset-term]');
      if (target) {
        if (!target.value) { target.focus(); return toast('레이아웃을 적용할 터미널을 선택하세요.'); }
        const id = target.value;
        if (!state.terms.some(t => String(t.id) === id && t.exited === null)) return toast('종료된 터미널입니다.');
        drw.close();
        return applyLayoutPreset(btn.dataset.opsPreset, {kind: 'term', id});
      }
      drw.close();
      applyLayoutPreset(btn.dataset.opsPreset);
    });
  }

  // Global keyboard bindings (central registry: shortcuts.js)
  window.HUB_SHORTCUTS?.register?.('eventInbox', openEventInbox);
  window.HUB_SHORTCUTS?.register?.('shortcutsModal', openShortcutsModal);

  async function openCHBookWeb({config,onSave}={}){
    const gen=viewGen;
    let cfg=config;
    if(!cfg){
      try{cfg=await api('/api/chbook/config',{requireOk:true,signal:AbortSignal.timeout(9000)});}
      catch{return toast('CHBook 설정을 불러오지 못했습니다.',4500,'danger');}
      if(gen!==viewGen)return;
      if(cfg.displayName?.trim()&&cfg.launchUrl)return select({kind:'chbook'});
    }
    const d=openDrawer({
      title:'CHBook 접속 명칭 설정',width:420,focus:true,
      bodyHTML:`<form id="chbQuickForm" class="ops-stack">
        <p>외부 CHBook에 접속 명칭과 PC·환경 정보가 등록됩니다.</p>
        <label>접속 명칭 (필수)<input id="chbQuickName" required maxlength="40" placeholder="예: 재근" value="${esc(cfg.displayName||'')}"></label>
        <output></output><span role="status"></span>
        <div class="ops-toolbar"><button type="button" data-drw-close>취소</button>
          <button type="submit" class="primary">저장 후 바로 열기</button></div>
      </form>`});
    const form=$('form',d),input=$('#chbQuickName',d),save=$('[type=submit]',form),info=$('[role=status]',form);
    input.oninput=()=>{
      const name=input.value.trim();
      save.disabled=!name;
      $('output',form).textContent=name?`게시판 표시 · ${name} / ${name} (bot)`:'';
    };
    input.oninput();
    input.focus();
    form.onsubmit=async ev=>{
      ev.preventDefault();
      if(save.disabled)return;
      save.disabled=input.disabled=true;
      info.textContent='저장 중…';
      try{
        const saved=await api('/api/chbook/config',{method:'POST',requireOk:true,body:{displayName:input.value.trim()}});
        window.HUB_ADDONS?.setChbook?.(saved);
        if(!d.isConnected)return;
        if(saved.syncError||!saved.launchUrl){
          info.textContent='PC에 저장했습니다. 외부 연결을 확인한 뒤 다시 시도하세요.';
          save.textContent='다시 시도';
          return;
        }
        d.close();
        if(gen===viewGen)onSave?onSave():select({kind:'chbook'});
      }catch{info.textContent='저장 결과를 확인하지 못했습니다. 연결을 확인하세요.';}
      finally{save.disabled=input.disabled=false;}
    };
  }

  function enableChatResize(panel,wrap,sync) {
    const grip=panel.querySelector('.df-size');
    const key='dots.float.size';
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    const size=(w,h)=>{
      panel.style.width=clamp(w,340,innerWidth-16)+'px';
      panel.style.height=clamp(h,360,innerHeight-16)+'px';
      sync();
    };
    function save(){
      try{localStorage.setItem(key,JSON.stringify([panel.style.width,panel.style.height].map(parseFloat)))}catch{}
    }
    function reset(){
      panel.style.width=panel.style.height='';
      try{localStorage.removeItem(key)}catch{}
      sync();
    }
    try{
      const dims=JSON.parse(localStorage.getItem(key));
      if(Array.isArray(dims)&&dims.length===2&&dims.every(Number.isFinite))size(...dims);
    }catch{}
    const axes=()=>[wrap.classList.contains('df-left')?1:-1,wrap.classList.contains('df-top')?1:-1];
    grip.onpointerdown=e=>{
      if(e.button!==0)return;
      const [x,y]=axes();
      const {width,height}=panel.getBoundingClientRect();
      grip.setPointerCapture(e.pointerId);
      grip.onpointermove=m=>size(width+x*(m.clientX-e.clientX),height+y*(m.clientY-e.clientY));
      grip.onlostpointercapture=()=>{grip.onpointermove=null;save()};
    };
    grip.onkeydown=e=>{
      const [x,y]=axes();
      const step=e.shiftKey?48:16;
      const dx={ArrowLeft:-x,ArrowRight:x}[e.key]||0;
      const dy={ArrowUp:-y,ArrowDown:y}[e.key]||0;
      if(!dx&&!dy)return;
      e.preventDefault();
      size(panel.offsetWidth+dx*step,panel.offsetHeight+dy*step);
      save();
    };
    grip.onclick=e=>{if(e.detail===0)reset()};
    grip.ondblclick=reset;
  }

  function mountDotsFloat() {
    if (window.__dotsFloatMounted || document.getElementById('dotsFloat') || localStorage.getItem('dots.float') === 'off') return;
    window.__dotsFloatMounted = true;
    Promise.all([api('/api/dots/status').catch(()=>null),api('/api/apps').catch(()=>null)]).then(([st,apps]) => {
      const relay = apps?.apps?.some(a=>a.aiRelay||a.id==='ai-relay');
      const cliReady = !!st?.steps?.[1]?.done;
      const hasAuth = Array.isArray(st?.accounts) && st.accounts.some((a) => a.hasAuth);
      if (!relay && (!cliReady || !hasAuth)) return;
      if (localStorage.getItem('dots.float') === 'off') return;
      if (document.getElementById('dotsFloat')) return;
      const css = document.createElement('style');
      css.textContent = '#dotsFloat{position:fixed;right:18px;bottom:76px;z-index:60;font-family:inherit}'
        + '#dotsFloat .df-fab{width:48px;height:48px;border-radius:50%;border:1px solid var(--line,#444);background:var(--panel,#17181c);color:var(--accent,#6c8cff);box-shadow:0 8px 24px rgba(0,0,0,.3);cursor:grab;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;touch-action:none;user-select:none}'
        + '#dotsFloat .df-fab:hover{border-color:var(--accent,#6c8cff)}'
        + '#dotsFloat .df-panel{position:absolute;right:0;bottom:58px;width:min(440px,calc(100vw - 24px));height:min(600px,calc(100vh - 110px));display:flex;flex-direction:column;background:var(--panel,#17181c);border:1px solid var(--line-strong,#444);border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,.38);overflow:hidden;transition:width .18s ease}'
        + '#dotsFloat.df-expanded .df-panel{width:min(740px,calc(100vw - 260px))}'
        + '@media (max-width:960px){#dotsFloat.df-expanded .df-panel{width:calc(100vw - 24px)}}'
        + '@media (max-width:640px){#dotsFloat{right:12px;bottom:78px}#dotsFloat .df-fab{width:44px;height:44px;font-size:12px}#dotsFloat .df-panel,#dotsFloat.df-expanded .df-panel{position:fixed;left:8px!important;right:8px!important;top:56px!important;bottom:72px!important;width:auto!important;height:auto!important}}'
        + '@media (max-width:760px){body.dots-float-open .pkf-fab,body.dots-float-open #dotsFloat .df-fab{opacity:0!important;pointer-events:none!important}#dotsFloat .df-panel{z-index:68}}'
        + '#dotsFloat.df-left .df-panel{right:auto;left:0}#dotsFloat.df-top .df-panel{bottom:auto;top:58px}'
        + '#dotsFloat .df-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line,#333);font-size:13px}'
        + '#dotsFloat iframe{flex:1;min-height:0;width:100%;border:0;background:var(--bg)}'
        + '#dotsFloat [hidden]{display:none!important}#dotsFloat .df-hd{flex-wrap:wrap}'
        + '#dotsFloat [aria-pressed=true]{color:var(--accent);background:var(--surface);border-color:var(--accent)}'
        + '#dotsFloat .df-hd button{white-space:nowrap}#dotsFloat .df-hd [role=group]{display:flex;flex-wrap:wrap;min-width:0;gap:4px}'
        + '#dotsFloat .df-panel{max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);transition:none}'
        + '#dotsFloat .df-size{position:absolute;z-index:2;top:0;left:0;width:22px;height:22px;min-height:0;min-width:0;border:0;background:transparent;padding:0;cursor:nwse-resize;touch-action:none;color:var(--muted)}'
        + '#dotsFloat .df-size:hover,#dotsFloat .df-size:focus-visible{color:var(--accent);outline-offset:-3px}'
        + '#dotsFloat.df-left .df-size{left:auto;right:0;transform:scaleX(-1);cursor:nesw-resize}'
        + '#dotsFloat.df-top .df-size{top:auto;bottom:0;transform:scaleY(-1);cursor:nesw-resize}'
        + '#dotsFloat.df-left.df-top .df-size{transform:scale(-1);cursor:nwse-resize}'
        + '#dotsFloat .df-hd{padding-inline:20px}@media(max-width:640px){#dotsFloat .df-size{display:none}#dotsFloat .df-hd{padding-inline:8px}}';
      css.textContent += '#aiChatDock{flex:none;display:flex;align-items:center;justify-content:center;width:38px;height:38px;min-height:38px;padding:0;border:1px solid transparent;border-radius:var(--radius-md);font-size:13px;font-weight:750;color:var(--muted);background:transparent;touch-action:none;cursor:grab}'
        + '#aiChatDock[aria-expanded=true],#aiChatDock:hover{color:var(--accent);background:var(--control-hover)}'
        + '.side-hd.df-tight:has(#aiChatDock){padding-inline:6px;gap:2px}.side-hd.df-tight:has(#aiChatDock) .brand-mark{display:none}'
        + '.side-hd.df-tight:has(#aiChatDock) .brand-name{font-size:12.5px}.side-hd.df-tight:has(#aiChatDock) .brand{padding-inline:2px}'
        + '@media(max-width:760px){#aiChatDock{height:40px;width:40px}}';
      document.head.appendChild(css);
      const wrap = document.createElement('div');
      wrap.id = 'dotsFloat';
      wrap.innerHTML = `<div class="df-panel" hidden>
        <button type="button" class="df-size" aria-label="창 크기 조절. 방향키로 조절, Enter로 초기화" title="드래그로 크기 조절 · 두 번 클릭하면 기본 크기"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 11L11 3M3 16L16 3" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
        <div class="df-hd"><div role="group" aria-label="AI 대화">
          <button class="ghost btn-sm" data-pane="dot">Dot</button>
          <button class="ghost btn-sm" data-pane="muse" ${relay?'':'hidden'}>Muse</button>
          <button class="ghost btn-sm" data-pane="pickle" ${relay&&window.pickleChat?'':'hidden'}>피클</button>
          <button class="ghost btn-sm" data-pane="duet" hidden title="Claude Duet">Duet</button>
          <button class="ghost btn-sm" data-pane="grok" hidden>Grok Bot</button>
          <button class="ghost btn-sm" data-pane="bird" hidden title="네이버 버드">버드</button>
          <button class="ghost btn-sm" data-pane="integrated" ${relay?'':'hidden'} title="통합 AI 사용">통합</button>
          <button class="ghost btn-sm" data-pane="settings" ${relay?'':'hidden'} title="대화 및 원격 연결 설정">설정</button>
        </div><div class="row" style="gap:4px"><button type="button" class="ghost btn-sm" data-df-full="1" title="전체 화면" aria-label="전체 화면">${window.UI_ICO.external}</button><button type="button" class="ghost btn-sm" data-df-close="1" aria-label="닫기" title="닫기">${window.UI_ICO.close}</button></div></div>
        <iframe title="Dots" data-df-frame="1"></iframe>
      </div>
      <button type="button" class="df-fab" aria-label="${relay?'AI 대화':'Dot'} 열기" title="빠른 대화 · 드래그로 위치 변경">${window.UI_ICO.assistant}</button>`;
      document.body.appendChild(wrap);
      const fab = wrap.querySelector('.df-fab');
      const panel = wrap.querySelector('.df-panel');
      const frame = wrap.querySelector('[data-df-frame]');
      const postSideToFrame = () => {
        try {
          const side = wrap.classList.contains('df-left') ? 'right' : 'left';
          frame.contentWindow?.postMessage({ type: 'dots:float-side', side }, location.origin);
        } catch {}
      };
      let docked=relay&&localStorage.getItem('dots.float.detached')!=='1';
      const header=panel.querySelector('.df-hd');
      const positionKey='dots.float.panel';
      let position;
      try {
        const saved=JSON.parse(localStorage.getItem(positionKey));
        if(Number.isFinite(saved?.x)&&Number.isFinite(saved?.y))position=saved;
      }catch{}
      const syncPanelDir = () => {
        if(panel.hidden)return;
        const free=position && innerWidth>640;
        panel.classList.toggle('df-free',!!free);
        if(free){
          panel.style.translate='';
          const x=Math.max(8,Math.min(position.x,innerWidth-panel.offsetWidth-8));
          const y=Math.max(8,Math.min(position.y,innerHeight-panel.offsetHeight-8));
          panel.style.setProperty('--df-x',x+'px');
          panel.style.setProperty('--df-y',y+'px');
          wrap.classList.add('df-left','df-top');
          postSideToFrame();
          return;
        }
        const pinned=fab.parentElement!==wrap;
        const r = (pinned?fab:wrap).getBoundingClientRect();
        if(pinned){
          wrap.style.left=Math.max(8,r.left)+'px';
          wrap.style.top=Math.max(0,r.bottom-50)+'px';
          wrap.style.bottom=wrap.style.right='auto';
        }
        wrap.classList.toggle('df-left', r.left + r.width / 2 < window.innerWidth / 2);
        wrap.classList.toggle('df-top', r.top + r.height / 2 < window.innerHeight / 2);
        if (!panel.hidden) {
          panel.style.translate = '';
          if (innerWidth > 640) {
            const box = panel.getBoundingClientRect();
            let dx = Math.max(8-box.left, Math.min(0, innerWidth-8-box.right));
            const dy = Math.max(8-box.top, Math.min(0, innerHeight-8-box.bottom));
            if(dy && r.right+box.width+16<=innerWidth) dx=r.right+8-box.left;
            else if(dy && r.left>=box.width+16) dx=r.left-8-box.right;
            panel.style.translate = dx+'px '+dy+'px';
          }
        }
        postSideToFrame();
      };
      const resetPanel=()=>{
        position=null;
        try{localStorage.removeItem(positionKey)}catch{}
        syncPanelDir();
      };
      header.title='끌어서 창 이동 · 빈 곳을 두 번 누르면 원래 위치';
      header.ondblclick=e=>{if(!e.target.closest('button')&&innerWidth>640)resetPanel()};
      header.onpointerdown=e=>{
        if(innerWidth<=640||e.button!==0||!e.isPrimary||e.target.closest('button'))return;
        const {left,top}=panel.getBoundingClientRect();
        const original=position;
        header.setPointerCapture(e.pointerId);
        header.onpointermove=m=>{
          if(m.pointerId!==e.pointerId)return;
          const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
          if(position===original&&Math.hypot(dx,dy)<4)return;
          position={x:left+dx,y:top+dy};
          syncPanelDir();
        };
        header.onpointercancel=()=>{position=original;syncPanelDir()};
        header.onlostpointercapture=()=>{
          header.onpointermove=header.onpointercancel=null;
          if(position===original)return;
          const {x,y}=panel.getBoundingClientRect();
          position={x,y};
          try{localStorage.setItem(positionKey,JSON.stringify(position))}catch{}
        };
      };
      enableChatResize(panel,wrap,syncPanelDir);
      new ResizeObserver(syncPanelDir).observe(panel);
      frame.addEventListener('load', postSideToFrame);
      let expanded=false, current='dot';
      const unified=relay && !!window.pickleChat;
      if(unified) document.body.classList.add('unified-assistant');
      const pickleBadge=unified && document.querySelector('#pkFloat .pkf-n');
      const badge=document.createElement('span');
      badge.className='pkf-n';
      fab.append(badge);
      const unreadKey='hub.assistant.unread.';
      const label=fab.getAttribute('aria-label');
      function renderAlerts(){
        let total=0;
        for(const tab of panel.querySelectorAll('[data-pane]:not([hidden])')){
          const name=tab.dataset.pane;
          const count=name==='pickle'
            ? (pickleBadge && !pickleBadge.hidden && localStorage.getItem('pickle.float')!=='off' ? parseInt(pickleBadge.textContent,10)||0 : 0)
            : Number(localStorage.getItem(unreadKey+name)==='1');
          tab.toggleAttribute('data-unread',count>0);
          total+=count;
        }
        badge.hidden=!total;
        badge.textContent=total>99?'99+':String(total);
        fab.setAttribute('aria-label',total?label+' · 미확인 알림 '+badge.textContent:label);
      }
      window.assistantUnread=(name,unread)=>{
        if(name!=='dot'&&name!=='muse')return;
        const arrived=unread && localStorage.getItem(unreadKey+name)!=='1';
        if(unread)localStorage.setItem(unreadKey+name,'1');
        else localStorage.removeItem(unreadKey+name);
        renderAlerts();
        if(arrived && state.notifyEnabled){
          const text=(name==='dot'?'Dot':'Muse')+'에 새 답변이 있습니다.';
          if(desktopInvoke)void window.notifyAttention?.(text);
          else if(window.Notification?.permission==='granted'){
            try{
              const n=new Notification('AI 비서',{body:text,tag:'assistant-'+name});
              n.onclick=()=>{window.focus();window.openRelayFloat(name);n.close();};
            }catch{}
          }
        }
      };
      if(pickleBadge)new MutationObserver(renderAlerts).observe(pickleBadge,{attributeFilter:['hidden'],childList:true});
      window.addEventListener('storage',e=>{if(!e.key||e.key.startsWith(unreadKey)||e.key==='pickle.float')renderAlerts()});
      const paneButtons=[...panel.querySelectorAll('[data-pane]')];
      const visiblePane=name=>paneButtons.some(b=>!b.hidden&&b.dataset.pane===name);
      function syncAssistantTabs(){
        for(const b of paneButtons){
          const name=b.dataset.pane;
          if(['duet','grok','bird'].includes(name))b.hidden=!relay||localStorage.getItem('relay.tabs.'+name)!=='1';
        }
        renderAlerts();
      }
      syncAssistantTabs();
      const last=localStorage.getItem('dots.float.pane');
      if(relay&&last!=='settings'&&visiblePane(last))current=last;
      window.addEventListener('message', (ev) => {
        if (ev.origin !== location.origin || ev.source !== frame.contentWindow) return;
        if (ev.data?.type === 'dots:insights-toggle') {
          expanded=!relay && !!ev.data.open;
          wrap.classList.toggle('df-expanded', current==='dot' && expanded);
        }
      });
      const applyPos = (x, y) => {
        const cx = Math.max(8, Math.min(window.innerWidth - 56, x));
        const cy = Math.max(8, Math.min(window.innerHeight - 56, y));
        wrap.style.left = `${cx}px`;
        wrap.style.top = `${cy}px`;
        wrap.style.right = 'auto';
        wrap.style.bottom = 'auto';
        syncPanelDir();
      };
      const heading=document.querySelector('.side-hd');
      const fitHeading=()=>{
        if (heading) heading.classList.toggle('df-tight',heading.offsetWidth<310);
      };
      const placeButton=()=>{
        const mobile=hubNarrow.matches;
        const anchor=document.getElementById(mobile?'mBtnNew':'btnSideNew');
        const pin=docked&&anchor&&(mobile||!document.body.classList.contains('side-collapsed'));
        if(pin){
          const brand=document.getElementById(mobile?'mBrandHome':'brandHome');
          if(brand){if(brand.nextElementSibling!==fab)brand.after(fab)}
          else if(anchor.previousElementSibling!==fab)anchor.before(fab);
          fab.id='aiChatDock';
          fab.title='AI 대화 · 드래그해 분리';
        }else{
          if(fab.parentElement!==wrap)wrap.append(fab);
          fab.removeAttribute('id');
          fab.title='빠른 대화 · 상단으로 끌어 도킹';
          wrap.style.left=wrap.style.top=wrap.style.bottom=wrap.style.right='';
          try{
            const saved=JSON.parse(localStorage.getItem('dots.float.pos'));
            if(!docked&&Number.isFinite(saved?.x)&&Number.isFinite(saved?.y))applyPos(saved.x,saved.y);
          }catch{}
        }
        fitHeading();
        syncPanelDir();
      };
      placeButton();
      hubNarrow.addEventListener('change',placeButton);
      window.addEventListener('resize',()=>{
        if(fab.parentElement===wrap)placeButton();
        else syncPanelDir();
      });
      let collapsed=document.body.classList.contains('side-collapsed');
      new MutationObserver(()=>{
        const next=document.body.classList.contains('side-collapsed');
        if(collapsed!==next){collapsed=next;placeButton()}
      }).observe(document.body,{attributes:true,attributeFilter:['class']});
      // Padding changes resize the heading itself. Observe the stable sidebar
      // and apply layout changes outside the observer's delivery cycle.
      let layoutFrame=0;
      if(heading?.parentElement)new ResizeObserver(()=>{
        if (layoutFrame) return;
        layoutFrame=requestAnimationFrame(()=>{
          layoutFrame=0;
          if (!heading.isConnected) return;
          fitHeading();
          syncPanelDir();
        });
      }).observe(heading.parentElement);
      const panes={dot:frame};
      if(window.HUB_NATIVE_WEB_APPS && hasAuth && state.notifyEnabled && !window.HUB_RELAY)
        frame.src=hubAuthUrl('/api/dots/app?float=1');
      let detail;
      const clearDetail=()=>{
        detail?.remove();
        detail=null;
      };
      const localRelay=window.HUB_NATIVE_WEB_APPS&&!window.HUB_RELAY&&!hubRelayPrefix&&
        ['127.0.0.1:7777','localhost:7777'].includes(location.host);
      const switchPane = (name,id) => {
        clearDetail();
        current = relay && visiblePane(name) ? name : 'dot';
        if(localRelay && current==='pickle'){
          if(window.pickleChat?.mountQuick) panes.pickle=window.pickleChat.mountQuick(panel,id);
          else current='dot';
        }
        if(relay && current!=='settings'){
          try {localStorage.setItem('dots.float.pane',current)} catch {}
        }
        const direct=localRelay&&['muse','settings'].includes(current);
        const base=direct?'http://127.0.0.1:4792':hubWebAppBase('ai-relay');
        if (!panes[current]) {
          const child=document.createElement('iframe');
          child.title={duet:'Claude Duet',grok:'Grok Bot',bird:'네이버 버드'}[current]||(current==='integrated'?'통합 AI 사용':current==='muse'?'Muse':current==='pickle'?'피클':'AI 대화 설정');
          panes[current]=panel.appendChild(child);
        }
        const target=panes[current];
        if(direct)target.referrerPolicy='no-referrer';
        if(target.tagName==='IFRAME'&&!target.hasAttribute('src')) target.src={
          dot: hubAuthUrl('/api/dots/app?float=1'),
          muse:base+'/muse/',
          duet:base+'/?duet&compact=1',
          grok:base+'/?grok&compact=1',
          bird:base+'/?bird&compact=1',
          integrated:base+'/?integrated&compact=1',
          pickle:base+'/?pickle&compact=1',
          settings:base+'/?settings&compact=1'
        }[current];
        for(const el of Object.values(panes)) el.hidden=el!==target;
        if(!direct&&['settings','pickle','integrated','duet','grok','bird'].includes(current))target.contentWindow?.postMessage({type:'relay:'+current+'-visible'},location.origin);
        for(const btn of panel.querySelectorAll('[data-pane]')) btn.setAttribute('aria-pressed',String(btn.dataset.pane===current));
        wrap.classList.toggle('df-expanded',current==='dot'&&expanded);
      };
      window.openPickleFloatPrefs=(section,restore)=>{
        if(current!=='settings'||panel.hidden||!['connection','permissions'].includes(section))return;
        clearDetail();
        panes.settings.hidden=true;
        detail=document.createElement('section');
        detail.className='df-prefs';
        detail.innerHTML='<button type="button" class="ghost btn-sm">← 피클 설정</button><div>불러오는 중…</div>';
        panel.append(detail);
        const back=detail.firstElementChild, root=detail.lastElementChild;
        back.onclick=()=>{
          clearDetail();
          panes.settings.hidden=false;
          restore();
        };
        detail.onkeydown=e=>{
          if(e.key==='Escape'){e.stopPropagation();back.click()}
        };
        back.focus();
        window.pickleChat.mountPrefs(root,section,back.onclick).catch(()=>{
          root.textContent='설정을 불러오지 못했습니다. 피클 설정으로 돌아가 다시 시도하세요.';
        });
      };
      window.addEventListener('storage',event=>{
        if(event.key&&!event.key.startsWith('relay.tabs.'))return;
        syncAssistantTabs();
        if(!visiblePane(current)){
          if(panel.hidden)current='dot';
          else switchPane('dot');
        }
      });
      paneButtons.forEach(btn=>{
        btn.onclick=()=>switchPane(btn.dataset.pane);
        btn.onkeydown=e=>{
          if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
          e.preventDefault();
          const visible=paneButtons.filter(b=>!b.hidden);
          const i=visible.indexOf(btn);
          const next=visible[(i+(e.key==='ArrowLeft'?-1:1)+visible.length)%visible.length];
          next.focus();
          next.click();
        };
      });
      const syncFloatOpen = () => {
        if(panel.hidden)clearDetail();
        document.body.classList.toggle('dots-float-open', !panel.hidden);
        fab.setAttribute('aria-expanded',String(!panel.hidden));
      };
      const toggle = (name,id) => {
        panel.hidden = name ? false : !panel.hidden;
        if(!panel.hidden)switchPane(name||current,id);
        syncPanelDir();
        syncFloatOpen();
      };
      window.openRelayFloat=(name,id)=>{
        toggle(name,id);
        if(!localRelay&&name==='pickle'&&id){
          const frame=panes.pickle
          const show=()=>frame.contentWindow.showPickleTask(id)
          if(frame.contentWindow.showPickleTask)show()
          else frame.addEventListener('load',show,{once:true})
        }
      };
      panel.addEventListener('load',e=>{
        if(e.target.tagName!=='IFRAME')return;
        e.target.contentDocument?.addEventListener('keydown',key=>{
          if(key.key==='Escape'&&!key.defaultPrevented&&!key.target.closest('dialog,[role=dialog]')){
            panel.hidden=true;
            syncFloatOpen();
            fab.focus();
          }
        });
      },true);
      fab.addEventListener('click',ev=>{if(ev.detail===0)toggle()});
      // Drag support with persistent position
      let sx = 0, sy = 0, moved = false;
      fab.addEventListener('pointerdown', (ev) => {
        if(ev.button!==0)return;
        fab.setPointerCapture(ev.pointerId);
        sx = ev.clientX; sy = ev.clientY; moved = false;
        const rect = fab.getBoundingClientRect();
        const ox = ev.clientX - rect.left, oy = ev.clientY - rect.top;
        const onMove = (m) => {
          if (Math.hypot(m.clientX - sx, m.clientY - sy) > 5) moved = true;
          if (!moved) return;
          if(fab.parentElement===wrap)applyPos(m.clientX - ox, m.clientY - oy);
          else fab.style.translate=(m.clientX-sx)+'px '+(m.clientY-sy)+'px';
        };
        const onUp = (event) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          fab.style.translate='';
          if(event.type==='pointercancel'){placeButton();return}
          if (moved) {
            resetPanel();
            docked=relay&&event.clientY<80;
            try{
              localStorage.setItem('dots.float.detached',docked?'0':'1');
              if(!docked)localStorage.setItem('dots.float.pos',JSON.stringify({x:event.clientX-ox,y:event.clientY-oy}));
            }catch{}
            placeButton();
          } else {
            toggle();
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
      wrap.querySelector('[data-df-close]')?.addEventListener('click', () => { panel.hidden = true; syncFloatOpen(); });
      wrap.querySelector('[data-df-full]')?.addEventListener('click', () => {
        panel.hidden=true;
        syncFloatOpen();
        if(localRelay && current==='pickle') return window.pickleChat.open(panes.pickle.querySelector('[data-sel]')?.value);
        select(relay ? {kind:'ai-relay',pane:current} : {kind:'dots'});
      });
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && !ev.defaultPrevented && !panel.hidden) { ev.preventDefault(); panel.hidden = true; syncFloatOpen(); }
      });
    }).catch(() => {}).finally(()=>document.body.classList.add('assistant-ready'));
  }

  // Wire sidebar footer buttons once DOM is ready
  function wireOpsButtons() {
    document.getElementById('btnEventInbox')?.addEventListener('click', openEventInbox);
    document.getElementById('btnCHBook')?.addEventListener('click', openCHBookWeb);
    document.getElementById('btnShortcuts')?.addEventListener('click', openShortcutsModal);
    syncInboxBadge();
    setInterval(() => { if (!document.hidden) syncInboxBadge(); }, 3000);
    setTimeout(mountDotsFloat, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireOpsButtons);
  else wireOpsButtons();

  async function toggleNotifications(){
    if(!desktopInvoke && !state.notifyEnabled){
      if(!isSecureContext)return toast('HTTPS 주소로 Hub에 접속하세요.');
      if(!window.Notification)return toast('이 브라우저에서는 지원하지 않습니다. iPhone은 홈 화면에 추가한 앱에서 여세요.');
      if(Notification.permission==='default')await Notification.requestPermission().catch(()=>{});
      if(Notification.permission!=='granted')return toast('기기 또는 브라우저 설정에서 Hub 알림을 허용하고 다시 시도하세요.');
    }
    state.notifyEnabled=!state.notifyEnabled;
    try{localStorage.setItem('ach-notify',state.notifyEnabled?'1':'0')}catch{}
    const button=document.querySelector('[data-notify-device]');
    if(button){
      button.textContent='작업 완료 · AI 비서 알림 '+(state.notifyEnabled?'켜짐':'꺼짐');
      button.setAttribute('aria-pressed',String(state.notifyEnabled));
    }
    const frame=document.querySelector('#dotsFloat [data-df-frame]');
    if(state.notifyEnabled&&frame&&!frame.hasAttribute('src')&&window.HUB_NATIVE_WEB_APPS&&!window.HUB_RELAY)
      frame.src=hubAuthUrl('/api/dots/app?float=1');
    toast(state.notifyEnabled?'작업 완료와 AI 비서 알림을 켰습니다.':'작업 완료와 AI 비서 알림을 껐습니다.');
  }
  function bindNotifications(view){
    view.querySelector('[data-notify-device]').onclick=toggleNotifications;
    view.querySelector('[data-notify-push]').onclick=openSessionPush;
    view.querySelector('[data-notify-hook]').onclick=openWebhookSettings;
  }
  function openSessionPush() {
    if (!desktopInvoke && window.HubSessionPush?.open && state.mobileWeb?.push !== false)
      return window.HubSessionPush.open();
    openDrawer({title:'세션 푸시 알림',width:420,focus:true,
      bodyHTML:'<div class="ops-stack"><strong>안드로이드에서 알림 받기</strong><p>휴대폰 Chrome에서 허브 HTTPS 주소를 열고 알림함 → 세션 푸시 알림 → 알림 켜기를 선택하세요. 권한을 허용한 뒤 테스트 알림을 보내 확인하세요.</p><small>기기별로 등록합니다. Webhook 주소는 필요 없습니다.</small>'+
        (desktopInvoke?'':'<p>현재 연결에서는 푸시를 사용할 수 없습니다. 허브의 모바일 웹 설정을 확인하세요.</p>')+'</div>'});
  }
  function openWebhookSettings() {
    const drw=openDrawer({title:'외부 알림 (Webhook) 설정',width:560,focus:true,
      bodyHTML:'<div class="ops-stack"><button type="button" data-wh-push>안드로이드 · 세션 푸시 알림</button><small>휴대폰에서 직접 등록하세요. Webhook 주소는 필요 없습니다.</small></div><hr><div class="ops-stack" id="hubWebhookHost"><div class="empty">불러오는 중…</div></div>'});
    drw.querySelector('[data-wh-push]').onclick=openSessionPush;
    const host=drw?.querySelector('#hubWebhookHost') || document.getElementById('hubWebhookHost');
    if(!host)return;
    const names={telegram:'Telegram',dooray:'Dooray',slack:'Slack',discord:'Discord',generic:'일반 HTTPS Webhook'};
    let cfg,busy=false;
    const fields=()=>[...host.querySelectorAll('[data-wh-in]')];
    const patch=()=>Object.fromEntries(fields().filter(el=>el.value.trim()!==el.defaultValue)
      .map(el=>[el.dataset.whIn,el.value.trim()]));
    const message=t=>{host.querySelector('[role=status]').textContent=t;};
    const refresh=()=>{
      const dirty=Object.keys(patch()).length>0;
      for(const el of fields())el.disabled=busy;
      for(const btn of host.querySelectorAll('button'))btn.disabled=busy||(btn.hasAttribute('data-wh-save')?!dirty:dirty);
    };
    const channel=k=>{
      const saved=cfg.configured?.[k],check=cfg.tests?.[k];
      const result=check ? `<small class="${check.ok?'':'wh-failure'}">${check.ok?'성공':'실패'} · ${check.status?'HTTP '+Number(check.status)+' · ':''}${esc(new Date(check.at).toLocaleString())}</small>`:'';
      const input=(key,label)=>`<label>${label}<input type="password" autocomplete="new-password" data-wh-in="${key}" spellcheck="false"></label>`;
      return `<details class="wh-channel" name="hook-channel" data-wh-channel="${k}">
        <summary><strong>${esc(names[k])}</strong><span class="badge">${saved?'설정됨':'미설정'}</span>${result}</summary>
        ${input(k,saved?'새 주소로 변경':'HTTPS 주소')}
        ${k==='telegram'?input('telegramChatId',cfg.hasTelegramChat?'Telegram Chat ID 변경':'Telegram Chat ID'):''}
        ${saved?`<div class="ops-toolbar">${cfg.testByChannel===true?`<button data-wh-test="${k}">테스트 발송</button>`:''}
          <button class="ghost" data-wh-clear="${k}">연결 해제</button></div>`:''}</details>`;
    };
    const render=(data,key)=>{
      cfg=data;
      host.innerHTML=`<div class="ums">작업 완료, 승인 대기, 오류, GPU 이상을 알립니다. 저장한 채널 주소는 숨깁니다.</div>
        <label>허브 링크 기준 URL<input type="url" data-wh-in="hubUrl" value="${esc(cfg.hubUrl||'')}" autocomplete="off" placeholder="https://hub.example.com"></label>
        ${Object.keys(names).map(channel).join('')}
        <div role="status" class="ums"></div>
        <button class="primary" data-wh-save>변경 사항 저장</button>`;
      const panel=host.querySelector(`[data-wh-channel="${key}"]`);
      if(panel){panel.open=true;panel.querySelector('summary').focus({preventScroll:true});}
      refresh();
    };
    host.oninput=()=>{
      refresh();
      message(Object.keys(patch()).length?'변경 사항을 저장한 뒤 테스트 또는 연결 해제를 할 수 있습니다.':'');
    };
    host.onclick=async e=>{
      const btn=e.target.closest('button');
      if(!btn||busy||btn.disabled)return;
      const {whTest,whClear}=btn.dataset;
      const current=host.querySelector('details[open]')?.dataset.whChannel;
      if(whTest||whClear){
        if(Object.keys(patch()).length)return;
        if(whTest){
          const link=cfg.hubUrl?`\n${cfg.hubUrl}/?open=home`:'';
          if(!await confirmHubMessage(`${names[whTest]} · 저장된 채널로 다음 알림을 보낼까요?\n\nAgent CLI Hub · 웹훅 연결 테스트 알림${link}`))return;
        }else if(!await confirmHubMessage(`${names[whClear]} · 웹훅 연결을 해제할까요?`))return;
      }
      const body=whTest?{channel:whTest}:whClear?{['clear_'+whClear]:true}:patch();
      if(cfg.revision)body.revision=cfg.revision;
      busy=true;
      refresh();
      message(whTest?'발송 중…':'저장 중…');
      try{
        const r=await api('/api/webhooks'+(whTest?'/test':''),{method:'POST',requireOk:true,body});
        if(!host.isConnected)return;
        render(whTest?{...cfg,tests:r.tests}:r.webhooks,current);
        message(whTest?(r.ok?'테스트 알림을 발송했습니다.':'테스트 알림 발송에 실패했습니다.'):whClear?'웹훅 연결을 해제했습니다.':'웹훅 설정을 저장했습니다.');
      }catch(err){
        message(err.status===409?'설정이 변경되었습니다. 다시 열어 최신 설정을 확인하세요.':
          whTest?'전송 결과를 확인할 수 없습니다. 수신 채널을 확인하세요.':'저장하지 못했습니다. 채널 주소와 필수 입력을 확인하세요.');
      }finally{busy=false;refresh();}
    };
    api('/api/webhooks',{requireOk:true}).then(r=>render(r.webhooks)).catch(()=>{
      host.innerHTML='<div class="empty">알림 설정을 불러오지 못했습니다.</div>';
    });
  }

  const ACTIVE_PIPELINE_STATUSES = new Set(['pending', 'waiting-turn', 'waiting_session', 'running']);
  const activePipelinesMap = (window.__hubActivePipelines instanceof Map)
    ? window.__hubActivePipelines
    : (window.__hubActivePipelines = new Map());

  function upsertPipelineState(p) {
    if (!p || !p.id) return;
    if (ACTIVE_PIPELINE_STATUSES.has(p.status)) activePipelinesMap.set(String(p.id), p);
    else activePipelinesMap.delete(String(p.id));
    window.dispatchEvent(new CustomEvent('hub:pipeline-change', { detail: p }));
  }

  function replacePipelineStates(list) {
    activePipelinesMap.clear();
    if (Array.isArray(list)) {
      for (const p of list) {
        if (p?.id && ACTIVE_PIPELINE_STATUSES.has(p.status)) activePipelinesMap.set(String(p.id), p);
      }
    }
    window.dispatchEvent(new CustomEvent('hub:pipeline-change', { detail: null }));
  }

  // The same prompt can be redrawn or reopened before its reply arrives.
  const sendingQuick = new Set();
  function redrawApprovals() {
    if (!refreshAttentionDrawer) return;
    const {replies,attention} = attentionItems();
    refreshAttentionDrawer(replies,attention);
  }
  async function replyQuick(button,report) {
    const id = button.dataset.quickApprove, key = button.dataset.quickKey;
    if (sendingQuick.has(id)) return;
    const term = state.terms.find(t => String(t.id) === id);
    const version = button.closest('.row').dataset.approvalId;
    if (!term || !version || quickApproval(term,sideAttentionReason(term)).quickApprovalId !== version) {
      redrawApprovals();
      return report('승인 요청이 변경되거나 만료됐습니다. 터미널에서 다시 확인하세요.');
    }
    sendingQuick.add(id);
    redrawApprovals();
    report('키 입력 전달 중…');
    try {
      await api('/api/term/send', {method:'POST', requireOk:true, body:{id, keys:[key],
        expectedStartedAt:term.startedAt,expectedSessionId:term.sessionId || undefined,expectedApprovalId:version}});
      const current = state.terms.find(t => String(t.id)===id);
      if (current?.quickApprovalId===version && current.startedAt===term.startedAt && current.sessionId===term.sessionId) {
        delete current.quickApprovalId;
        renderSide();
      }
      report(key === 'enter' ? '승인(Enter) 전송됨' : '취소(Esc) 전송됨');
      setTimeout(() => void refreshOverview(), 400);
    } catch (err) {
      report(err.message || '전송 실패');
      void refreshOverview();
    } finally {
      sendingQuick.delete(id);
      redrawApprovals();
    }
  }
  function quickApproval(term,reason) {
    if (reason !== '승인 필요') return {};
    const until = term.quickApprovalExpiresAt;
    if (term.quickApprovalExpired || until && until <= Date.now()) {
      return { approvalNote:isEnUI() ? 'Expired · Check terminal' : '기한 만료 · 터미널에서 확인' };
    }
    const approvalNote = until && term.quickApprovalId
      ? (isEnUI() ? 'Until ' : '승인 기한 ') + new Date(until).toLocaleTimeString() : '';
    const pending = sendingQuick.has(String(term.id));
    return {quickApprovalId:term.quickApprovalId,pending,approvalNote:pending?'키 입력 전달 중…':approvalNote};
  }

  let delegationSync = 0;
  const resolvingApprovals = new Set();
  async function syncDelegationApprovals(ev = null) {
    if (ev?.type === 'pipeline' && ev.pipeline) {
      const p = ev.pipeline;
      upsertPipelineState(p);
      if (p.status === 'done' || p.status === 'partial') {
        toast(p.status === 'partial' ? `후행 검토 일부 실패 · 완료 ${p.counts.done}건 · 실패 ${p.counts.failed}건` : `@${p.agent} 후행 검토가 완료되었습니다`);
        document.querySelector('.chat-scroll')?._triggerPoll?.();
      } else if (p.status === 'error') {
        toast(`@${p.agent} 후행 검토 실패: ${p.error || '오류'}`, 5000, 'danger');
      } else if (p.status === 'cancelled') {
        toast(`@${p.agent} 후행 검토가 중단되었습니다`);
      }
    }
    let st;
    const epoch = ++delegationSync;
    try { st = await api('/api/delegation/state', { requireOk: true }); } catch { return; }
    if (epoch !== delegationSync) return;
    if (Array.isArray(st?.pipelines)) replacePipelineStates(st.pipelines);
    if (st?.config) window.__hubDelegationConfig = st.config;
    const list = Array.isArray(st?.approvals) ? st.approvals : [];
    let host = document.getElementById('delegationApprovalHost');
    if (!list.length) {
      host?.remove();
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'delegationApprovalHost';
      host.setAttribute('role', 'region');
      host.setAttribute('aria-label', 'AI 호출 승인 요청');
      host.setAttribute('aria-live', 'polite');
      host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:65;display:flex;flex-direction:column;gap:8px;width:min(380px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;overflow-wrap:anywhere';
      document.body.appendChild(host);
    }
    const signature = list.map(a => a.id).join(',');
    if (host.dataset.signature === signature) return;
    host.dataset.signature = signature;
    host.innerHTML = list.map((a) => `<div style="background:var(--popover);border:1px solid var(--line-strong);border-radius:var(--radius-lg);padding:12px 14px;box-shadow:var(--shadow-high);display:flex;flex-direction:column;gap:8px">
      <div class="row" style="justify-content:space-between;gap:6px;align-items:center">
        <div class="row" style="gap:6px;align-items:center">
          <span class="badge warn">승인 필요</span>
          <b style="font-size:13px">${esc(a.fromLabel || 'AI 세션')} → @${esc(a.agent)}</b>
        </div>
      </div>
      <div class="ums" style="font-variant-numeric:tabular-nums">${esc([a.model, a.effort, a.expiresAt && '승인 기한 ' + new Date(a.expiresAt).toLocaleTimeString()].filter(Boolean).join(' · '))}</div>
      <div class="ums" tabindex="0" style="margin:0;max-height:112px;overflow:auto;white-space:pre-wrap;word-break:break-word">${esc(a.question || '')}</div>
      <div class="row" style="justify-content:flex-end;gap:6px">
        <button type="button" class="btn-sm danger" data-del-dec="reject" data-del-id="${esc(a.id)}">거절</button>
        <button type="button" class="btn-sm primary" data-del-dec="approve" data-del-id="${esc(a.id)}">허용</button>
      </div>
    </div>`).join('');
    const refreshButtons = () => {
      for (const b of host.querySelectorAll('[data-del-id]')) b.disabled = resolvingApprovals.has(b.dataset.delId);
    };
    refreshButtons();
    host.onclick = async (e) => {
      const btn = e.target.closest('[data-del-dec]');
      const id = btn?.dataset.delId;
      if (!id || resolvingApprovals.has(id)) return;
      resolvingApprovals.add(id);
      refreshButtons();
      const approved = btn.dataset.delDec === 'approve';
      try {
        await api('/api/delegation/approve', { method: 'POST', body: { id, approved }, requireOk: true });
        toast(approved ? 'AI 호출을 허용했습니다' : 'AI 호출을 거절했습니다');
      } catch (err) { toast(err.message || '승인 상태를 확인하세요.', 4000, 'danger'); }
      finally {
        resolvingApprovals.delete(id);
        await syncDelegationApprovals();
        refreshButtons();
      }
    };
  }

  window.HUB_OPS = {
    PRESETS,
    applyLayoutPreset,
    openEventInbox,
    openCHBookWeb,
    sendComparison,
    readComparisonLines,
    openShortcutsModal,
    bindNotifications, toggleNotifications, openSessionPush, openWebhookSettings,
    ackQuotaAlert,
    syncInboxBadge,
    syncDelegationApprovals, quickApproval, replyQuick,
    upsertPipelineState,
  };
})();
