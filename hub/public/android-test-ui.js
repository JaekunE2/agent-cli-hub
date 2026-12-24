'use strict';

function openAndroidTestDevice(attach, phoneId) {
  const generation=viewGen;
  const term=state.sel.kind==='term'&&state.terms.find(t=>String(t.id)===String(state.sel.id));
  const recent=state.sel.id&&recentSession(state.sel.id);
  const target=term?`${termLabel(term)} · t:${term.id}`:recent?sessionLabel(recent):$('#bar h2')?.textContent||state.sel.id||'현재 대화';
  const drawer = openDrawer({ title: phoneId?'휴대폰 화면 조작':'Android 테스트 기기', width: 480, focus: true,
    bodyHTML: `<div class="sandbox-desktop device-view">
      <p role="status" data-device-status>연결된 기기를 찾는 중…</p>
      <label hidden>기기<select aria-label="Android 기기" disabled></select></label>
      <strong class="device-name"></strong>
      <span class="ums" data-device-help></span>
      <div class="ops-toolbar">
        <button type="button" data-device-reload>목록 갱신</button>
        <button type="button" class="primary" data-device-open hidden>연결</button>
        <button type="button" data-device-close hidden>기기 연결 끊기</button>
      </div>
      <button type="button" class="ghost btn-sm" data-device-zoom aria-pressed="false" hidden>화면 확대</button>
      <img alt="Android 화면" draggable="false" hidden>
      <div data-device-actions hidden>
        <form><label>기기에서 열 주소<input name="address" type="url" required maxlength="500"></label>
          <button type="submit" class="btn-sm">열기</button></form>
        <button type="button" class="btn-sm" data-device-back>기기에서 뒤로</button>
        <div class="device-target" ${attach?'':'hidden'}>
          <span>대화 초안 · ${esc(target)}</span>
          <button type="button" data-device-attach>현재 화면 첨부</button></div></div>
      <p><a href="https://developer.android.com/tools/adb#Enabling" target="_blank" rel="noopener noreferrer">USB 연결과 디버깅 승인 안내</a></p>
    </div>`,
    onClose: () => {
      clearTimeout(timer);
      controller.abort();
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      if (token) void post({ action: 'close', token }, { keepalive: true }).catch(() => {});
    },
  });
  const image = $('img', drawer), status = $('[data-device-status]', drawer), device = $('select', drawer);
  const connect = $('[data-device-open]', drawer), refresh = $('[data-device-reload]', drawer);
  const actions = $('[data-device-actions]', drawer), add = $('[data-device-attach]', drawer);
  const controller = new AbortController();
  const post = (body, options = {}) => api('/api/test-device', { method: 'POST', body, requireOk: true, ...options });
  let token, timer, imageUrl, frame, pointer, pending, busy = false;
  const showError = error => { if (drawer.isConnected) status.textContent = error.message; };
  const again = (wait = 700) => { clearTimeout(timer); timer = setTimeout(poll, wait); };
  function release() {
    busy = false;
    if (!pending) return;
    const next = pending;
    pending = null;
    if (drawer.isConnected) void input(next);
  }
  async function screen() {
    const response = await fetch('/api/test-device?screen=1', { headers: { 'x-token': TOKEN, 'x-device-session': token },
      cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error((await response.json()).error || '기기 화면을 읽지 못했습니다.');
    frame = await response.blob();
    if (!drawer.isConnected) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    image.src = imageUrl = URL.createObjectURL(frame);
    image.hidden = false;
    if(status.textContent!=='기기 화면 연결됨')status.textContent='기기 화면 연결됨';
  }
  async function poll() {
    if (!drawer.isConnected || !token) return;
    if (document.hidden || pointer || busy) { again(); return; }
    busy = true;
    try { await screen(); again(); }
    catch (error) {
      showError(error);
      await detach();
      connect.disabled=device.disabled=false;
    } finally { release(); }
  }
  const zoom=$('[data-device-zoom]',drawer);
  zoom.onclick=()=>{
    const large=image.classList.toggle('large');
    zoom.setAttribute('aria-pressed',String(large));
    zoom.textContent=large?'화면 맞춤':'화면 확대';
  };
  const help=$('[data-device-help]',drawer), name=$('.device-name',drawer), disconnect=$('[data-device-close]',drawer);
  device.onchange=()=>{name.textContent=device.selectedOptions[0]?.textContent||'';};
  async function list(){
    refresh.disabled=device.disabled=connect.disabled=true;
    try{
      const {devices:all}=await api('/api/test-device',{requireOk:true,signal:controller.signal});
      if(!drawer.isConnected)return;
      const devices=phoneId?all.filter(d=>d.id===phoneId):all;
      const current=device.value;
      device.replaceChildren();
      const ready=devices.filter(r=>r.state==='device');
      for(const row of devices){
        const label=row.label===row.id?row.id:`${row.label} · ${row.id}`;
        const extra=row.state==='unauthorized'?' · 승인 필요':row.state==='device'?'':' · 오프라인';
        const option=new Option(label+extra,row.id);
        option.disabled=row.state!=='device';
        device.add(option);
      }
      const first=ready.find(r=>r.id===current)||ready[0];
      device.value=first?.id||'';
      device.disabled=device.parentElement.hidden=connect.disabled=connect.hidden=!first;
      device.parentElement.hidden=devices.length<=1||!first;
      device.onchange();
      const auth=devices.some(d=>d.state==='unauthorized');
      status.textContent=first?'연결 가능':phoneId?'선택한 휴대폰을 다시 연결하세요.':auth?'휴대전화에서 USB 디버깅을 승인하세요.':'데이터 USB 케이블로 휴대전화를 연결하세요.';
      help.textContent=first?'선택한 기기의 화면이 표시됩니다. 터치와 주소 열기로 조작할 수 있습니다.'+(attach?' 화면을 대화 초안에 첨부할 수 있습니다.':'')
        :'1. USB 연결 → 2. 휴대전화 승인 → 3. 목록 갱신';
    }catch(error){showError(error);}
    finally{refresh.disabled=false;}
  }
  async function detach(){
    clearTimeout(timer);
    image.hidden=actions.hidden=disconnect.hidden=zoom.hidden=true;
    const prev=token;
    token=pending=pointer=frame=null;
    if(prev)await post({action:'close',token:prev}).catch(()=>{});
    refresh.hidden=connect.hidden=device.parentElement.hidden=help.hidden=false;
  }
  disconnect.onclick=async()=>{
    if(busy)return;
    busy=true;
    await detach();
    await list();
    release();
  };
  refresh.onclick = () => { if (!busy) void list(); };
  connect.onclick = async () => {
    if (busy || !device.value) return;
    clearTimeout(timer);
    busy = true;
    connect.disabled=device.disabled=refresh.disabled=true;
    try {
      status.textContent='기기 연결 중…';
      ({ token } = await post({ action: 'open', id: device.value }, { signal: controller.signal }));
      await screen();
      connect.hidden=device.parentElement.hidden=refresh.hidden=help.hidden=true;
      actions.hidden=disconnect.hidden=zoom.hidden=false;
      add.hidden = !attach;
      again();
    } catch (error) { await detach(); connect.disabled=device.disabled=false; showError(error); }
    finally { refresh.disabled=false; release(); }
  };
  async function input(data) {
    if (!token || image.hidden) return;
    if (busy) { pending = data; return; }
    clearTimeout(timer);
    busy = true;
    status.textContent = '기기에 입력 전달 중…';
    try { await post({ action: 'input', token, ...data }, { signal: controller.signal }); again(180); }
    catch (error) { showError(error); again(1800); }
    finally { release(); }
  }
  function point(event) {
    const rect = image.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) };
  }
  image.onpointerdown = event => {
    if (pointer || !image.complete || event.button !== 0) return;
    image.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, width: image.naturalWidth, height: image.naturalHeight, ...point(event) };
  };
  image.onpointerup = event => {
    if (pointer?.id !== event.pointerId) return;
    const { x, y, width, height } = pointer;
    pointer = null;
    const end = point(event);
    const moved = Math.hypot(end.x - x, end.y - y) > 0.02;
    void input({ x, y, width, height, ...(moved && { x2: end.x, y2: end.y }) });
  };
  image.onpointercancel = image.onlostpointercapture = () => { pointer = null; };
  const address = $('form', actions);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) address.elements.address.value = location.origin;
  address.onsubmit = event => {
    event.preventDefault();
    void input({ url: address.elements.address.value });
  };
  $('[data-device-back]', drawer).onclick = () => input({ key: 'back' });
  add.onclick = async () => {
    if (!frame || !attach || add.disabled) return;
    if(generation!==viewGen){status.textContent='대화가 변경되었습니다. 첨부할 대화에서 기기를 다시 여세요.';return;}
    add.disabled = true;
    try { await attach(new File([frame], 'android-screen.png', { type: 'image/png' })); drawer.close(); }
    catch (error) { showError(error); }
    finally { add.disabled = false; }
  };
  void list();
}

function hudVoiceInput(w,request){
  const doc=w.document,get=id=>doc.getElementById(id);
  const recognized=new WeakMap();
  const stopAnswer=text=>/^\s*\[STOP\]\s*(?:작업을\s*종료합니다[.!]?)?\s*$/i.test(text||'');
  const json=data=>new w.Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
  let current='',lastReply,shownRev;
  function showQuestion(){
    if(!lastReply||!shownRev||lastReply.before===shownRev)return;
    const bubble=doc.querySelector('#transcript .bubble:last-child');
    const question=bubble?.previousElementSibling;
    if(question?.classList.contains('user')&&question.textContent==='음성 메시지'&&
        bubble.classList.contains('assistant')&&bubble.textContent.trim()===lastReply.answer){
      question.textContent=lastReply.text;
      lastReply=undefined;
    }
  }
  function show(text,note){
    current=text;
    let line=get('hudRecognized');
    const anchor=get('engineName')||get('hint');
    if(!line&&anchor){
      line=doc.createElement('div');
      line.id='hudRecognized';line.setAttribute('role','status');
      line.style.cssText='font-size:14px;white-space:pre-line;overflow-wrap:anywhere;max-height:7em;overflow:auto';
      anchor.after(line);
    }
    if(line)line.textContent=[text?'인식한 말 · '+text:'',note].filter(Boolean).join('\n');
  }
  function retry(text,note){
    const input=get('draft');
    if(text&&input&&!input.value.trim()&&text.length<=input.maxLength){
      input.value=text;input.dispatchEvent(new w.Event('input',{bubbles:true}));
      note+=' 입력창에서 문장을 확인해 주세요.';
    }
    show(text,note);
    return json({kind:'notice',text:note});
  }
  async function transcribe(opts){
    const response=await request('./recognize',opts);
    if(response.ok&&typeof opts.body==='object'&&opts.body){
      const result=await response.clone().json();
      if(!recognized.has(opts.body))recognized.set(opts.body,result);
    }
    return response;
  }
  async function chat(opts){
    const {body,signal}=opts;
    const model=get('model')?.value||'auto';
    const prior=recognized.get(body);
    show('','말씀하신 내용을 확인하고 있어요…');
    try{
      if(!prior){
        const r=await transcribe({method:'POST',body,signal,headers:{'x-signal':'1','x-model':model,'content-type':'application/octet-stream'}});
        if(!r.ok)return retry('',r.status===429?'인식기가 사용 중입니다. 잠시 후 다시 말씀해 주세요.':'음성 인식 실패 · 다시 말씀해 주세요.');
      }
      const result=recognized.get(body);
      const [evidence,vocab]=await Promise.all(['evidence','vocab'].map(name=>import(new URL('./'+name+'.mjs',w.location.href).href)));
      signal?.throwIfAborted();
      let text=vocab.applyVocab(String(result?.text||'').trim());
      if(!text||evidence.unusable(text)||stopAnswer(text))return retry('','말을 인식하지 못했습니다. 다시 말씀해 주세요.');
      if(evidence.isStopWord(text,get('stopWake')?.value,false)){
        show(text,'마이크 듣기를 종료했습니다.');
        return json({kind:'stop'});
      }
      if(prior)text=evidence.afterWake(text,get('wake')?.value||'',!!get('wakeFuzzy')?.checked)??text;
      if(!text)return retry('','질문을 말씀해 주세요.');
      show(text,'답변을 기다리고 있어요…');
      const headers={...opts.headers,'x-mode':'reply','content-type':'application/json'};
      delete headers['x-end-word'];
      const reply=()=>request('./direct',{...opts,headers,body:JSON.stringify({text})});
      const slow=w.setTimeout(()=>show(text,'AI 답변이 늦어지고 있어요. 다시 말하지 않아도 됩니다.'),12000);
      let response,local=false;
      try{
        response=await reply();
        if(response.status===503&&headers['x-model']==='omni'&&headers['x-revision']&&
            get('voiceMode')?.value==='omni'&&doc.querySelector('#voiceMode option[value="kanana"]:enabled')){
          const check=await request('./channel',{method:'POST',signal,headers:{'x-signal':'1','content-type':'application/json'},body:JSON.stringify({op:'home'})});
          const room=check.ok?await check.json():null;
          if(room?.rev===headers['x-revision']&&!room.target&&!room.links?.length&&!room.choices?.length&&room.state!=='work'){
            signal?.throwIfAborted();
            w.clearTimeout(slow);
            show(text,'Omni 연결 실패 · 허브 PC의 Kanana로 답변 중…');
            local=true;
            headers['x-model']='kanana';
            response=await reply();
          }
        }
      }finally{w.clearTimeout(slow)}
      if(!response.ok)return retry(text,'답변을 받지 못했습니다. HTTP '+response.status);
      const answer=await response.clone().json();
      if(answer.kind==='stop'||stopAnswer(answer.text)||(!answer.text&&answer.kind==='reply'))
        return retry(text,'음성 AI가 답변을 보내지 않았습니다.');
      if(answer.kind==='reply'&&answer.text?.trim()){
        lastReply={before:headers['x-revision'],text,answer:answer.text.trim()};
        showQuestion();
      }
      show(text,local&&answer.kind==='reply'?'허브 PC의 Kanana가 답변했습니다.':'');
      return response;
    }catch(error){
      if(signal?.aborted)throw error;
      return retry(current,current?'답변을 확인하지 못했습니다.':'인식 결과를 가져오지 못했습니다.');
    }finally{recognized.delete(body)}
  }
  return async(resource,opts)=>{
    if(resource==='./recognize'&&opts?.method==='POST')return transcribe(opts);
    if(resource==='./direct'&&opts?.headers?.['x-mode']==='chat')return chat(opts);
    const payload=resource==='./channel'&&opts?.method==='POST'?JSON.parse(opts.body):null;
    let response;
    if(payload?.op==='watch'){
      if(!stopAnswer(doc.querySelector('#transcript .bubble:last-child')?.textContent)){
        try{response=await request(resource,opts)}
        catch(error){if(opts.signal?.aborted)throw error}
      }
      // Recover a lost long poll with one snapshot. Never resend an action.
      if(!response||[502,503,504].includes(response.status)){
        opts.signal?.throwIfAborted();
        response=await request(resource,{...opts,body:JSON.stringify({...payload,op:'home',rev:undefined})});
      }
    }else response=await request(resource,opts);
    if(resource==='./channel'&&response.ok&&response.status===200){
      const room=await response.clone().json().catch(()=>null);
      const messages=room?.messages;
      if(Array.isArray(messages)){
        shownRev=room.rev;
        if(lastReply)w.requestAnimationFrame(showQuestion);
      }
      let changed=false;
      if(Array.isArray(messages))messages.forEach((entry,i)=>{
        if(entry.role!=='assistant'||!stopAnswer(entry.text))return;
        if(messages[i-1]?.text!=='음성 메시지'&&!(current&&messages[i-1]?.text===current))return;
        if(i===messages.length-1&&room.state==='done')room.state='idle';
        entry.text='이전 음성 요청에 답변이 없었습니다.';
        changed=true;
      });
      if(changed)return json(room);
    }
    return response;
  };
}

function bindHudDownload(link){
  const base=hubWebAppBase('hud-studio')+'/';
  const filename='signal-hud-android.apk';
  link.href=base+filename;
  link.download=filename;
  if(!hubRelayPrefix)return;
  link.setAttribute('aria-live','polite');
  const label=link.textContent;
  let busy=false,ready='';
  link.onclick=async event=>{
    if(ready&&link.href===ready)return;
    if(!link.pathname.endsWith('/'+filename))return;
    event.preventDefault();
    if(busy)return;
    busy=true;
    link.textContent='설치 파일 확인 중…';
    const ctrl=new AbortController();
    async function get(path,size){
      for(let i=0;i<3;i++){
        if(ctrl.signal.aborted)throw Error();
        try{
          const r=await fetch(base+'apk/'+path,{redirect:'error',cache:'no-store',
            signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(18000)])});
          if(!r.ok)throw Error();
          if(!size)return await r.json();
          const data=await r.arrayBuffer();
          if(data.byteLength!==size)throw Error();
          return data;
        }catch(e){
          if(i===2||ctrl.signal.aborted)throw e;
          await new Promise(resolve=>setTimeout(resolve,400*(i+1)));
        }
      }
    }
    try{
      const {size,chunk,sha256}=await get('manifest.json');
      if(!Number.isSafeInteger(size)||size<1||size>128*1024*1024||chunk!==524288||!/^[a-f0-9]{64}$/.test(sha256))throw Error();
      const bytes=new Uint8Array(size);
      let next=0,done=0;
      async function worker(){
        while(next*chunk<size){
          const part=next++,offset=part*chunk;
          const buf=await get(sha256+'/'+part+'.bin',Math.min(chunk,size-offset));
          bytes.set(new Uint8Array(buf),offset);
          done+=buf.byteLength;
          link.textContent='APK 받는 중 · '+Math.floor(100*done/size)+'%';
        }
      }
      await Promise.all([worker(),worker(),worker()]);
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!==sha256)throw Error();
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.android.package-archive'}));
      ready=url;
      link.href=url;
      link.textContent='APK 준비 완료 · 다시 저장';
      setTimeout(()=>{
        URL.revokeObjectURL(url);
        if(ready===url){ready='';link.href=base+filename;link.textContent=label}
      },120000);
      link.click();
    }catch{
      ctrl.abort();
      link.textContent='APK 받기 실패 · 다시 시도';
    }finally{busy=false}
  };
}

function linkHudStudio(panel,pcView){
  const link=panel.querySelector('[data-local-voice] a');
  const relay=typeof hubRelayPrefix==='string'&&!!hubRelayPrefix;
  if(relay){
    link.href=hubWebAppBase('hud-studio')+'/#editor';
    link.textContent='목소리 학습 · 2D 리깅 열기';
    link.onclick=e=>{
      e.preventDefault();
      const dialog=document.createElement('dialog'),view=document.createElement('iframe');
      dialog.style.cssText='padding:0;border:0;width:98vw;max-width:100%;height:96dvh;max-height:100%;background:var(--bg)';
      const close=document.createElement('button');
      close.textContent='허브로 돌아가기';close.onclick=()=>dialog.close();
      view.style.cssText='display:block;width:100%;height:calc(100% - 44px);border:0';
      view.title='Signal HUD Studio';
      dialog.append(close,view);panel.append(dialog);
      dialog.onclose=()=>dialog.remove();
      dialog.showModal();
      const note=document.createElement('p');
      note.role='status';note.textContent='스튜디오 연결 중…';view.before(note);
      const health=new URL('health',link.href);
      void (async()=>{
        for(let i=0;i<7&&dialog.open;i++){
          try{
            const r=await fetch(health.href,{cache:'no-store',signal:AbortSignal.timeout(4000)});
            if(!dialog.open)return;
            if(r.ok&&(await r.json()).app==='hud-studio'){note.remove();view.src=link.href;return}
            if(r.status===401||r.status===403){note.textContent='CHBook 기기 인증과 접근 권한을 확인하세요.';return}
          }catch{}
          await new Promise(done=>setTimeout(done,1400));
        }
        note.textContent='허브 PC에서 Signal HUD Studio 실행 상태를 확인하세요.';
      })();
    };
  }else if(!onHubFileHost()||!['http://127.0.0.1:7777','http://localhost:7777'].includes(location.origin))return;
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const local=async(body,signal,path='hub-read',headers={})=>{
    const post=(route,payload,extra={})=>fetch(new URL(route,link.href).href,{method:'POST',
      headers:{'content-type':'application/json',...(relay?{'x-studio':'1'}:{}),...extra},body:payload,signal});
    if(!relay)return post(path,body);
    const meta=Object.fromEntries(new Headers(headers));
    const step=1024*1024;
    if(body?.byteLength>step){
      const data=new Uint8Array(body.buffer||body,body.byteOffset||0,body.byteLength);
      const upload=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
      for(let i=0;i*step<data.length;i++){
        const r=await post('_chunk',data.slice(i*step,(i+1)*step),{'x-upload':upload,'x-index':String(i)});
        if(!r.ok)return r;
      }
      meta['x-upload']=upload;body=null;
    }
    const response=await post(path,body,{...meta,'x-defer':'1'});
    if(response.status!==202)return response;
    const {key}=await response.json(),parts=[];
    let misses=0;
    for(let i=0;;){
      if(signal?.aborted)throw signal.reason;
      let r;
      try{r=await post('_poll/'+key+'/'+i,'')}
      catch(e){if(signal?.aborted||++misses>4)throw e;await wait(1000);continue}
      if([502,503,504].includes(r.status)&&++misses<=4){await wait(1000);continue}
      if(!r.ok)return r;
      misses=0;
      if(r.status===202){await wait(600);continue}
      const chunk=await r.json();
      parts.push(Uint8Array.from(atob(chunk.data),c=>c.charCodeAt(0)));
      if(chunk.last)return new Response(new Blob(parts),{status:chunk.status,headers:{'Content-Type':chunk.type}});
      i++;
    }
  };
  const url=link.href+'#editor';
  if(!relay)link.onclick=async e=>{
    e.preventDefault();
    try{
      const r=await local('{}',AbortSignal.timeout(1500));
      if(!r.ok)throw Error();
      window.open(url,'_blank','noopener,noreferrer');
    }catch{location.href='signal-hud-voice://open'}
  };
  const frame=pcView.matches('iframe')?pcView:pcView.querySelector('iframe');
  if(!frame)return;
  function attach(){
    const w=frame.contentWindow;
    if(!frame.contentDocument||w.hudLocalVoice||!w.location.pathname.startsWith((relay?hubRelayPrefix:'')+'/app-signal-hud/'))return;
    w.hudLocalVoice=true;
    const original=w.fetch.bind(w);
    const doc=w.document,get=id=>doc.getElementById(id);
    const toggle=get('readToggle'),enabled=get('readAloud');
    function readCurrent(){
      if(!enabled?.checked||doc.hidden||get('draft')?.value||get('searchSummary')?.textContent)return;
      const answer=doc.querySelector('#transcript .bubble:last-child');
      if(!answer?.classList.contains('assistant')||!answer.previousElementSibling||
          stopAnswerText(answer.textContent)||get('readLast')?.textContent==='중지')return;
      get('readLast')?.click();
    }
    const stopAnswerText=text=>/^\s*(?:\[STOP\]|이전 음성 요청에 답변이 없었습니다)/i.test(text);
    toggle?.addEventListener('click',readCurrent);
    enabled?.addEventListener('change',readCurrent);
    w.fetch=hudVoiceInput(w,async(resource,opts)=>{
      if(resource==='./direct'&&opts?.headers?.['x-mode']==='read'&&opts.headers['x-model']==='omni'){
        const note=get('hint');
        const waiting='답변 음성을 준비하고 있어요…';
        if(note)note.textContent=waiting;
        try{
          const res=relay?await local(opts.body,opts.signal,'audio/direct',opts.headers):
            await fetch(hubWebAppBase('hud-studio')+'/audio/direct',{...opts,headers:{...opts.headers,'x-studio':'1'}});
          if(note&&note.textContent===waiting){
            const data=res.ok?await res.clone().json():null;
            note.textContent=!res.ok?'답변 음성 생성 실패 · '+res.status:data.localVoice?'허브 PC 한국어 음성':'답변 음성 준비 완료';
          }
          return res;
        }finally{
          if(note&&note.textContent===waiting)note.textContent=opts.signal?.aborted?'읽기 중지':'음성 연결을 확인하세요.';
        }
      }
      if(resource==='./direct'&&opts?.headers?.['x-mode']==='read'&&opts.headers['x-model']==='sovits'){
        try{
          const res=await local(opts.body,opts.signal);
          if(!res.ok||!(await res.clone().json()).unmapped)return res;
        }catch(e){if(relay||opts.signal?.aborted)throw e}
      }
      if(relay&&opts?.method==='POST'&&(resource==='./recognize'||resource==='./direct')){
        return local(opts.body,opts.signal,'audio/'+resource.slice(2),opts.headers);
      }
      return original(resource,opts);
    });
    const apk=get('clientDownload');
    if(relay){
      const bound=new WeakSet();
      doc.addEventListener('click',event=>{
        const a=event.target.closest?.('a[href]');
        if(!a||a.origin!==location.origin||!a.pathname.endsWith('/clients/signal-hud-android.apk'))return;
        a.removeAttribute('target');
        if(bound.has(a))return;
        bound.add(a);
        bindHudDownload(a);
      },true);
    }else if(apk?.getAttribute('href')?.includes('signal-hud-android.apk'))bindHudDownload(apk);
    const desk=frame.contentDocument.getElementById('voiceDesk');
    if(desk){
      const button=frame.contentDocument.createElement('button');
      button.textContent='YouTube · 영상으로 로컬 학습 및 합성';
      button.onclick=()=>link.click();
      desk.before(button);
    }
  }
  frame.addEventListener('load',attach);
  attach();
}

function bindHudLink(button,note,url){
  const site=new URL(url);
  const root=site.pathname.replace(/\/$/,'');
  if(site.origin!=='https://web--chbook--2h22nb99gs2g.code.run'||!/^\/h\/[a-z0-9-]{4,40}$/i.test(root))return;
  if(location.origin!==site.origin||hubRelayPrefix!==root){
    note.textContent='기존 앱 연결은 전체 권한으로 등록해 둔 모바일 릴레이 화면에서 열어 주세요. 이 화면에서는 기기를 새로 등록할 필요가 없습니다.';
    return;
  }
  const choices=document.createElement('div');
  choices.className='art-line';
  note.after(choices);
  button.hidden=false;
  button.textContent='기존 앱 연결';
  async function load(id){
    if(button.disabled)return;
    button.disabled=true;
    choices.replaceChildren();
    note.textContent='앱의 연결 요청 확인 중…';
    try{
      const r=await fetch(root+'/_hud/link',{method:'POST',headers:{'X-Hud-Link':'1','X-Hud-Approve':id},
        cache:'no-store',redirect:'error',signal:AbortSignal.timeout(9000)});
      if(r.status===401||r.status===403){
        note.textContent='전체 권한으로 등록한 모바일 허브에서 연결해 주세요.';
        return;
      }
      if(r.status===410){note.textContent='요청이 만료됐습니다. 앱에서 다시 요청하세요.';return}
      if(!r.ok)throw Error();
      const data=await r.json();
      if(id!=='pending'&&data.approved===true){
        note.textContent='연결을 승인했습니다. Signal HUD 앱으로 돌아가세요.';
        return;
      }
      if(!Array.isArray(data.requests))throw Error();
      note.textContent='Signal HUD 앱에서 ‘기존 허브로 연결’을 누른 뒤 여기서 다시 확인하세요.';
      for(const item of data.requests){
        if(!/^[0-9]{6}$/.test(item.label)||!/^[a-f0-9]{32}$/.test(item.id))continue;
        const pick=document.createElement('button');
        pick.type='button';pick.textContent=item.label+' 연결';
        pick.onclick=()=>load(item.id);
        choices.append(pick);
      }
      if(choices.childElementCount)note.textContent='내 앱에 표시된 번호와 일치하는 요청만 선택하세요.';
    }catch{
      note.textContent='연결 요청을 확인할 수 없습니다. 네트워크를 확인하고 다시 시도하세요.';
    }finally{button.disabled=false;button.textContent='요청 다시 확인'}
  }
  button.onclick=()=>load('pending');
  if(button.closest('#hud-connect'))button.onclick();
}

function offerHudLink(){
  const install=location.hash==='#signal-hud-install';
  if((!install&&location.hash!=='#signal-hud-connect')||!hubRelayPrefix||
     location.origin!=='https://web--chbook--2h22nb99gs2g.code.run')return;
  history.replaceState(history.state,'',location.pathname+location.search);
  showHudLinkDialog(install);
}

function showHudLinkDialog(install){
  let d=document.querySelector('#hud-connect');
  if(!d){
    d=document.createElement('dialog');
    d.id='hud-connect';
    d.setAttribute('aria-labelledby','hud-connect-title');
    d.innerHTML=`<div class="box"><strong id="hud-connect-title">Signal HUD 연결</strong>
      <p role="status">이미 설치했다면 기존 허브 등록으로 연결하세요. 처음 사용하거나 구버전이면 APK를 먼저 설치하세요.</p>
      <div class="art-line"><button data-connect hidden>Signal HUD 연결</button>
      <a class="btnlike btn-sm" data-install>0.9.12 APK 받기</a><button class="ghost">닫기</button></div></div>`;
    if(hubRelayPrefix)bindHudLink(d.querySelector('[data-connect]'),d.querySelector('p'),location.origin+hubRelayPrefix);
    else d.querySelector('p').textContent='이미 전체 권한으로 등록한 모바일 릴레이 화면에서 Signal HUD → 휴대폰 → 기존 앱 연결을 선택하세요.';
    bindHudDownload(d.querySelector('[data-install]'));
    d.querySelector('.ghost').onclick=()=>d.close();
    d.onclose=()=>d.remove();
    document.body.append(d);
    d.showModal();
  }
  if(install){
    d.querySelector('strong').textContent='Signal HUD 설치·업데이트';
    d.querySelector('p').textContent='아래 APK 받기를 누르고 다운로드한 파일을 열어 설치하세요. 기존 앱은 삭제하지 않아도 됩니다.';
    d.querySelector('[data-install]').focus();
  }
}
// Keep chat links in the authenticated window, including standalone mobile Hub sessions.
window.addEventListener('click',event=>{
  const a=event.target.closest?.('a[href*="#signal-hud-"]');
  if(!a||a.origin!=='https://web--chbook--2h22nb99gs2g.code.run'||a.search)return;
  const root=a.pathname.replace(/\/$/,'');
  if(!/^\/h\/[a-z0-9-]{4,40}$/i.test(root))return;
  const install=a.hash==='#signal-hud-install';
  if(!install&&a.hash!=='#signal-hud-connect')return;
  if(hubRelayPrefix){
    if(root!==hubRelayPrefix||a.origin!==location.origin)return;
  }
  event.preventDefault();
  event.stopPropagation();
  showHudLinkDialog(install);
},true);
if(typeof hubRelayPrefix==='string'&&hubRelayPrefix){
  window.addEventListener('hashchange',offerHudLink);
  offerHudLink();
}

function showHudPhone(actions,status,view){
  const local=onHubFileHost()&&!window.HUB_RELAY_BASE;
  const base=hubWebAppBase('signal-hud')+'/';
  actions.innerHTML=`<div class="hud-phone">
    <strong>Signal HUD · 휴대폰</strong>
    ${view ? `<p>웹 HUD는 지금 연결된 허브에서 추가 등록 없이 사용할 수 있어요.</p>
      <button class="btn-sm" type="button" data-web-hud aria-expanded="false">웹 HUD 열기</button>` : ''}
    <p>다른 앱 위에 HUD를 띄우거나 휴대폰을 조작하려면 Android 앱이 필요합니다.</p>
    <div class="art-line">
      <button type="button" data-hud-link hidden>기존 앱 연결</button>
      <a class="btnlike btn-sm" data-apk download="signal-hud-android.apk">Signal HUD 설치·업데이트 · Android</a>
    </div>
    <div class="ums" role="status" data-connect-note></div>
    <details><summary>Android 앱 연결 설정</summary>
      <p>새 기기를 수동으로 연결할 때만 아래 절차를 따르세요.</p>
      <div class="ums" role="status" data-link></div>
      <button class="btn-sm" data-copy disabled>허브 주소 복사</button>
      <ol>
        <li>Signal HUD 앱에 복사한 허브 주소를 붙여넣으세요.</li>
        <li>허브 PC에서 본인 기기용 전체 권한 코드를 발급해 앱에 입력하세요. 코드는 5분간 한 번만 쓸 수 있습니다.</li>
        <li>마이크와 다른 앱 위에 표시를 허용하세요. 탭·스크롤을 쓰려면 접근성에서 Signal HUD를 켜세요.</li>
      </ol>
      ${local?'<button class="btn-sm" data-pair>기기 등록 관리 열기</button>':''}
    </details>
    <form class="art-line">
      <input aria-label="휴대폰 명령" maxlength="200" placeholder="예시 · 검색 버튼 눌러" required>
      <button type="submit" class="btn-sm">명령 확인</button>
    </form>
    <div class="art-line" data-examples></div>
  </div>`;
  const box=actions.firstElementChild,find=s=>box.querySelector(s);
  if(view){
    const web=find('[data-web-hud]');
    web.onclick=()=>{
      view.hidden=!view.hidden;
      web.setAttribute('aria-expanded',String(!view.hidden));
      web.textContent=view.hidden?'웹 HUD 열기':'웹 HUD 접기';
      if(!view.hidden)view.scrollIntoView({block:'nearest'});
    };
  }
  bindHudDownload(find('[data-apk]'));
  if(local)find('[data-pair]').onclick=()=>window.openCHBookRelayDrawer();
  const link=find('[data-link]'),copy=find('[data-copy]');
  const unavailable=()=>{link.textContent='허브 PC에서 고정 URL 릴레이 연결을 확인하세요.'};
  link.textContent='릴레이 확인 중…';
  const relay=window.HUB_RELAY_BASE||location.pathname.match(/^\/h\/[\w-]+/i)?.[0];
  const source=relay?Promise.resolve({connected:true,fixedUrl:location.origin+relay}):api('/api/relay/status',{requireOk:true});
  source.then(st=>{
    if(!st.connected||!/^https:\/\/[\w.-]+(?::\d+)?\/h\/[\w-]+\/?$/.test(st.fixedUrl))return unavailable();
    const url=st.fixedUrl;
    if(!local)bindHudLink(find('[data-hud-link]'),find('[data-connect-note]'),url);
    link.textContent='릴레이 연결됨 · '+url;
    copy.disabled=false;
    copy.onclick=()=>window.writeHubClipboard(url).then(()=>{link.textContent='허브 주소 복사됨 · '+url},()=>{link.textContent='이 주소를 복사하세요 · '+url});
  }).catch(unavailable);
  hudPhoneCommands(box,status,base);
}

function hudPhoneCommands(box,status,base){
  const form=box.querySelector('form'),field=form.querySelector('input');
  const client=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const names={app:'앱 열기',settings:'설정 열기',home:'홈 화면',back:'뒤로 가기',scroll:'스크롤',tap:'화면 항목 누르기',type:'입력칸 변경',screen:'현재 화면 확인'};
  status.textContent='여기서는 명령 인식만 확인합니다. 실행하려면 휴대폰의 Signal HUD에서 말씀하세요.';
  for(const text of ['카메라 열어','아래로 스크롤','뒤로 가기']){
    const b=document.createElement('button');
    b.className='btn-sm ghost';b.textContent=text;
    b.onclick=()=>{field.value=text;form.requestSubmit()};
    box.querySelector('[data-examples]').append(b);
  }
  let pending;
  form.onsubmit=async e=>{
    e.preventDefault();
    const text=field.value.trim();
    if(!text)return;
    pending?.abort();
    const {signal}=pending=new AbortController();
    const post=async payload=>{
      const r=await fetch(base+'channel',{method:'POST',signal,headers:{'x-signal':'1','content-type':'application/json'},body:JSON.stringify({client,...payload})});
      if(!r.ok)throw Error();
      return r.json();
    };
    status.textContent='명령 확인 중…';
    const timer=setTimeout(()=>pending?.signal===signal&&pending.abort(),12000);
    try{
      const room=await post({op:'home'});
      if(!box.isConnected||signal.aborted)return;
      if(room.target||room.state==='work'){status.textContent='진행 중인 요청을 먼저 확인하세요.';return}
      const result=await post({op:'phone',text,rev:room.rev});
      if(!box.isConnected||signal.aborted)return;
      if(result.client!==client||room.rev!==result.rev)throw Error();
      status.textContent=result.notice||(result.steps?.length?
        '인식한 동작 · '+result.steps.map(step=>names[step.kind]||'휴대폰 동작').join(' → ')+' · 미실행':
        '인식할 수 없는 명령입니다. 예시 문장을 선택해 보세요.');
    }catch{
      if(box.isConnected&&pending.signal===signal)status.textContent='명령을 확인하지 못했습니다. 허브 연결과 기기 권한을 확인하세요.';
    }finally{clearTimeout(timer)}
  };
}

function mountHudControls(pcView) {
  const panel=document.createElement('section');
  panel.className='device-view hud-control';
  panel.innerHTML=`<div class="art-line"><strong>실행 위치</strong>
    <button aria-pressed="true" data-target="pc">컴퓨터</button>
    <button aria-pressed="false" data-target="phone">휴대폰</button>
    <button class="btn-sm ghost" data-refresh>새로고침</button></div>
    <div data-local-voice hidden><a class="btnlike btn-sm" href="http://127.0.0.1:17838/" target="_blank" rel="noopener noreferrer">로컬 목소리 학습 · 합성 ↗</a></div>
    <div class="art-line" data-actions></div>
    <div role="status" class="ums"></div>`;
  pcView.before(panel);
  if(typeof onHubFileHost==='function')linkHudStudio(panel,pcView);
  const status=panel.querySelector('[role=status]');
  const actions=panel.querySelector('[data-actions]');
  const request=body=>api('/api/hud-control',{method:'POST',body,requireOk:true,signal:AbortSignal.timeout(15000)});
  let target='pc',version=0,working=false;
  const lock=value=>{
    working=value;
    for(const el of panel.querySelectorAll('button'))el.disabled=value;
  };
  async function load(next){
    if(working)return;
    const seq=++version;
    target=next;
    pcView.hidden=target!=='pc';
    panel.querySelector('[data-local-voice]').hidden=pcView.hidden||(!window.HUB_RELAY&&!window.HUB_RELAY_BASE&&(typeof onHubFileHost!=='function'||!onHubFileHost()));
    for(const b of panel.querySelectorAll('[data-target]'))b.setAttribute('aria-pressed',String(b.dataset.target===target));
    actions.replaceChildren();
    panel.querySelector('[data-refresh]').hidden=target==='phone';
    if(target==='phone'){
      status.textContent='';
      const frame=pcView.matches('iframe')?pcView:pcView.querySelector('iframe');
      return showHudPhone(actions,status,frame?.src?pcView:null);
    }
    status.textContent='연결 확인 중…';
    try{
      const data=await request({target,action:'list'});
      if(seq!==version||!panel.isConnected)return;
      status.textContent='PC 작업은 아래 HUD에서 CLI를 연결해 요청하세요.';
      function button(label,fn){
        const b=document.createElement('button');
        b.className='btn-sm'; b.textContent=label;b.onclick=fn;actions.append(b);
      }
      button('워치 동기화',async()=>{
        const doc=(pcView.matches('iframe')?pcView:pcView.querySelector('iframe'))?.contentDocument;
        const word=doc?.getElementById('wake')?.value.split(',')[0].trim();
        if(!word){status.textContent='허브 안에서 Signal HUD를 열고 시동어를 먼저 설정하세요.';return}
        const image=doc.getElementById('picture');
        let portrait='';
        if(image?.naturalWidth && !image.hidden){
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=96;
          const scale=96/Math.max(image.naturalWidth,image.naturalHeight);
          const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
          try{
            canvas.getContext('2d').drawImage(image,(96-w)/2,(96-h)/2,w,h);
            portrait=canvas.toDataURL('image/webp',0.85).split(',')[1];
          }catch{}
        }
        if(!await confirmHubMessage((portrait?'시동어와 캐릭터 이미지':'시동어만')+'를 전체 권한 기기에서 받을 수 있도록 허브에 공유할까요?'))return;
        lock(true);
        try{
          await request({target:'pc',action:'sync',word,portrait});
          status.textContent='워치에서 시동어 대기 → 허브 설정 받기를 누르세요.';
        }catch(e){status.textContent=e.message}
        finally{lock(false)}
      });
      for(const {action,label} of data.controls)button(label,async()=>{
        if(working||version!==seq)return;
        lock(true);
        status.textContent=label+' 요청 중…';
        try{status.textContent=(await request({target,action})).message}
        catch(e){status.textContent=e.message+' · 재시도 전 기기 상태를 확인하세요.'}
        finally{lock(false)}
      });
    }catch(e){if(version===seq)status.textContent=e.status===404?'허브 서버를 업데이트하고 재시작하면 기기 제어를 사용할 수 있습니다.':e.message}
  }
  panel.querySelector('[data-refresh]').onclick=()=>load(target);
  for(const b of panel.querySelectorAll('[data-target]'))b.onclick=()=>load(b.dataset.target);
  void load(target);
}
