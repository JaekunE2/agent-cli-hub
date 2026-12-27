// One read-only feed per visible conversation. Polling remains the fallback.
function chatAnswerFeed(container, host, current) {
  let ws, key, retryAt=0, retry=0, answer='', recorded='', since=0, frame=0;
  function paint() {
    if(frame) cancelAnimationFrame(frame);
    frame=0;
    const bubble=host.querySelector('.msg-live .msg-bubble');
    if (!bubble || bubble.querySelector('[data-prompt-card]')) return;
    let pre=bubble.querySelector('[data-answer-stream]');
    const show=!!answer && (!recorded || recorded!==answer.replace(/\s+/g,''));
    if (show!==!!pre) {
      const label=host.querySelector('[data-answer-wait]');
      if (label) {
        label.textContent=show?'응답 중':'응답 대기 중';
        window.hubStyleFx?.status(label.parentElement,show?'streaming':'thinking');
      }
    }
    if (!show) {
      pre?.remove();
      return;
    }
    const reveal = !pre && document.documentElement.dataset.theme==='matrix' &&
      ChatFeed.atEnd(container) && !ChatFeed.locked(host);
    if (!pre) {
      pre=document.createElement('pre');
      pre.className='chat-live-pre';
      pre.dataset.answerStream='';
      pre.setAttribute('aria-label','작성 중인 답변');
      bubble.append(pre);
    }
    const node=pre.firstChild;
    if (node?.data===answer || ChatFeed.locked(pre)) return;
    const follow=!node || ChatFeed.atEnd(pre);
    if (!node) pre.textContent=answer;
    else if (answer.startsWith(node.data)) node.appendData(answer.slice(node.length));
    else node.data=answer;
    if (follow) pre.scrollTop=pre.scrollHeight;
    if (reveal) pre.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function close() {
    if (!key && !ws && !frame && !answer) return;
    clearTimeout(retry);
    retry=0;
    const old=ws;
    ws=null;
    key=answer='';
    since=retryAt=0;
    old?.close();
    document.removeEventListener('visibilitychange',close);
    paint();
  }
  function sync(term,info,tail) {
    if (!term || document.hidden || !current()) return close();
    // A missed status read cannot invalidate an independent stream for the same terminal.
    const ok=info?.ok;
    if (!ok) {
      if (key!==term.id+'-'+term.startedAt) return close();
      info=term;
    } else if (!info.answerStream || !info.startedAt || (term.startedAt && term.startedAt!==info.startedAt)) return close();
    const next=term.id+'-'+info.startedAt;
    if (key!==next) close();
    recorded=tail?.role==='assistant'?String(tail.text).replace(/\s+/g,''):'';
    if (info.lastInputAt>since) {answer='';since=info.lastInputAt;}
    paint();
    if (ws || retry || !ok || retryAt>Date.now() || navigator.onLine===false) return;
    key=next;
    document.addEventListener('visibilitychange',close);
    connect(term.id,info.startedAt);
  }
  function connect(id,start) {
    const url=new URL('/ws/term',location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    url.search=new URLSearchParams({id,start,preview:1,answer:1,delta:1});
    const socket=ws=new WebSocket(hubAuthUrl(url.href));
    socket.onclose=()=>{
      if(ws!==socket) return;
      ws=null;
      // Retry a dropped feed once, then leave recovery to normal status reads.
      const now=Date.now();
      if (navigator.onLine===false) {retryAt=0;return;}
      if (now>=retryAt && current()) {
        retry=setTimeout(()=>{
          retry=0;
          if (document.hidden || !current(id,start)) return close();
          if (navigator.onLine===false) {retryAt=0;return;}
          connect(id,start);
        },300);
      }
      retryAt=now+3000;
    };
    socket.onmessage=e=>{
      if(ws!==socket) return;
      if(!current() || !container.isConnected) return close();
      const msg=JSON.parse(e.data);
      if(msg.type!=='answer' || msg.at<since) return;
      if (typeof msg.delta==='string') {
        if (msg.offset!==answer.length || msg.at>since) return socket.close();
        answer+=msg.delta;
      } else answer=msg.text;
      if (msg.at>since) since=msg.at;
      frame ||= requestAnimationFrame(paint);
    };
  }
  return {sync,close,paint};
}
