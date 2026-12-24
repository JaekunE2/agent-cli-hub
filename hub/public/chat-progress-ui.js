'use strict';

window.ChatProgress = (() => {
  let active, preview, current;
  const url='/api/chat-progress';
  const matches=(target,key,event)=>!event ||
    (event.sessionId && (event.sessionId===key || event.sessionId===target.sessionId)) ||
    (target.termId && event.termId===String(target.termId));
  const read=(target,signal)=>api(url+'?'+new URLSearchParams(target),{requireOk:true,signal});

  // Only the visible hint subscribes. Reuse the open chat when it owns this session.
  function watch(target,paint) {
    if (active?.attach(target,paint)) {
      const panel=active;
      return ()=>panel.attach(target,null);
    }
    let request, data={};
    async function refresh(event) {
      if (!matches(target,data.key,event)) return;
      request?.abort();
      request=new AbortController();
      const {signal}=request;
      try {
        const next=await read(target,signal);
        if (signal.aborted) return;
        data=next;
        paint(data,false);
      } catch {
        if (!signal.aborted) paint(data,true);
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
    if(!active && current?.shell.isConnected) active=open(current.shell,current.target);
    else active?.place();
  }
  function mount(shell, target) {
    reset();
    if (!shell || (!target.termId && !target.sessionId && !target.draft)) return;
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
      reviews.title='최근 협업 · '+group.map(c=>c.agent+' '+(c.cancelled?'취소':c.status==='running'?'검토 중':c.status==='done'?'완료':'확인 필요')).join(' · ');
      const busy=group.filter(c=>!c.cancelled && c.status==='running').length;
      const failed=group.filter(c=>!c.cancelled && c.status==='error').length;
      reviews.textContent=group.length===1?reviews.title:'최근 협업 '+group.length+'건 · 진행 중 '+busy+'건'+(failed?' · 실패 '+failed+'건':'');
    };
    const initialKey=target.sessionId||'term:'+target.termId;
    showReviews(initialKey,window.HUB_DIRECT_CLI?.listCalls?.(initialKey)||[]);
    toggle.type='button';
    toggle.className='ghost smart-switch';
    toggle.setAttribute('role','switch');
    toggle.setAttribute('aria-label','SMART · AI 작업 진행률');
    toggle.title='AI가 현재 요청의 예상 진행률과 작업 내용을 보고합니다. 활성화하면 추가 토큰이 사용됩니다.';
    toggle.setAttribute('aria-description',toggle.title);
    toggle.innerHTML='SMART <i aria-hidden="true"></i>';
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
    let seq=0, offline=false, saving, refreshPending=false, data={available:!!target.draft,enabled:false};
    const adjust=()=>{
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
        window.hubSakuga?.toggle(toggle);
        toggle.title=data.enabled?'SMART 끄기':'SMART 켜기';
      }
      if (view && data.enabled) adjust();
      const stick=scroll?.firstElementChild && scroll.clientHeight && ChatFeed.atEnd(scroll) && !ChatFeed.locked(scroll);
      view?.paint(data,offline);
      hint?.(data,offline);
      if (stick && !scroll.hasAttribute('data-streaming') && !ChatFeed.atEnd(scroll)) scroll.scrollTop=scroll.scrollHeight;
    };
    let refreshTimer, missed=false;
    function scheduleRefresh(event) {
      if (!anchor.isConnected || target.draft || !matches(target,data.key,event)) return;
      if (document.hidden) { missed=true; return; }
      if (!refreshTimer) refreshTimer=setTimeout(()=>{
        refreshTimer=null;
        if (document.hidden) missed=true;
        else void refresh();
      },80);
    }
    async function refresh() {
      if (!anchor.isConnected || target.draft) return;
      clearTimeout(refreshTimer);
      refreshTimer=null;
      missed=false;
      if (saving) { refreshPending=true; return; }
      const at=++seq;
      try {
        const next=await read(target,lifetime.signal);
        if (at!==seq || !anchor.isConnected || next.available===undefined) return;
        // Usage and tool activity can change independently of the saved progress log.
        if (!offline && next.key===data.key && next.enabled===data.enabled &&
            next.available===data.available && next.currentId===data.currentId &&
            next.updatedAt!=null && data.updatedAt===next.updatedAt) {
          const current=data.recent?.find(r=>r.requestId===data.currentId);
          const latest=next.recent?.find(r=>r.requestId===next.currentId);
          if (current && latest) {
            current.activity=latest.activity;
            current.usage=latest.usage;
            if (!current.endedAt) view?.tick();
          }
          return;
        }
        data=next;
        offline=false;
      } catch {
        if (at!==seq || !anchor.isConnected) return;
        offline=true;
      }
      paint();
    }
    async function persist(enabled) {
      const prev=data;
      seq++;
      data={...data,enabled};
      toggle.disabled=true;
      paint();
      try {
        data=await api(url,{method:'POST',body:{...target,enabled},requireOk:true,signal:AbortSignal.timeout(8000)});
        if(enabled)toast(data.replaced?'SMART 최대 3개 · 가장 오래 사용하지 않은 대기 세션의 SMART를 껐습니다.':'다음 요청부터 AI가 진행률을 보고하며 추가 토큰이 사용됩니다.').classList?.add('smart-notice');
        offline=false;
      } catch (error) {
        data=prev;
        throw error;
      } finally { toggle.disabled=false; paint(); }
    }
    toggle.onclick=async()=>{
      const enabled=!data.enabled;

      if (target.draft) { data.enabled=enabled; paint(); return; }
      try { await (saving=persist(enabled)); }
      catch (e) { toast(e.message,5000,'danger'); }
      finally {
        saving=null;
        if (refreshPending) { refreshPending=false; void refresh(); }
      }
    };
    paint();
    void refresh();
    let ticks=0;
    // A suspended PWA can miss a progress event while the SSE stream still looks open.
    const resume=()=>{
      if (!document.hidden && (missed || data.enabled)) scheduleRefresh();
    };
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pageshow',resume);
    const clock=setInterval(()=>{
      if (!anchor.isConnected) return clearInterval(clock);
      if (document.hidden) return;
      if (offline && !data.enabled && ++ticks%5===0) void refresh();
      if (!data.enabled) return;
      if (view && data.recent?.some(r=>r.requestId===data.currentId && !r.endedAt)) view.tick();
      if (++ticks%5===0 && (offline || !state.chatEventsOnline?.() || ticks%30===0)) void refresh();
    },1000);
    active={refresh(event){
      if (event || document.hidden) return scheduleRefresh(event);
      return refresh();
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
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('pageshow',resume);
      clearTimeout(refreshTimer);
      lifetime.abort();
      hint?.({},false);
      size.disconnect(); narrow.removeEventListener('change',place); seq++; clearInterval(clock); host.remove(); toggle.remove();
    },
      disconnected(){offline=true;paint();}, ready:()=>saving,
      enabled:()=>!!data.enabled, async bind(sessionId){target={sessionId};await persist(true);} };
    return active;
  }
  return {mount,reset,watch,filterChanged,reviews:(key,entries)=>active?.showReviews(key,entries),ready:()=>active?.ready(),
    refresh(e){if(!document.hidden) void preview?.refresh(e);return active?.refresh(e);},
    disconnect(){preview?.disconnect();active?.disconnected();}};
})();
