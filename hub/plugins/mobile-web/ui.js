// Mobile web plugin UI: registers the service worker (HTTPS only), handles things shared to the installed hub
// (?open=share), and lets the phone pick what to do with them.
'use strict';
function watchHubPush(flag,push,opted,invalidate) {
  let pending,wake=false;
  function verify(changed=false) {
    if (pending && !changed) { wake=true; return; }
    wake=false;
    pending=null;
    // Invalidate before checking. An older failed read must not undo a newer opt-in.
    invalidate();
    if (!push.refresh && (!opted() || !isSecureContext || !navigator.serviceWorker ||
        window.Notification?.permission!=='granted' || desktopInvoke)) return;
    const task=pending=push.refresh ? push.refresh(!changed) : push.load(!changed);
    task.catch(()=>{}).finally(()=>{
      if (pending!==task) return;
      pending=null;
      // Online may arrive before the offline request fails.
      if (wake && opted() && !push.enabled()) verify();
    });
  }
  window.addEventListener('storage',e=>{ if (e.key===flag || e.key===null) verify(true); });
  // A reload can start on the navigation fallback while the push worker installs.
  const sw=navigator.serviceWorker;
  let previous=sw?.controller?.scriptURL;
  sw?.addEventListener('controllerchange',()=>{
    const current=sw.controller?.scriptURL;
    if (previous && previous!==current) verify();
    previous=current;
  });
  window.addEventListener('online',()=>verify());
  window.addEventListener('pageshow',e=>{ if (e.persisted) verify(); });
  verify();
}

async function hubPushWorker(signal) {
  const reg=await hubNotificationWorker(signal);
  const route=hubRelayPrefix ? hubRelayPrefix+'/sw.js' : '/plugins/mobile-web/sw.js';
  if (!reg.active || new URL(reg.active.scriptURL).pathname!==route) throw Error('worker');
  return reg;
}

let relayNotificationWorker;
function hubNotificationWorker(signal=AbortSignal.timeout(9000)) {
  return Promise.race([connectNotificationWorker(),new Promise((_,reject) =>
    signal.addEventListener('abort',()=>reject(Error('worker')),{once:true}))]);
}
async function connectNotificationWorker() {
  const scope = hubRelayPrefix + '/';
  if (hubRelayPrefix) {
    if (!/^\/h\/[a-z0-9-]{4,40}\/$/i.test(scope) || location.pathname !== scope) throw Error('worker');
    relayNotificationWorker ||= navigator.serviceWorker.register(scope + 'sw.js', {scope, updateViaCache:'none'})
      .catch(() => { relayNotificationWorker = null; throw Error('worker'); });
    await relayNotificationWorker;
  }
  const reg = await navigator.serviceWorker.ready;
  if (reg.scope !== location.origin + scope) throw Error('worker');
  return reg;
}

(function registerSw() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return; // plain http (e.g. a Tailscale IP): no SW, no share target
  // Direct connections share app-core's worker. Relay registration is on demand.
  navigator.serviceWorker.addEventListener('message', async e => {
    if (e.data?.type !== 'hub-push-open' || !e.source || e.source !== navigator.serviceWorker.controller) return;
    const match = /^(term|structured|gemini|recent):([\w.-]{1,200})$/.exec(e.data.target);
    if (!match) return;
    const [,kind,id] = match;
    if (kind==='term' && !terminalExists(id)) await refreshOverview();
    if (kind==='term' && !terminalExists(id)) return toast('종료된 터미널입니다.');
    if (state.sel.kind !== kind || String(state.sel.id) !== id || state.tab !== 'chat') select({kind,id},'chat');
    if (kind==='term' && e.data.replyId) window.HubSessionPush?.openReply?.(e.data);
  });
  // Android Chrome refuses `new Notification()` in a page ("use ServiceWorkerRegistration.showNotification"):
  // the hub's completion notifications go through the service worker there
  const N = window.Notification;
  if (typeof N !== 'function') return;
  function HubNotification(title, opts = {}) {
    try { return new N(title, opts); } catch {
      hubNotificationWorker().then((r) => r.showNotification(title, { ...opts, data: opts.data || { url: location.pathname + location.search + location.hash } })).catch(() => {});
      return { close() {}, addEventListener() {}, set onclick(_) {} };
    }
  }
  Object.defineProperty(HubNotification, 'permission', { get: () => N.permission });
  HubNotification.requestPermission = (...a) => N.requestPermission(...a);
  window.Notification = HubNotification;
})();

const shareMetaKey='/__share/meta';
async function sharedItems(key){
  if(!('caches' in window))return;
  const cache=await caches.open('hub-share');
  const keys=(await cache.keys()).map(k=>new URL(k.url).pathname)
    .filter(k=>k===shareMetaKey||k.startsWith(shareMetaKey+'/')).sort().reverse();
  if(!keys.length)return;
  const active=key||keys[0], response=await cache.match(active);
  if(response)return {cache,keys,active,meta:await response.json()};
}

function sharedChatTargets(){
  const targets=[];
  for(const t of state.terms){
    if(t.exited!==null||t.hibernation||t.projectTask||!t.agent||t.agent==='shell'||isEphemeralTerm(t))continue;
    targets.push({kind:'term',id:t.id,start:t.startedAt,label:`${termLabel(t)} · t:${t.id}`});
  }
  for(const s of state.recent||[]){
    const id=s.sessionId;
    if(!/^(chat|gemini)-/.test(id))continue;
    targets.push({kind:id.startsWith('chat-')?'structured':'gemini',id,label:`${sessionLabel(s)} · ${s.agent||'API'}`});
  }
  return targets;
}

async function copyIntoSharedDraft(target,text,drawer){
  const {kind,id}=target;
  const valid=()=>kind!=='term'||sharedChatTargets().some(t=>t.kind===kind&&t.id===id&&t.start===target.start);
  if(!valid())return false;
  const matches=()=>state.sel.kind===kind&&state.sel.id===id;
  const field=()=>$('#view .chat-reply-in textarea')||$('#view [data-chat-prompt]');
  if(!matches()||!field()?.getClientRects().length)await select({kind,id},'chat');
  const gen=viewGen;
  for(let i=0;i<50 && drawer.isConnected&&matches()&&gen===viewGen;i++){
    const input=field();
    if(input?.getClientRects().length && !input.disabled&&!input.readOnly && valid()){
      const next=[input.value,text].filter(Boolean).join('\n\n');
      if(input.maxLength>0 && next.length>input.maxLength)return false;
      input.value=next;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      drawer.close();
      input.focus();
      return true;
    }
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  return false;
}

async function openShareDrawer(key){
  const got=await sharedItems(key).catch(()=>null);
  if(!got)return toast('공유된 항목이 없습니다',4000);
  const {cache,meta,active,keys}=got;
  const files=meta.files||[];
  const note=[meta.title,meta.text,meta.url].filter(Boolean).join('\n');
  const audio=f=>/^audio\//.test(f.type)||/\.(m4a|mp3|wav|ogg|aac|amr|3gp|flac|opus)$/i.test(f.name);
  const targets=sharedChatTargets();
  const content=()=>[note,...files.map(f=>f.saved)].filter(Boolean).join('\n');
  const body=`<div class="ops-stack mobile-share">
    ${keys.length>1?`<label>받은 공유<select data-share-id>${keys.map((k,i)=>`<option value="${i}" ${k===active?'selected':''}>${i+1} · ${k===shareMetaKey?'이전 공유':esc(new Date(+k.split('/').pop().split('-')[0]).toLocaleString())}</option>`).join('')}</select></label>`:''}
    ${note?`<pre>${esc(note)}</pre>`:''}
    ${files.length?`<div>저장 위치 · Hub PC / uploads / 날짜별 폴더</div>
      ${files.map((f,i)=>`<div class="ops-row"><span>${i+1}. ${esc(f.name)} · ${f.size==null?'용량 미상':f.size<1024?`${Number(f.size)} B`:fmtSize(f.size)}</span>
        <small data-item="${i}"></small>
        <button class="btn-sm" data-retry="${i}" hidden>다시 시도</button></div>`).join('')}
      <div class="ops-toolbar"><button class="primary" data-sh="upload">허브 PC에 올리기</button>
      ${state.callDigest&&files.some(audio)?'<button data-sh="calls">통화 녹음으로 올리기</button>':''}</div>`:''}
    <div class="share-next">
      <button data-sh="copy">내용·경로 복사</button>
      <label>초안을 넣을 대화<select data-sh-target>
        <option value="">세션 선택</option>${targets.map((t,i)=>`<option value="${i}">${esc(t.label)}</option>`).join('')}
      </select></label>
      <button data-sh="draft">대화 초안으로 넣기</button>
    </div>
    <small class="ums">버릴 때까지 공유 내용이 이 기기에 남습니다.</small>
    <span id="shOut" role="status"></span>
    <button class="ghost" data-sh="drop">이 공유 버리기</button></div>`;
  let busy=false;
  const d=openDrawer({title:'공유받은 항목',bodyHTML:body,width:480,focus:true,beforeClose:()=>!busy});
  const out=$('#shOut',d),sel=$('[data-sh-target]',d);
  const paint=()=>{
    files.forEach((f,i)=>{
      $(`[data-item="${i}"]`,d).textContent=f.saved?`저장 완료 · ${f.saved}`:f.error||'대기';
      $(`[data-retry="${i}"]`,d).hidden=!f.error||!!f.saved;
    });
    for(const b of d.querySelectorAll('.mobile-share :is(button,select)'))b.disabled=busy;
    for(const b of d.querySelectorAll('[data-sh=upload],[data-sh=calls]'))b.disabled=busy||!files.some(f=>!f.saved&&(b.dataset.sh==='upload'||audio(f)));
    $('.share-next',d).hidden=!content();
    $('[data-sh=draft]',d).disabled=busy||!sel.value;
    sel.disabled=busy||!targets.length;
  };
  sel.onchange=paint;
  const switcher=$('[data-share-id]',d);
  if(switcher)switcher.onchange=()=>{if(d.close())void openShareDrawer(keys[+switcher.value]);};
  d.addEventListener('click',async e=>{
    const b=e.target.closest('[data-sh],[data-retry]');
    if(!b||busy)return;
    const {sh,retry}=b.dataset;
    if(sh==='copy')return copyText(content(),b);
    if(sh==='draft'){
      if(!sel.value)return;
      b.disabled=true;
      try{if(await copyIntoSharedDraft(targets[+sel.value],content(),d))return;}catch{}
      b.disabled=false;out.textContent='이 대화에 넣을 수 없습니다. 다른 세션을 선택하거나 내용을 복사하세요.';return;
    }
    if(sh==='drop'){
      if(!await confirmHubMessage('이 기기에서 받은 공유를 버릴까요? Hub PC에 저장한 파일은 유지됩니다.'))return;
      for(const f of files)await cache.delete(f.key);
      await cache.delete(active);
      d.close();
      if(keys.length>1)void openShareDrawer();
      return;
    }
    busy=true;paint();
    try{
      for(const [i,f] of files.entries()){
        if(f.saved || (retry!=null && i!==+retry) || (sh==='calls'&&!audio(f)))continue;
        const calls=retry!=null?f.calls:sh==='calls';
        f.calls=calls;
        out.textContent=`${i+1}. ${f.name} · 업로드 중…`;
        try{
          const stored=await cache.match(f.key);
          if(!stored)throw Error('기기에 파일이 없습니다. 다시 공유하세요.');
          const date=new Date(f.lastModified||meta.at||Date.now()).toLocaleDateString('sv-SE');
          const target=calls?`/api/calls/upload?date=${encodeURIComponent(date)}&`:'/api/upload?';
          const response=await fetch(target+'name='+encodeURIComponent(f.name),{method:'POST',headers:{'x-token':TOKEN},signal:AbortSignal.timeout(120000),body:await stored.blob()});
          const result=await response.json();
          if(!response.ok||result.error)throw Error(result.error||`HTTP ${response.status}`);
          f.saved=result.path||result.saved||f.name;
          delete f.error;
        }catch(error){f.error=`${calls?'통화 녹음':'파일'} · ${error.message}`;}
        paint();
        await cache.put(active,new Response(JSON.stringify(meta),{headers:{'content-type':'application/json'}}));
        if(f.saved)await cache.delete(f.key);
      }
      out.textContent=`저장 완료 ${files.filter(f=>f.saved).length} · 실패 ${files.filter(f=>f.error).length}`;
    }catch{out.textContent='공유 상태를 저장하지 못했습니다. 다시 올리기 전 저장 위치를 확인하세요.';}
    finally{busy=false;paint();}
  });
  paint();
}

HubPlugins.register({
  id: 'mobile-web',
  nav: [],
  views: {},
  open(param) {
    if (param !== 'share') return false;
    setTimeout(openShareDrawer, 300);
    return true;
  },
});
