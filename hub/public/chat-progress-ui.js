'use strict';

window.ChatProgress = (() => {
  let active, preview;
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
    preview={refresh,disconnect:()=>paint(data,true)};
    void refresh();
    return ()=>{request?.abort();preview=null;};
  }
  function reset() {
    active?.stop();
    active=null;
  }
  function mount(shell, target) {
    reset();
    if (!shell || (!target.termId && !target.sessionId && !target.draft)) return;
    const host=document.createElement('section'), toggle=document.createElement('button');
    host.className='chat-progress-host';
    host.hidden=toggle.hidden=true;
    $('.chat-scroll',shell).before(host);
    const view=window.createProgressView(host);
    toggle.type='button';
    toggle.className='ghost smart-switch';
    toggle.setAttribute('role','switch');
    toggle.setAttribute('aria-label','SMART · AI 작업 진행률');
    toggle.title='AI가 현재 요청의 예상 진행률과 작업 내용을 보고합니다. 활성화하면 추가 토큰이 사용됩니다.';
    toggle.setAttribute('aria-description',toggle.title);
    toggle.innerHTML='SMART <i></i><b>OFF</b>';
    const top = $('#bar .session-views') || $('#bar');
    const rail = shell.parentElement.querySelector('.api-chat-workspace > .pv-rail');
    const narrow = matchMedia('(max-width:760px)');
    const place=()=> (rail && narrow.matches ? rail : top).append(toggle);
    place();
    narrow.addEventListener('change',place);
    let seq=0, offline=false, saving, refreshPending=false, data={available:!!target.draft,enabled:false};
    const scroll=$('.chat-scroll',shell);
    const adjust=()=>{
      const available=shell.clientHeight-Array.from(shell.children).reduce((h,n)=>n===scroll||n===host?h:h+n.offsetHeight,0);
      host.style.setProperty('--space',Math.max(0,available)+'px');
      host.classList.toggle('tight',available<285);
    };
    const size=new ResizeObserver(adjust);
    for (const el of [shell,...shell.children]) if(el!==scroll && el!==host) size.observe(el);
    let hint;
    const paint=()=>{
      toggle.hidden=!data.available;
      toggle.setAttribute('aria-checked',String(data.enabled));
      $('b',toggle).textContent=data.enabled?'ON':'OFF';
      if (data.enabled) adjust();
      const stick=scroll && scroll.clientHeight && ChatFeed.atEnd(scroll) && !ChatFeed.locked(scroll);
      view.paint(data,offline);
      hint?.(data,offline);
      if (stick) scroll.scrollTop=scroll.scrollHeight;
    };
    async function refresh(event) {
      if (!host.isConnected || target.draft || !matches(target,data.key,event)) return;
      if (saving) { refreshPending=true; return; }
      const at=++seq;
      try {
        const next=await read(target);
        if (at!==seq || !host.isConnected || next.available===undefined) return;
        if (!offline && next.key===data.key && data.updatedAt===next.updatedAt) return;
        data=next;
        offline=false;
      } catch {
        if (at!==seq || !host.isConnected) return;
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
        data=await api(url,{method:'POST',body:{...target,enabled},requireOk:true});
        offline=false;
      } catch (error) {
        data=prev;
        throw error;
      } finally { toggle.disabled=false; paint(); }
    }
    toggle.onclick=async()=>{
      const enabled=!data.enabled;
      if (enabled) toast('다음 요청부터 AI가 진행률을 보고하며 추가 토큰이 사용됩니다.');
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
      if (data.enabled && !document.hidden && !target.draft) void refresh();
    };
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pageshow',resume);
    const clock=setInterval(()=>{
      if (!host.isConnected) return clearInterval(clock);
      if (document.hidden) return;
      if (offline && !data.enabled && ++ticks%5===0) void refresh();
      if (!data.enabled) return;
      view.tick();
      if (++ticks%5===0 && (offline || !state.chatEventsOnline?.() || ticks%30===0)) void refresh();
    },1000);
    active={refresh,attach(other,listener){
      if (target.draft || !host.isConnected) return false;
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
      size.disconnect(); narrow.removeEventListener('change',place); seq++; clearInterval(clock); host.remove(); toggle.remove();
    },
      disconnected(){offline=true;paint();}, ready:()=>saving,
      enabled:()=>!!data.enabled, async bind(sessionId){target={sessionId};await persist(true);} };
    return active;
  }
  return {mount,reset,watch,ready:()=>active?.ready(),
    refresh(e){void preview?.refresh(e);return active?.refresh(e);},
    disconnect(){preview?.disconnect();active?.disconnected();}};
})();
