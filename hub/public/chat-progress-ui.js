'use strict';

window.ChatProgress = (() => {
  let active, preview, current;
  const switchStateCache = new Map();
  const saveSwitchState = (keys, snapshot) => {
    if (snapshot.available === undefined) return;
    const entry = { available: !!snapshot.available, enabled: !!snapshot.enabled };
    for (const k of keys) if (k) switchStateCache.set(k, entry);
  };
  const url='/api/chat-progress';
  const matches=(target,key,event)=>!event ||
    (event.sessionId && (event.sessionId===key || event.sessionId===target.sessionId)) ||
    (target.termId && event.termId===String(target.termId));
  const read=(target,signal)=>api(url+'?'+new URLSearchParams(target),{requireOk:true,signal});

  // Terminal hints can advance updatedAt without changing the saved progress.
  function compareRevision(data,next) {
    if (!data.enabled || !next.enabled || !data.key || data.key!==next.key) return 0;
    const stored=next.storeUpdatedAt-data.storeUpdatedAt;
    if (stored) return stored;
    const current=s=>s.recent?.find(r=>r.requestId===s.currentId);
    if (data.currentId!==next.currentId) {
      if ((current(data)?.channel==='goal')!==(current(next)?.channel==='goal')) return 0;
    } else if (stored===0) {
      // Clearing a live hint restores the earlier timestamp. Follow read order.
      const held=s=>['waiting','approval','reconnecting'].includes(current(s)?.status);
      if (held(data) || held(next)) return 0;
    }
    return next.updatedAt-data.updatedAt || 0;
  }

  // Only the visible hint subscribes. Reuse the open chat when it owns this session.
  function watch(target,paint) {
    if (active?.attach(target,paint)) {
      const panel=active;
      return ()=>panel.attach(target,null);
    }
    let request, pending=false, data={};
    async function refresh(event) {
      if (!matches(target,data.key,event)) return;
      if(request){pending=true;return;}
      request=new AbortController();
      const {signal}=request;
      try {
        const next=await read(target,AbortSignal.any([signal,AbortSignal.timeout(8000)]));
        if (signal.aborted || compareRevision(data,next)<0) return;
        data=next;
        paint(data,false);
      } catch {
        if (!signal.aborted) paint(data,true);
      } finally {
        request=null;
        if(!signal.aborted && pending){pending=false;void refresh();}
      }
    }
    const entry=preview={refresh,disconnect:()=>paint(data,true),stop(){request?.abort();paint({},false);}};
    void refresh();
    return ()=>{request?.abort();if(preview===entry)preview=null;};
  }
  function reset() {
    active?.stop();
    active=current=null;
  }
  function filterChanged(){
    // The filter replaces its rows. Release the previous hover subscription.
    preview?.stop();
    preview=null;
    if(current?.linked)return;
    if(!active && current?.shell.isConnected) active=open(current.shell,current.target);
    else active?.place();
  }
  function syncTerm(term,previous) {
    const {shell,target}=current||{};
    if (!shell?.isConnected || !target.termId || String(target.termId)!==String(term.id) || term.restoring) return;
    if (term.operator || term.projectTask || term.research) return reset();
    if(!!term.linkedTerm!==!!current.linked)return mount(shell,{termId:target.termId});
    const replaced=term.startedAt && term.startedAt!==target.startedAt;
    if (replaced || (term.sessionId && term.sessionId!==target.sessionId)) {
      mount(shell,{termId:target.termId});
    } else if (!previous || previous.restoring) {
      active?.refresh({termId:String(term.id)});
    }
  }
  function mount(shell, target) {
    reset();
    if (!shell || (!target.termId && !target.sessionId && !target.draft)) return;
    // A dock pane may reopen with the session captured when the terminal first opened.
    if (target.termId && state.sel?.kind==='term' && String(state.sel.id)===String(target.termId)) {
      const term=state.terms.find(t=>String(t.id)===String(target.termId));
      if(term?.linkedTerm){current={shell,target,linked:true};return;}
      if (term && !term.restoring && (term.sessionId || (term.startedAt && term.startedAt!==target.startedAt))) {
        target={termId:target.termId,...(term.startedAt && {startedAt:term.startedAt}),...(term.sessionId && {sessionId:term.sessionId})};
      }
    }
    const owner=current={shell,target};
    filterChanged();
    return {
      ready:()=>owner===current?active?.ready():undefined,
      enabled:()=>owner===current&&!!active?.enabled(),
      bind(sessionId){
        owner.target={sessionId};
        if(owner===current)return active?.bind(sessionId);
      }
    };
  }
  function open(shell,target){
    const host=document.createElement('section'), toggle=document.createElement('button');
    host.className='chat-progress-host';
    host.hidden=true;
    // Reserve the switch's slot from the first frame so the bar never reflows when availability resolves.
    const setUsable=on=>{ toggle.toggleAttribute('data-unavailable',!on); if(toggle.inert===on) toggle.inert=!on; };
    setUsable(false);
    const scroll=$('.chat-scroll',shell);
    const content=scroll || $('#termwrap',shell);
    // Files and code views keep the session switch without a chat progress panel.
    const anchor=content ? host : toggle;
    content?.before(host);
    const readTerminal=()=>target.termId && state.terms?.find(t=>
      t.exited==null && String(t.id)===String(target.termId) && (!target.startedAt || target.startedAt===t.startedAt) &&
      (!target.sessionId || !t.sessionId || t.sessionId===target.sessionId));
    const view=content ? window.createProgressView(host,readTerminal) : null;
    const reviews=document.createElement('div');
    reviews.className='ums smart-reviews';
    reviews.hidden=true;
    $('.smart-log',host)?.prepend(reviews);
    const showReviews=(key,entries)=>{
      const termKey=target.termId?'term:'+target.termId:'';
      const items=entries.filter(c=>c.cooperation);
      if(key!==termKey&&key!==target.sessionId&&!items.some(c=>termKey==='term:'+c.termId))return;
      const last=items.at(-1);
      reviews.hidden=!last;
      if(!last)return;
      const group=last.compareId?items.filter(c=>c.compareId===last.compareId):[last];
      reviews.title='최근 협업 · '+group.map(c=>c.agent+' '+(c.cancelled?'취소':c.status==='running'?'검토 중':c.mainReview==='blocked'?'전달 보류':c.mainReview==='queued'?'주 AI 검토 요청 접수':c.status==='done'?'완료':'확인 필요')).join(' · ');
      const busy=group.filter(c=>!c.cancelled && c.status==='running').length;
      const failed=group.filter(c=>!c.cancelled && c.status==='error').length;
      reviews.textContent=group.length===1?reviews.title:!busy && group.some(c=>c.mainReview==='queued')?'주 AI 검토 요청 접수'+(failed?' · 실패 '+failed+'건':''):'최근 협업 '+group.length+'건 · 진행 중 '+busy+'건'+(failed?' · 실패 '+failed+'건':'');
    };
    const initialKey=target.sessionId||'term:'+target.termId;
    showReviews(initialKey,window.HUB_DIRECT_CLI?.listCalls?.(initialKey)||[]);
    const isEn = document.documentElement.lang === 'en';
    const switchText = isEn ? 'Progress' : '진행 보고';
    const tipOff = isEn
      ? 'Reports estimated progress and step updates. Enabling uses extra tokens.'
      : 'AI가 현재 요청의 예상 진행률과 작업 내용을 보고합니다. 활성화하면 추가 토큰이 사용됩니다.';
    const tipOn = isEn
      ? 'Turn off progress reporting (currently active for this session).'
      : '진행 보고 끄기 · 현재 작업 진행률과 로그를 표시합니다.';
    const tipReadOnly = isEn
      ? 'Progress reporting cannot be changed on a read-only device.'
      : '읽기 전용 기기에서는 진행 보고 설정을 변경할 수 없습니다.';
    toggle.type='button';
    toggle.className='ghost smart-switch';
    toggle.setAttribute('role','switch');
    toggle.setAttribute('aria-label',isEn ? 'Progress · AI task progress' : '진행 보고 · AI 작업 진행률');
    const readOnly=!!window.HUB_RELAY_READONLY;
    toggle.disabled=readOnly;
    toggle.title=readOnly?tipReadOnly:tipOff;
    toggle.setAttribute('aria-description',toggle.title);
    toggle.innerHTML=`${switchText} <i aria-hidden="true"></i>`;
    const top = $('#bar .session-views') || $('#bar');
    const rail = shell.parentElement.querySelector('.api-chat-workspace > .pv-rail');
    const narrow = matchMedia('(max-width:760px)');
    const place=()=> {
      const parent = rail && narrow.matches ? rail : top;
      if (toggle.parentElement !== parent) parent.append(toggle);
    };
    place();
    narrow.addEventListener('change',place);
    const lifetime=new AbortController();
    const cacheKey=target.sessionId||(target.termId?'term:'+target.termId:'');
    const cached=cacheKey?switchStateCache.get(cacheKey):undefined;
    let seq=0, offline=false, saving, refreshPending, resumeRefresh, userToggle=false, hydrated=!!target.draft, readyScheduled=false;
    let data=cached?{available:cached.available,enabled:cached.enabled}:{available:!!target.draft,enabled:false};
    const rememberSwitch=s=>saveSwitchState([cacheKey,s.key,target.termId&&'term:'+target.termId],s);
    const scheduleReady=()=>{
      if(!hydrated||readyScheduled||toggle.hasAttribute('data-ready'))return;
      readyScheduled=true;
      requestAnimationFrame(()=>{if(anchor.isConnected)toggle.setAttribute('data-ready','');});
    };
    const adjust=()=>{
      if (!data.enabled) return;
      // Absolute chat overlays don't consume any of the flex column's height.
      const available=scroll ? scroll.offsetHeight+host.offsetHeight :
        shell.clientHeight-Array.from(shell.children).reduce((h,n)=>n===content||n===host?h:h+n.offsetHeight,0);
      host.style.setProperty('--space',Math.max(0,available)+'px');
      host.classList.toggle('tight',available<285);
    };
    const size=new ResizeObserver(adjust);
    if (view) for (const el of [shell,...shell.children]) if(el!==content && el!==host) size.observe(el);
    let hint;
    const paint=()=>{
      setUsable(!!data.available);
      if(toggle.getAttribute('aria-checked')!==String(data.enabled)) {
        toggle.setAttribute('aria-checked',String(data.enabled));
        window.hubSakuga?.toggle(toggle,userToggle);
        if (!readOnly) {
          toggle.title=data.enabled?tipOn:tipOff;
          toggle.setAttribute('aria-description',toggle.title);
        }
      }
      scheduleReady();
      // A hidden SMART panel cannot shift the transcript. Keep the sidebar hint current.
      if (!data.enabled && host.hidden) {
        hint?.(data,offline);
        return;
      }
      if (view) adjust();
      const stick=scroll?.querySelector('.chat[data-painted]') && !scroll.hasAttribute('data-streaming') &&
        scroll.clientHeight && ChatFeed.atEnd(scroll) && !ChatFeed.locked(scroll);
      view?.paint(data,offline);
      hint?.(data,offline);
      if (stick && !scroll.hasAttribute('data-streaming') && !ChatFeed.atEnd(scroll)) scroll.scrollTop=scroll.scrollHeight;
    };
    // Older hubs may omit custom calls. Reuse only this chat's loaded page.
    function fillToolActivity(snapshot){
      const page=scroll?._smartPage;
      if(!page || !snapshot.enabled || page.key!==snapshot.key)return false;
      const row=snapshot.recent?.find(r=>r.requestId===snapshot.currentId);
      if(row?.status!=='running' || row.endedAt || row.toolCountsVersion>=2)return false;
      let start=0;
      if(row.channel!=='goal'){
        if(row.channel!=='terminal' || row.agent!=='codex' || !row.requestId)return false;
        // Steering starts a different request, even in the same Codex turn.
        const i=page.messages.findLastIndex(m=>m.role==='user');
        if(i<0 && page.base>0)return false;
        if(page.messages[i]?.smartRequestId!==row.requestId){
          if(!row.pageActivity)return false;
          delete row.pageActivity;
          return true;
        }
        start=i+1;
      }
      const bins=new Map();
      let tools=0,activityAt=0;
      for(let i=start;i<page.messages.length;i++){
        const msg=page.messages[i];
        if(msg.role!=='assistant' || !/^⚙ (?!\[)/.test(msg.text))continue;
        const at=Date.parse(msg.ts);
        if(!(at>=row.startedAt))continue;
        const minute=Math.floor((at-row.startedAt)/60000);
        bins.set(minute,{minute,count:(bins.get(minute)?.count||0)+1,at});
        tools++;
        activityAt=Math.max(activityAt,at);
      }
      const prior=start?row.pageActivity:row;
      if(!tools || tools<(prior?.tools||0) || (tools===prior?.tools && activityAt<=(prior.activityAt||0)))return false;
      const partialTools=!start && page.base>0 && !(Date.parse(page.messages[0]?.ts)<=row.startedAt);
      const last=Math.floor((activityAt-row.startedAt)/60000);
      const activity={tools,activityAt,partialTools,bins:[...bins.values()].filter(b=>b.minute>last-24)};
      if(start)row.pageActivity=activity;
      else Object.assign(row,activity);
      return true;
    }
    if(scroll)scroll._onSmartPage=()=>{if(fillToolActivity(data))paint();};
    let refreshTimer, applied=0, written=0, inflight=0;
    function scheduleRefresh(event) {
      if (!anchor.isConnected || target.draft || !matches(target,data.key,event)) return;
      if (document.hidden) return;
      if (!refreshTimer) refreshTimer=setTimeout(()=>{
        refreshTimer=null;
        if (!document.hidden) void refresh();
      },80);
    }
    function flushRefresh(){
      if (!refreshPending || saving || inflight>=2) return;
      const resume=resumeRefresh;
      refreshPending=resumeRefresh=null;
      if(document.hidden) resume();
      else resume(refresh());
    }
    async function refresh() {
      if (!anchor.isConnected || target.draft || lifetime.signal.aborted) return;
      clearTimeout(refreshTimer);
      refreshTimer=null;
      // Manual callers must wait for the coalesced read, not just its queue slot.
      if (saving || inflight>=2) return refreshPending ??= new Promise(resolve=>{resumeRefresh=resolve;});
      inflight++;
      const at=++seq;
      try {
        const next=await read(target,AbortSignal.any([lifetime.signal,AbortSignal.timeout(8000)]));
        if (at<=written || !anchor.isConnected) return;
        const order=compareRevision(data,next);
        if (order<0 || (!order && at<=applied)) return;
        if (next.available===undefined) throw new Error('진행 보고 응답이 올바르지 않습니다.');
        // The Hub can be reachable before the terminal has been restored.
        if (!next.available && data.enabled && target.termId &&
            !state.terms.some(t=>String(t.id)===String(target.termId) && !t.restoring)) {
          throw new Error('세션 연결 확인 중');
        }
        applied=Math.max(applied,at);
        hydrated=true;
        rememberSwitch(next);
        fillToolActivity(next);
        // Usage and tool activity can change independently of the saved progress log.
        const before=data.recent?.find(r=>r.requestId===data.currentId);
        const after=next.recent?.find(r=>r.requestId===next.currentId);
        const plan=r=>r?.steps||r?.activity?.plan;
        if (!offline && before?.percent===after?.percent && before?.status===after?.status &&
            before?.tools===after?.tools && before?.activityAt===after?.activityAt &&
            before?.continuing===after?.continuing && before?.reason===after?.reason &&
            before?.iteration===after?.iteration && before?.toolCountsVersion===after?.toolCountsVersion &&
            before?.roundTimes?.join(',')===after?.roundTimes?.join(',') &&
            before?.pageActivity?.partialTools===after?.pageActivity?.partialTools &&
            before?.pageActivity?.tools===after?.pageActivity?.tools &&
            before?.pageActivity?.activityAt===after?.pageActivity?.activityAt &&
            before?.partialTools===after?.partialTools && before?.confirming===after?.confirming &&
            before?.history?.length===after?.history?.length && next.recent?.length===data.recent?.length &&
            before?.history?.at(-1)?.at===after?.history?.at(-1)?.at &&
            before?.message===after?.message && plan(before)?.done===plan(after)?.done &&
            plan(before)?.total===plan(after)?.total &&
            next.key===data.key && next.enabled===data.enabled && next.storeUpdatedAt===data.storeUpdatedAt &&
            next.available===data.available && next.currentId===data.currentId &&
            next.updatedAt!=null && data.updatedAt===next.updatedAt) {
          const byId=new Map(next.recent?.map(r=>[r.requestId,r]));
          for(const row of data.recent||[]){
            const record=byId.get(row.requestId);
            if(!record)continue;
            if(record.usage)row.usage=record.usage;
            for(const attempt of row.previousAttempts||[]){
              const updated=record.previousAttempts?.find(a=>a.requestId && a.requestId===attempt.requestId);
              if(updated?.usage)attempt.usage=updated.usage;
            }
          }
          const current=data.recent?.find(r=>r.requestId===data.currentId);
          const latest=byId.get(next.currentId);
          if (current && latest) {
            const checks=current.activity?.checks;
            current.activity=latest.activity;
            const log=host.querySelector('.smart-log');
            if(log && !log.hidden && log.smartRow===current && (checks?.length || latest.activity?.checks?.length))
              window.HubEvidence?.attach(log,current);
            if(log?.smartRow?.requestId===current.requestId && log.smartRow!==current){
              log.smartRow.usage=current.usage;
              log.smartRow.activity=current.activity;
            }
            if (!current.endedAt) view?.tick();
          }
          scheduleReady();
          return;
        }
        data=next;
        offline=false;
      } catch {
        if (at!==seq || !anchor.isConnected) return;
        offline=true;
      } finally {
        inflight--;
        flushRefresh();
      }
      paint();
    }
    async function persist(enabled) {
      const prev=data;
      written=++seq;
      data={...data,enabled};
      toggle.disabled=true;
      paint();
      try {
        data=await api(url,{method:'POST',body:{...target,enabled},requireOk:true,signal:AbortSignal.timeout(8000)});
        hydrated=true;
        rememberSwitch(data);
        if(enabled)toast(data.replaced?'진행 보고 최대 3개 · 가장 오래 사용하지 않은 대기 세션의 진행 보고를 껐습니다.':'다음 요청부터 AI가 진행률을 보고하며 추가 토큰이 사용됩니다.').classList?.add('smart-notice');
        offline=false;
      } catch (error) {
        data=prev;
        throw error;
      } finally { toggle.disabled=false; paint(); }
    }
    toggle.onclick=async()=>{
      if (readOnly) return;
      const enabled=!data.enabled;
      userToggle=true;
      try {
        if (target.draft) { data.enabled=enabled; paint(); return; }
        await (saving=persist(enabled));
      } catch (e) { toast(e.message,5000,'danger'); }
      finally {
        userToggle=false;
        saving=null;
        flushRefresh();
      }
    };
    paint();
    void refresh();
    let ticks=0;
    const clock=setInterval(()=>{
      if (!anchor.isConnected) return clearInterval(clock);
      if (document.hidden) return;
      if (offline && !data.enabled && ++ticks%5===0) void refresh();
      if (!data.enabled) return;
      if (view && data.recent?.some(r=>r.requestId===data.currentId && !r.endedAt)) view.tick();
      if (++ticks%5===0 && (offline || !state.chatEventsOnline?.() || ticks%30===0)) void refresh();
    },1000);
    active={scheduleRefresh,refresh(event){
      if (event || document.hidden) return scheduleRefresh(event);
      return refresh().then(()=>!offline);
    },place,showReviews,attach(other,listener){
      if (target.draft || !anchor.isConnected) return false;
      if (other.termId) {
        if (String(target.termId)!==other.termId || target.startedAt!==other.startedAt) return false;
        if (other.sessionId && target.sessionId && other.sessionId!==target.sessionId) return false;
      } else if (!matches(target,data.key,other)) return false;
      hint=listener;
      hint?.(data,offline);
      return true;
    },stop(){
      clearTimeout(refreshTimer);
      lifetime.abort();
      if (scroll) delete scroll._onSmartPage;
      hint?.({},false);
      size.disconnect(); narrow.removeEventListener('change',place); seq++; clearInterval(clock); host.remove(); toggle.remove();
    },
      disconnected(){offline=true;paint();}, ready:()=>saving,
      enabled:()=>!!data.enabled, async bind(sessionId){target={sessionId};await persist(true);} };
    return active;
  }
  // A sleeping tab can miss even the event that enabled SMART on another device.
  let previewTimer;
  function resume(event) {
    if (document.hidden || (event.type==='pageshow' && event.persisted===false)) return;
    active?.scheduleRefresh();
    const hint=preview;
    if (!hint || previewTimer) return;
    previewTimer=setTimeout(()=>{
      previewTimer=null;
      if (!document.hidden && preview===hint) void hint.refresh();
    },80);
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('online',resume);
  return {mount,reset,watch,filterChanged,syncTerm,reviews:(key,entries)=>active?.showReviews(key,entries),ready:()=>active?.ready(),
    refresh(e){if(!document.hidden) void preview?.refresh(e);return active?.refresh(e);},
    disconnect(){preview?.disconnect();active?.disconnected();}};
})();
