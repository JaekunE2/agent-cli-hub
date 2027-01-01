(() => {
  const bus = desktopInvoke && new BroadcastChannel('ach-mini');
  let dialog, frame;
  const prefix='ach-mini:';
  function inline(){
    if(dialog?.open)return;
    dialog=document.createElement('dialog');
    dialog.style.cssText='padding:0;border:none;background:var(--panel);border-radius:16px;width:min(390px,94vw);height:min(600px,90dvh);overflow:hidden';
    dialog.setAttribute('aria-label','미니 허브 · 메모');
    frame=document.createElement('iframe');
    frame.title='미니 허브';
    frame.src='/mini.html#home';
    frame.style.cssText='border:0;width:100%;height:100%;display:block';
    dialog.append(frame);
    const opened=dialog;
    dialog.onclose=()=>opened.remove();
    document.body.append(dialog);
    dialog.showModal();
    frame.focus();
  }
  window.openMiniHub=()=>desktopInvoke?desktopInvoke('window_action',{action:'note:home'}).catch(inline):inline();
  const request=t=>JSON.stringify([t.startedAt,t.sessionId,t.lastInputAt,t.smartSubmission?.at,t.smartSubmission?.id]);
  const approval=t=>t.responseKind==='approval'||['permission','confirmation','folder-trust'].includes(t.startupBlock);
  const delivered=new Map();
  window.addEventListener('hub:turn-done',({detail})=>{
    if(detail?.nextState!=='idle'||state.hubDown)return;
    const t=state.terms.find(t=>String(t.id)===detail.termId&&t.sessionId===detail.sessionId);
    if(!t||t.exited!==null||t.queuedChatCount||t.restoring||t.needsInput||t.startupBlock||
       t.responseKind==='selection'||approval(t)||termStateOf(t)!=='idle')return;
    const outcome=interruptedTerm(t);
    const start=Math.max(t.lastInputAt||0,t.smartSubmission?.at||0);
    const done=t.turnEndedAt>Math.max(t.startedAt||0,start)||t.directOutcome==='done'||
      terminalProgress.outcome(t)==='done'||(t.observedTurn==='done'&&t.lastOutputAt>start);
    if(outcome&&outcome!=='failed')return;
    if(!outcome&&(!done||termCompletionSeen(t)))return;
    if(typeof sessionGroupForEntry==='function'&&sessionGroupForEntry({kind:'term',item:t})?.muteCompletion)return;
    const id=String(t.id),kind=outcome?'error':'done',stamp=request(t);
    const key=JSON.stringify([stamp,kind,t.turnEndedAt||0]);
    if(delivered.get(id)===key)return;
    delivered.set(id,key);
    const end=t.turnEndedAt||Date.now();
    // Let the existing completion handler update unread state before sending the snapshot.
    queueMicrotask(()=>{
      if(!bus&&!dialog?.open)return;
      const message={sessions:sessions(),notice:{id,kind,stamp,seconds:start&&end>start?Math.floor((end-start)/1000):0}};
      bus?.postMessage(message);
      if(dialog?.open)frame.contentWindow.postMessage(message,location.origin);
    });
  });
  function sessions(){
    return (state.terms||[]).filter(t=>t.exited===null).map(t=>{
      const m=termStatusMeta(t);
      return {id:String(t.id),title:termOwnTitle(t)||t.sessionName||t.agent+' #'+t.id,
        agent:t.agent,stamp:request(t),approval:approval(t)&&!t.startupHandling,
        cwd:t.cwd,started:t.startedAt,label:m.shortLabel,busy:m.state==='busy',wait:!!m.needsInput,
        unread:state.unreadTerms.has(String(t.id))};
    }).sort((a,b)=>Number(b.wait)-Number(a.wait)||Number(b.busy)-Number(a.busy));
  }
  async function receive(data,reply){
    const {action,id,term}=data||{};
    if(action==='status')return reply({sessions:sessions(),down:state.hubDown});
    if(action==='close')return dialog?.close();
    if(!['open','term','task','event','wiki','ai','usage','calendar','gpu'].includes(action))return;
    const t=state.terms.find(t=>String(t.id)===term && t.exited===null);
    if(data.stamp&&(!t||request(t)!==data.stamp))return reply({error:'세션이 변경되었습니다. 작업 목록을 확인하세요.'});
    if(['ai','term'].includes(action)&&!t)return reply({error:'연결할 실행 세션을 선택하세요.'});
    const n=JSON.parse(localStorage.getItem(prefix+id)||'{}');
    if(action==='ai'&&(t.startedAt!==n.started||String(t.id)!==n.term))return reply({error:'세션이 변경되었습니다. 다시 연결하세요.'});
    const text=[n.title,n.body].filter(Boolean).join('\n');
    const title=n.title||n.body?.split('\n')[0]||'메모';
    dialog?.close();
    if(action==='task')return calTaskDialog(todayStr(),{title});
    if(action==='event')return calEventDialog({title,note:n.body});
    if(action==='wiki')return openSharedLibrary({draft:{title,text}});
    if(['calendar','usage','gpu'].includes(action))return select({kind:action});
    if(!t)return;
    select({kind:'term',id:t.id},'chat');
    if(action!=='ai')return;
    for(let i=0;i<40;i++){
      await new Promise(r=>setTimeout(r,100));
      if(state.sel.kind!=='term'||String(state.sel.id)!==term)return;
      const input=[...document.querySelectorAll('#view .chat-reply-in textarea:not(:disabled):not([readonly])')].find(el=>el.offsetWidth);
      if(!input)continue;
      input.value+=(input.value?'\n':'')+text;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.focus();
      return;
    }
    alert('입력창을 열 수 없어 초안을 넣지 못했습니다. 메모는 유지됩니다.');
  }
  if(bus)bus.onmessage=e=>receive(e.data,x=>bus.postMessage(x));
  window.addEventListener('message',e=>{
    if(e.origin===location.origin&&e.source&&e.source===frame?.contentWindow)
      receive(e.data,x=>e.source.postMessage(x,location.origin));
  });
  if(bus)for(const key of Object.keys(localStorage)){
    if(key.startsWith('ach-mini-open:'))desktopInvoke('window_action',{action:'note:'+key.slice(14)}).catch(()=>{});
  }
})();
