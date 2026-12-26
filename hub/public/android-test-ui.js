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
    <button class="btn-sm" data-hud-work>허브 업무</button>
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
      status.textContent='허브 업무에서 진행 상황을 보고 원하는 대화를 열 수 있어요.';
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
  const frame=pcView.matches('iframe')?pcView:pcView.querySelector('iframe');
  let workUntil=0,lastPeriod='live',workFailed=false;
  const workHistory={};
  function rememberPeriod(period=lastPeriod){
    lastPeriod=period;
    workUntil=Date.now()+300000;
  }
  function viewWork(period){
    rememberPeriod(period);
    workFailed=false;
    if(period==='range'){toast('허브 업무는 현재 상태와 오늘·어제의 실행 기록만 조회할 수 있어요. 일정 목록은 제공하지 않아요.',6500);return}
    openHudWork(panel,period,rememberPeriod,failed=>{workFailed=failed},workHistory);
  }
  function bindWork(){
    workUntil=0;
    workHistory.last=null;
    const doc=frame.contentDocument;
    if(!doc||!doc.location.pathname.startsWith(hubRelayPrefix+'/app-signal-hud/'))return;
    const get=id=>doc.getElementById(id);
    const query=value=>value&&hudWorkWords(value);
    function context(){
      const left=workUntil-Date.now();
      return left>0&&left<=300000?{period:lastPeriod,failed:workFailed}:null;
    }
    function readPeriod(value,follow){
      const q=query(value);
      if(follow?.failed&&hudWorkRetry(q))return follow.period;
      const period=hudWorkPeriod(q,!!follow,follow?.period);
      return period==='again'?follow?.period:period;
    }
    // Preserve the follow-up window at typing time, but parse only on submit.
    let workDraft;
    doc.addEventListener('input',event=>{
      if(event.target.id!=='draft')return;
      workDraft=get('cliMode')?.value||!event.target.value?null:{value:event.target.value,follow:context()};
    },true);
    doc.addEventListener('submit',event=>{
      if(event.target.id!=='write')return;
      const input=get('draft');
      const drafted=workDraft&&workDraft.value===input?.value;
      const follow=drafted?workDraft.follow:context();
      workDraft=null;
      const expires=workUntil;
      workUntil=0;
      // Preserve the destination of a completed lookup if the CLI selector changed.
      if((get('cliMode')?.value&&!drafted)||get('send')?.disabled)return;
      const period=readPeriod(input?.value,follow);
      // Keep a statistics draft intact if its destination changed before submission.
      if(period==='waitHelp'||drafted&&get('cliMode')?.value&&/[.+](?:mean|median|shortest|longest)$/.test(period)){
        event.preventDefault();
        event.stopImmediatePropagation();
        workUntil=expires;
        workDraft={value:input.value,follow};
        input.focus();
        toast(period==='waitHelp'?'평균·중앙값·최단·최장 대기 시간을 물어봐 주세요. 질문은 보내지 않았어요.':'전송 대상이 바뀌어 질문을 입력란에 남겼습니다.',6500);
        return;
      }
      if(!period)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      input.value='';
      input.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));
      viewWork(period);
    },true);
  }
  if(frame){frame.addEventListener('load',bindWork);bindWork()}
  panel.querySelector('[data-hud-work]').onclick=()=>viewWork('live');
  panel.querySelector('[data-refresh]').onclick=()=>load(target);
  for(const b of panel.querySelectorAll('[data-target]'))b.onclick=()=>load(b.dataset.target);
  void load(target);
}

// Command tokens are Korean in both UI languages. Only display labels are translated.
function hudDayDifference(text,previous){
  const pair=text.match(/^(?:오늘(?:이?랑|과|하고)어제|어제(?:랑|와|하고)오늘)(?:의|은|는)?(.+)$/)
  const than=text.match(/^(.*?)(어제|오늘)(?:보다|대비|(?:이?랑|와|과)비교(?:하면|해서|했을때))(.+)$/)
  const follow=!pair&&!than&&previous?.startsWith('diff.')
  if(!pair&&!than&&!follow)return
  const reverse=follow?previous.startsWith('diff.reverse.'):than&&/^오늘$/.test(than[2])
  if(follow&&/^(?:반대로|거꾸로)(?:는요?|요|비교(?:해(?:줘|주세요|줄래요?)?)?)?$/.test(text))
   return reverse?previous.replace('diff.reverse.','diff.'):previous.replace('diff.','diff.reverse.')
  if(follow&&/^(?:차이는요?|몇(?:건|개)차이(?:야|인가요|나요))$/.test(text))return previous
  const target=reverse?/^어제(?:는|의|가)?/:/^오늘(?:은|의|이)?/
  if(than&&reverse&&!target.test(than[1])&&!target.test(than[3]))return
  const topic=follow?text:pair?pair[1]:than[1].replace(target,'')+than[3].replace(target,'')
  const rest=topic.replace(/^(?:업무|작업|실행)(?:가|이|은|는)?/,'')
  if(!follow&&/^(?:내가|제가)?(?:(?:응답)?대기|평균|최장|최단|최소|최대|최솟값|최댓값|(?:가장|제일)(?:짧|긴|오래)|중(?:앙|간)값|승인|선택|로그인|입력|답|(?:전송(?:여부)?|시작|상태)(?:을|를)?확인)/.test(rest)){
   const live=rest.replace(/(?:비교(?:해(?:줘|주세요)?)?|몇(?:건|개)차이(?:야|인가요)?|(?:몇(?:건|개)|얼마나)(?:더)?(?:많았?|적었?|늘었|줄었)(?:어|어요|아|아요|나요))$/,'')
   if(hudWaitIntent(live,false))return 'pastCompare'
  }
  const subject=rest.match(/^(성공|실패|산출물|건너뜀|건너뛴(?:작업|업무|건|것|게)|확인이?필요한(?:작업|업무|건)|전체|총)?(?:한(?:업무|작업|건|게|것))?(?:건수|수)?(?:은|는|이|가|도)?(.*)$/)
  if(!subject)return
  const [,name,question]=subject
  const amount=question.match(/^(?:몇(?:건|개)(?:이나|나|이|가)?|얼마나)(?:더)?(늘었|줄었|증가했|감소했|많았?|적었?|성공했|실패했)(?:어|어요|아|아요|나요|지|죠)$/)
  const gap=/^(?:차이(?:는|가|를)?(?:얼마나나(?:요)?|몇(?:건|개)(?:이?야|인가요)|알려줘|알려주세요)?|몇(?:건|개)차이(?:야|인가요|나요)?)$/.test(question)
  const short=follow&&name&&/^요?$/.test(question)&&/(?:은|는|도|건|게|것)요?$/.test(topic)
  if(!amount&&!gap&&!short||!name&&topic===question&&!/몇건/.test(question))return
  const prefix=reverse?'diff.reverse.':'diff.'
  const key=name||amount?.[1]
  if(/^성공(?:했)?$/.test(key))return prefix+'ok'
  if(/^실패(?:했)?$|^확인/.test(key))return prefix+'issue'
  if(/^산출물$/.test(key))return prefix+'outputs'
  if(/^건너/.test(key))return prefix+'skipped'
  return prefix+'total'
}
function hudDayDifferenceText(days,field){
  const reverse=field.startsWith('reverse.')
  if(reverse)field=field.slice(8)
  const {today,yesterday}=days
  const label={ok:'실행 성공은',issue:'실패 또는 확인 필요는',outputs:'산출물은',skipped:'건너뜀은',total:'전체 집계는'}[field]
  const a=yesterday[field],b=today[field]
  if(yesterday.partial||today.partial){
   const count=(name,d)=>d.partial&&!d.total?name+(d===today?'은 조회 범위 밖':'는 조회 범위 밖'):
    name+(d.partial?' 일부 기록에서 ':' ')+label.replace(/[은는]$/,'')+' '+d[field]+'건'
   return '일부 기록만 있어 정확한 차이를 알 수 없어요. '+count('어제',yesterday)+', '+count('오늘',today)+'.'
  }
  if(a===b)return label+' 어제와 오늘 모두 '+b+'건이에요.'
  if(reverse)return label+' 오늘 '+b+'건, 어제 '+a+'건으로 어제가 '+Math.abs(a-b)+'건 '+(a>b?'더 많았어요.':'더 적었어요.')
  return label+' 어제 '+a+'건, 오늘 '+b+'건으로 '+Math.abs(b-a)+'건 '+(b>a?'늘었어요.':'줄었어요.')
}

function hudWorkRetry(q){
  if(!q)return false
  const text=q.replace(/^(?:그럼|그러면)?(?:(?:방금|직전)(?:그?거|결과|업무)(?:를|을)?|허브업무(?:를)?)?/,'')
  return /^(?:(?:다시|한번더)(?:시도|조회|확인)|재시도|새로고침)(?:해(?:줘|주세요|줄래요?)?|부탁(?:해|해요|합니다))?$/.test(text)||
   /^(?:다시|한번더)불러(?:줘|주세요|줄래요?)$/.test(text)
}
function hudWorkWords(text){
  const digits={일:1,이:2,삼:3,사:4,오:5,육:6,칠:7,팔:8,구:9}
  const native={한:1,두:2,세:3,네:4,다섯:5,여섯:6,일곱:7,여덟:8,아홉:9,열:10,스무:20,스물:20,서른:30,마흔:40,쉰:50,예순:60,일흔:70,여든:80,아흔:90}
  const duration=/((?:[일이삼사오육칠팔구]?[천백십]){1,3}[일이삼사오육칠팔구]?|[일이삼사오육칠팔구]|(?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)?|한|두|세|네|다섯|여섯|일곱|여덟|아홉|스무|반)\s*(분|시간|초)(?=\s*(?:이상|이하|초과|미만|[이가을를은는]?\s*(?:넘|안|되지|보다)|뒤|후|반|(?:\d{1,2}|[가-힣]{1,5})\s*(?:분|초)))/g
  // Preserve the particle in 시간이 십 분, but join split numbers like 열 두.
  return text.normalize('NFKC').replace(/(천|백|십|열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)\s+(?=[가-힣])/g,'$1')
  .replace(duration,(match,word,unit)=>{
   if(/^반$/.test(word))return '0.5'+unit
   if(native[word])return native[word]+unit
   const parts=word.match(/^(열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)(.+)$/)
   if(parts)return native[parts[1]]+native[parts[2]]+unit
   const n=word.match(/^(?:([일이삼사오육칠팔구]?)천)?(?:([일이삼사오육칠팔구]?)백)?(?:([일이삼사오육칠팔구]?)십)?([일이삼사오육칠팔구])?$/)
   if(!n)return match
   const digit=v=>v===undefined?0:digits[v]||1
   return (1000*digit(n[1])+100*digit(n[2])+10*digit(n[3])+digit(n[4]))+unit
  }).replace(/(\d),(?=\d{3}(?!\d))/g,'$1').replace(/(\d),(?=\d)/g,'$1.')
  .replace(/[\s,!?。！？]|\.(?!\d)/g,'')
  .replace(/((?:대기|기다린)[^:：]{0,75}(?:알려|보여|말해)(?:줘|주세요))(?:실행|전송)(?:은|는)?하지(?:마|마세요)$/,'$1')
}
function hudWaitMinutes(unit){
  const days={하루:1,이틀:2,사흘:3}[unit]
  if(days)return days*1440
  const decimal=unit.match(/^(\d+)\.(\d+)(시간|분|초)$/)
  if(decimal){
   const seconds=Number(decimal[1]+decimal[2])*{시간:3600,분:60,초:1}[decimal[3]]
   return seconds/(60*10**decimal[2].length)
  }
  const hours=unit.match(/^(\d+|한|두|세)시간/)?.[1]
  const h={한:1,두:2,세:3}[hours]||Number(hours||0)
  const m=Number(unit.match(/(\d+)분/)?.[1]||0)
  const s=Number(unit.match(/(\d+)초/)?.[1]||0)
  return h*60+(/반$/.test(unit)?30:m)+s/60
}
function hudWaitMeasure(q,short){
  if(short||/대기|기다린/.test(q)){
   let rest=q.replace(/^(?:대기(?:시간)?|기다린시간|시간)(?:의|이|가|은|는)?/,'')
    .replace(/(?:은|는|이|가|을|를|도|만|으로|로)?(?:각각|함께|같이|한번에)?(?:좀)?(?:다시)?(?:요|얼마(?:야|인가요)|몇분(?:씩)?(?:이야|인가요)?|어때요?|(?:보|알)고싶(?:어요?|습니다)|(?:볼|알)수있(?:어요?|나요)|(?:알려|보여|말해|비교해|불러)(?:줘요?|주세요|줄래요?|주실래요?|주시겠어요|줄수있(?:어요?|나요))|궁금(?:해요?|합니다)|부탁(?:해요?|합니다)|(?:어떻게|얼마나)(?:돼요?|되나요|되죠|됩니까))?$/,'')
   if(/^통계(?:요약)?$/.test(rest))return 'mean+median+shortest'
   const measures=[]
   while(rest&&measures.length<4){
    const item=rest.match(/^(이?랑|과|와|하고|및|·|\/)?(평균|중(?:앙|간)값|최단|최솟값|최소|최장|최댓값|최대)(?:대기(?:시간)?|기다린시간|시간)?/)
    if(!item||item[1]&&!measures.length)break
    const word=item[2]
    // Unqualified 최소/최대 refer to the number of matches, not a duration.
    if(/^최(?:소|대|솟값|댓값)$/.test(word)&&!/대기|시간|몇분/.test(q))break
    const key=/^평균$/.test(word)?'mean':/^중/.test(word)?'median':/^최(?:장|대|댓값)$/.test(word)?'longest':'shortest'
    if(measures.includes(key))break
    measures.push(key)
    rest=rest.slice(item[0].length)
   }
   if(!rest&&measures.length)return measures.join('+')
  }
  if(/^평균(?:적으로)?몇분(?:이나|정도)?(?:대기중|기다려|기다렸어)(?:이?야|인가요|요)?$/.test(q))return 'mean'
  const words=q.match(/^(?:(?:대기(?:시간)?|기다린시간|시간)(?:의|이|가|은|는)?)?(평균|중(?:앙|간)값|최솟값|최소|최단|(?:제일|가장)짧(?:은|게(?:기다린|대기한)))(?:대기(?:시간)?|기다린시간|작업|건|것|거)?(?:이|가|은|는|을|를)?(?:요|얼마(?:야|인가요)|(?:얼마나|어떻게)(?:돼요?|되나요|되죠|걸려요?)?|몇분(?:째)?(?:이?야|인가요|이에요|이죠|이지|정도야)?|(?:좀)?(?:알려줘|알려주세요|보여줘))?$/)
  if(!words||!short&&!/대기|기다린/.test(q))return
  if(/^(?:최소|최솟값)$/.test(words[1])&&!/대기|시간|몇분/.test(q))return
  return /^평균$/.test(words[1])?'mean':/^중(?:앙|간)값$/.test(words[1])?'median':'shortest'
}
function hudWaitGap(tail,lastQuery){
  const gap=tail.replace(/^간의?/,'').replace(/^(건수|시간)(?:는|가|은|이)(?=몇)/,'')
  if(/^몇(?:건|개)더(?:많(?:아|아요|나요)|적(?:어|어요|나요))$/.test(gap))return 'gap'
  if(/^몇(?:분|초)더(?:길(?:어|어요|나요)|짧(?:아|아요|나요)|오래기다렸(?:어|어요|나요))$/.test(gap))return /초/.test(gap)?'secondsGap':'timeGap'
  const unit=gap.match(/^(?:(?:최장)?대기시간|최장대기|시간|건수|개수|몇(?:건|개|분(?:몇초)?|초)(?:이나|나)?|얼마나|얼만큼)?차이(?:는|가|를|만|도)?(.*)$/)
  if(!unit)return
  const end=unit[1]
  if(!/^(?:요|야|예요|인가요|(?:얼마나|얼만큼)?(?:나|나요|나는거야|(?:인지|나는지)알려(?:줘|주세요))|(?:얼마나|어떻게)(?:돼|돼요|되나요)|얼마(?:야|예요|인가요))?$/.test(end)&&
     !/^(?:몇(?:건|개|분(?:몇초)?|초)(?:이?야|인가요|예요|죠|나|나요|인지알려(?:줘|주세요))?|(?:알려|보여|불러)(?:줘|주세요|줄래요?))$/.test(end))return
  if(/건|개/.test(gap))return /시간|대기|분|초/.test(gap)?undefined:'gap'
  if(/초/.test(gap)&&!/몇분몇초/.test(gap))return 'secondsGap'
  if(/시간|대기|분/.test(gap)||/[.+](?:Time|mean|median|shortest|longest|longer|shorter|timeGap|secondsGap)$/.test(lastQuery))return 'timeGap'
  return 'gap'
}
function hudWaitIntent(text,afterWait,previous,lastQuery){
  const input=text.replace(/^(?:지금|현재)(?:은|는)?/,'')
  const prior=previous?.match(/^threshold\.([a-z]+(?:\+[a-z]+)?)\.(?:ge|gt|lt|le)\.(?:\d+|partial)$/)||previous?.match(/^(?:un)?known\.([a-z]+(?:\+[a-z]+)?)$/)
  if(prior)previous=prior[1]==='all'?'wait':prior[1].includes('+')?'pair.'+prior[1].replace('+','.')+'.Count':prior[1]+'Count'
  const last=previous?.match(/^(pair\.[a-z]+\.[a-z]+\.|approval|selection|login|input|answer|question|delivery|startup|status)(Count|Time)$/)
  const recent=last||/^(?:wait|waitTime|waitReasons)$/.test(previous)
  const subjectText=recent?input.replace(/^(?:그건|그거는|그중(?:에서[도는]?|에는|에선(?!택)|에|엔)?|그가운데(?:서)?|각각)/,''):input
  const paired=last?.[1].startsWith('pair.')
  const followPair=paired&&lastQuery&&input===text
  let q=followPair?subjectText.replace(/^(?:둘|두개|두가지|양쪽)(?:다|모두)(?:각각)?/,''):subjectText
  if(q!==subjectText){
   if(/^(?:는요?|요|(?:다시)?(?:보여|알려|불러)(?:줘|주세요|줄래요?))?$/.test(q))return lastQuery
   if(/^어제(?:는|도)?요?$/.test(q))return 'pastProgress'
   if(/^오늘(?:은|도)?요?$/.test(q))return 'todayWait'
  }
  const scopedTime=last&&!/전체|모든|응답/.test(q)?last[1]+'Time':'waitTime'
  const duration=/^(?:몇분(?:째|이나|정도)?(?:이?야|인가요|예요|(?:됐|기다렸|대기했)(?:어|어요|나요|지|죠)|이?었어(?:요)?)?|얼마나(?:오래)?(?:됐|기다렸|대기했|기다리고있)(?:어|어요|나요|지|죠)|얼마나(?:돼|되나요|돼요))$/
  const time=/^(?:대기)?시간(?:은|이|을)?(?:요|알려줘|알려주세요|보여줘|몇분이야|얼마나(?:됐어|돼요?|되나요))?$/
  const amount=/^(?:총|전부)?몇(?:건|개)(?:이나|나)?(?:이?야|인가요|이?지|이?죠|예요|이에요|있어(?:요)?|있었어(?:요)?|남았(?:어|어요|지|죠|나요)|남아있(?:어|어요|나요)|(?:인지|되는지)(?:좀)?알려(?:줘|주세요|줄래요?)|이?었어(?:요)?|였어(?:요)?|이?었나요)?$/
  const countQuery=s=>amount.test(s)||/^(?:아직)?(?:(?:남아)?(?:있|없)(?:어|어요|나요|나|지|죠|습니까|었어(?:요)?)|남았(?:어|어요|나요|지|죠))$/.test(s)
  const notice=q.match(/^(?:오늘(?:은|의)?)?(?:아직)?((?:새로온|읽지않은|안읽은)(?:답변|답장|건|것|거|게)|새답변|확인할알림|확인이?필요한알림|진행중인(?:작업|업무))(?:은|는|이|가|도)?(.*)$/)
  if(notice){
   const [,name,rest]=notice
   const reply=!/알림$|^진행중/.test(name)
   if(countQuery(rest)||/^요?$/.test(rest)||reply&&/^(?:몇(?:개|건)(?:이나|나)?)?왔(?:어|어요|나요|지|죠)$/.test(rest))
    return reply?'reply':/^진행중/.test(name)?'busy':'review'
  }
  const fields={__proto__:null,승인:'approval',선택:'selection',로그인:'login',입력:'input',
   전송확인:'delivery',시작확인:'startup',상태확인:'status',답변:'answer',질문:'question',답변할질문:'question'}
  const fieldOf=name=>!/^답변$/.test(name)&&fields[name.replace(/(?:대기|필요)$/,'').replace(/(?:여부)?(?:을|를)?(확인)$/,'$1')]
  const contextual=paired?last[1].split('.').slice(1,3).join('+'):last?.[1]||'all'
  // Only combine distinct, named reasons or the last pair. Keep any time filter.
  const pairQuestion=/^(.+?)(?:이?랑|와|과|하고|·)(답변대기|.+?)(?:을|를|은|는|의|이|가)?((?:중|합|더하|더해|둘다|모두|총|차이|건수차이|몇|(?:대기)?시간차이|(?:대기시간)?(?:평균|중앙값|최장|최단)|얼마나차이).*)$/
  const namedPair=q.match(pairQuestion)
  function comparePair(phrase,keys,filter){
   if(keys.length!==2||!keys.every(Boolean)||keys[0]===keys[1])return
   const focus=phrase.replace(/^(?:둘|두개|두가지|두유형|양쪽)(?:을|를|이|은|는|만|의)?(?:다|모두)?|^모두|^그(?=차이)/,'')
    .replace(/(?:다시|한번더)(?=(?:알려|보여|불러)(?:줘|주세요|줄래요?)$)/,'')
   const named=focus.match(/^(?:대기시간)?(평균|중앙값|최장|최단)(?:대기(?:시간)?)?(?:은|는|이|가|의)?(.+)$/)
   const tail=named?named[2]:focus
   const sum=tail.match(/^(?:합(?:치면|쳐서?|하면|해서?|친|한)|더(?:하면|해서?)|합계(?:는|가|를|만)?)(.*)$/)
   const which=/^(?:중|어느쪽|어떤게|뭐가|무엇이|어디가)|더/.test(tail)?
    tail.replace(/^(?:중(?:에서|에)?)?(?:어느쪽이?|어떤게|뭐가|무엇이|어디가)?(?:대기시간이?)?(?:더|제일|가장)?/,''):''
   const total=sum&&(amount.test(sum[1].replace(/^모두/,''))||/^(?:건수(?:는|가|를)?|얼마(?:야|예요|인가요)|(?:알려|보여|불러)(?:줘|주세요|줄래요?))$/.test(sum[1])||
    /^(?:합계(?:는|가|만)?|합치면|합하면|더하면)요?$/.test(tail))
   const op=total||/^총/.test(tail)&&amount.test(tail)?'sum':
    /^(?:많(?:아|아요|나요|은(?:건|쪽)은?))$/.test(which)?'more':
    /^적(?:어|어요|나요|은가요|은(?:건|쪽)(?:은|이)?(?:뭐야|어디야|뭔가요)?)$/.test(which)?'less':
    /^(?:짧(?:아|아요|나요|은가요|은(?:건|쪽)(?:은|이)?(?:뭐야|어디야|뭔가요)?)|덜기다렸(?:어|어요|나요))$/.test(which)?'shorter':
    /^(?:오래(?:기다린|대기한|된)(?:건|거|쪽|것)은?|오래(?:걸렸|기다렸|됐)(?:어|어요|나요)|오래기다려요?|길(?:어|어요|나요)|긴(?:건|쪽)은?)$/.test(which)?'longer':hudWaitGap(tail,named?'.Time':lastQuery)
   if(!op)return
   const same=followPair&&keys.every(k=>contextual.split('+').includes(k))
   const timed=/^(?:longer|shorter|timeGap|secondsGap)$/.test(op)
   if(named&&!timed)return
   const metric=named?/평균/.test(named[1])?'mean':/중앙/.test(named[1])?'median':/최단/.test(named[1])?'shortest':null:
    same&&lastQuery.match(/\.(mean|median|shortest)(?:\.(?:longer|shorter|timeGap|secondsGap))?$/)?.[1]
   if(filter)return filter+(timed&&metric?'.'+metric:'')+'.'+op
   if(timed&&metric&&!prior?.[0].startsWith('unknown.')){
    const range=same&&prior?.[0].startsWith('threshold.')?prior[0].replace(contextual,keys.join('+')):'known.'+keys.join('+')
    return range+'.'+metric+'.'+op
   }
   const scoped=same&&prior&&(!prior[0].startsWith('known.')||!/[.+](?:mean|shortest|median)(?:[.+]|$)/.test(lastQuery))
   const base=scoped?prior[0].replace(contextual,keys.join('+')):'pair.'+keys.join('.')+(timed?'.Time':'.Count')
   return base+'.'+op
  }
  if(namedPair||followPair){
   const keys=namedPair?[fieldOf(namedPair[1]),fieldOf(namedPair[2])]:contextual.split('+')
   const comparison=comparePair(namedPair?namedPair[3]:q,keys)
   if(comparison)return comparison
  }
  // Restrict a follow-up to the last two reasons, without claiming action phrases.
  if(followPair){
   const filter=prior?.[0].startsWith('threshold.')?prior[0]:null
   const askCount=s=>amount.test(s)||/^건수(?:만|는|가|를)?(?:요|(?:보여|알려)(?:줘|주세요|줄래요?))?$/.test(s)
   if(q!==subjectText&&askCount(q))return filter||last[1]+'Count'
   const member=name=>fields[name.replace(/(?:요청)?(?:대기)?(?:쪽)?$/,'')]
   const pick=q.match(/^(?:(?:둘|두개|두가지)중(?:에서|에)?)?(?:(.+?)(?:말고|대신))?(.+?)(만|은|는|(?=건수))(.*)$/)
   if(pick&&q===subjectText){
    const omit=pick[1]&&member(pick[1]),key=member(pick[2]),tail=pick[4]
    const pair=contextual.split('+')
    if(pair.includes(key)&&(!pick[1]||pair.includes(omit)&&omit!==key)){
     const narrowed=filter?.replace(contextual,key),only=/^만$/.test(pick[3])
     if(askCount(tail))return narrowed||key+'Count'
     if(duration.test(tail)||time.test(tail))return narrowed?narrowed+'.longest':key+'Time'
     if(only&&/^(?:요|(?:다시)?(?:알려|보여|불러)(?:줘|주세요|줄래요?))?$/.test(tail))
      return prior?lastQuery.replace(contextual,key)
       .replace(/\.(mean|median|shortest)\.(?:longer|shorter|timeGap|secondsGap)$/,'.$1')
       .replace(/\.(?:longer|shorter|timeGap|secondsGap)$/,'.longest').replace(/\.(?:sum|more|less|gap)$/,''):key+last[2]
     if(only&&hudWaitMeasure(tail,true))q=pick[2].replace(/(?:대기)?(?:쪽)?$/,'')+tail
    }
   }
  }
  const stats=q.match(/^(전체응답|전체|모든|응답|승인요청|승인|선택|로그인|입력|질문|답변할질문|답변|전송확인|시작확인|상태확인)?(?:의|은|는)?(?:각각)?(.*)$/)
  const name=stats[1]?.replace(/요청$/,'')
  const overall=/^(?:전체|모든|응답|전체응답)$/.test(name)
  const duo=q.match(/^(.+?)(?:이?랑|와|과|하고|·)(.+?)(?:은|는|의|이|가)?(?:각각)?((?:평균|최단|최장|중(?:앙|간)값).*)$/)
  const keys=duo&&[duo[1],duo[2]].map(name=>fieldOf(name.replace(/대기시간$/,'')))
  const both=keys&&keys.every(Boolean)&&keys[0]!==keys[1]
  const measure=both?hudWaitMeasure(duo[3],true):hudWaitMeasure(stats[2],recent||!!name)
  if(measure){
   const key=both?keys.join('+'):overall?'all':fields[name]||contextual
   const within=!overall&&!/^(?:지금|현재)/.test(text)
   if(within&&prior?.[0].startsWith('unknown.'))return 'unknown.'+key+'.'+measure
   if(within&&prior?.[0].startsWith('threshold.'))return prior[0].replace(/\.[a-z]+(?:\+[a-z]+)?/,'.'+key)+'.'+measure
   if(measure==='longest'&&(!within||!prior))return key==='all'?'waitTime':key.includes('+')?'pair.'+key.replace('+','.')+'.Time':key+'Time'
   return 'known.'+key+'.'+measure
  }
  const filter=prior?.[0].startsWith('threshold.')&&!prior[0].endsWith('.partial')?prior[0]:null
  if(filter){
   if(amount.test(q)||/^(?:최소(?:랑|와|하고|·)최대|최소몇(?:건|개)이고최대몇(?:건|개)|범위)(?:는|가|이야|인가요|알려줘|알려주세요)?$/.test(q))return filter
   const bound=q.match(/^(승인요청|승인|선택|로그인|입력|질문|답변|답변할질문|전송확인|시작확인|상태확인)?(?:대기)?(?:은|는|이|가)?(?:각각)?(최소|최대|최솟값|최댓값)(?:한|치|로)?(?:는|가|은|이)?(.*)$/)
   if(bound&&(amount.test(bound[3])||/^(?:요|알려줘|알려주세요|몇(?:건|개)까지(?:야|인가요|가능해요?|가능한가요)?)?$/.test(bound[3]))){
    const topic=bound[1]?fields[bound[1].replace(/요청$/,'')]:contextual
    return filter.replace(/\.[a-z]+(?:\+[a-z]+)?/,'.'+topic)+(/^(?:최소|최솟값)$/.test(bound[2])?'.min':'.max')
   }
   const over=q.match(/^확실히넘은(?:작업|업무|건|것|거|게)(?:은|는|이|가|만)?(.*)$/)
   if(over&&filter.includes('.gt.')&&amount.test(over[1]))return filter+'.min'
   const sure=q.match(/^(?:확실한|확실히해당하는|확인된)(?:작업|업무|건|것|거|게)(?:은|는|이|가|만)?(.*)$/)
   if(sure&&(amount.test(sure[1])||/^(?:요|알려줘|알려주세요)?$/.test(sure[1])))return filter+'.min'
  }
  if(prior&&duration.test(q))return scopedTime
  if((recent||afterWait)&&/^(?:(?:최장|최대)대기(?:시간)?|(?:제일|가장)긴(?:건|것|거|대기시간))(?:은|는|이|을)?(?:요|알려줘|알려주세요|몇분(?:째)?(?:이?야|인가요|예요))?$/.test(q))return scopedTime
  const howMany=/^(?:몇(?:건|개)(?:이나|나)?)?(?:대기)?시간(?:이|은)?(?:얼마나|몇(?:건|개)(?:이나|나|이)?)?확인됐(?:어|어요|나요)$/.test(q)
  if(howMany&&(recent||/대기/.test(q)))return filter&&/^(?:그중|그가운데)/.test(input)?filter+'.known':'known.'+contextual
  const timed=q.match(/^(전체(?:응답)?|응답|답변할질문|질문|답변|승인|선택|로그인|입력|전송확인|시작확인|상태확인)?(?:대기)?시간(?:을|이)?(?:확인된|확인이?가능한|확인할수있는|기록된|아는|알수있는)(승인요청|승인|선택|입력|로그인|질문|답변)?(?:작업|업무|건|것|거|게)?(?:은|는|이|가|만)?(.*)$/)
  if(timed&&(recent||timed[1]||/대기/.test(q))&&!(timed[1]&&timed[2])&&
     (countQuery(timed[3])||/^(?:요|알려줘|알려주세요|보여줘)?$/.test(timed[3]))){
   const name=timed[1]||timed[2]?.replace(/요청$/,'')
   const key=!name?contextual:/^(?:전체|응답|전체응답)$/.test(name)?'all':fields[name]
   if(filter&&/^(?:그중|그가운데)/.test(input))return filter.replace(/\.[a-z]+(?:\+[a-z]+)?/,'.'+key)+'.known'
   return 'known.'+key
  }
  const unknown=q.match(/^(전체|응답|전체응답|답변할질문|질문|답변|승인|선택|로그인|입력|전송확인|시작확인|상태확인)?((?:대기)?시간(?:을|이)?)?(미확인(?:인|된)?|확인(?:하지)?못한|확인(?:이?안된|되지않은)|모르는|알수없는|없는)(?:작업|업무|건|것|거|게)?(?:은|는|이|가)?(.*)$/)
  if(unknown&&(unknown[2]&&(/대기/.test(q)||recent||unknown[1])||!unknown[1]&&!/^없는$/.test(unknown[3])&&recent&&(prior||/Time$/.test(previous)))&&
     (countQuery(unknown[4])||/^(?:요|알려줘|보여줘)?$/.test(unknown[4]))){
   const name=unknown[1]
   return 'unknown.'+(!name?contextual:/^(?:전체|응답|전체응답)$/.test(name)?'all':fields[name])
  }
  const bound=q.match(/^(.*?)(하루|이틀|사흘|\d{1,4}\.\d{1,4}(?:시간|분|초)|[1-9]\d{0,5}초|[1-9]\d{0,3}분(?:[0-5]?\d초)?|(?:[1-9]\d?|한|두|세)시간(?:반|(?:[0-5]?\d분)?(?:[0-5]?\d초)?))[이가을를은는]?(이상인?|초과인?|미만인?|이하인?|넘게|넘은|넘는|넘었(?:어|나요)|안된|되지않은|안넘[은는]|넘기?지않[은는]|보다긴|보다짧은|보다오래)(.*)$/)
  if(bound){
   const [,prefix,unit,compare,rest]=bound
   const subject=prefix.replace(/(?:은|는)?(?:각각)?$/,'')
    .replace(/(?:대기(?:시간(?:이|은)?|한지|중(?:인(?:작업|업무|건|것|거)들?중)?(?:에서|에)?)?|기다린지|중(?:에서|에)?)$/,'')
   const all=/^(?:전체|응답|전체응답)$/.test(subject)
   const pair=subject.split(/이?랑|와|과|하고|·/).map((s,i)=>
    i===1&&/^답변$/.test(s)&&/답변대기/.test(prefix)?'answer':fieldOf(s))
   const both=pair.length===2&&pair.every(Boolean)&&pair[0]!==pair[1]
   const named=both?pair.join('+'):/^답변$/.test(subject)?'answer':fieldOf(subject)
   const what=rest.replace(/^(?:(?:응답)?대기(?:중인?|한|하는)?|기다린|기다리는|기다리고있는)/,'')
   const suffix=what.match(/^(답변할질문|질문|승인요청|답변대기)(?:은|는|이|가|도|만)?(.*)$/)
   const target=suffix&&fieldOf(suffix[1].replace(/요청$/,''))
   if(target&&subject&&named!==target)return
   const bothAgain=followPair&&/^(?:둘|두개|두가지|두유형|양쪽)(?:중(?:에서|에)?|은|는|다|모두)?$/.test(prefix)
   const key=target||(all?'all':subject&&!bothAgain?named:contextual)
   const tail=suffix?suffix[2]:what.replace(/^(?:작업|업무|건|것|거|게)?(?:은|는|이|가|도|만)?/,'')
   const value=hudWaitMinutes(unit)
   const minutes=Number.isInteger(value)&&value>0?value:'partial'
   const op=/^이상/.test(compare)?'ge':/^(?:미만|안된|되지않은|보다짧은)/.test(compare)?'lt':
    /^(?:이하|안넘|넘기?지않)/.test(compare)?'le':'gt'
   const detail=what.replace(/^(?:작업|업무|건(?!수)|것|거|게|경우)(?:들)?/,'')
    .replace(/^(?:은|는|이?면|만|도|의|을|를|에서)?(?:각각)?/,'')
   const after=detail.replace(/^중(?:에서|에)?/,'')
   const trailing=!subject&&after.match(pairQuestion)
   if(trailing){
    const keys=[fieldOf(trailing[1]),fieldOf(trailing[2])]
    const filtered=comparePair(trailing[3],keys,'threshold.'+keys.join('+')+'.'+op+'.'+minutes)
    if(filtered)return filtered
   }
   if(!key||!(recent||/대기|기다/.test(q)||named||target))return
   const range='threshold.'+key+'.'+op+'.'+minutes
   if(key.includes('+')&&(both||followPair)){
    // Keep the same two groups when a filter and a comparison arrive together.
    const comparison=comparePair(/^(?:몇|차이|건수|합|평균|최단|최장|중앙값)/.test(after)?after:detail,key.split('+'),range)
    if(comparison)return comparison
    if(/^(?:다시)?비교(?:해(?:줘|주세요|줄래요?)?)?$/.test(detail)){
     const measure=followPair&&key===contextual&&lastQuery.match(/\.(?:mean|median|shortest|longest)(?:\+(?:mean|median|shortest|longest)){0,3}$/)
     return range+(measure?.[0]||'')
    }
   }
   const metric=hudWaitMeasure(tail.replace(/^의/,''),true)
   if(metric)return range+'.'+metric
   if(countQuery(tail)||/^(?:요|알려줘|알려주세요|보여줘)?$/.test(tail))return range
   return
  }
  const pair=q.match(/^(?:오늘(?:은|의)?)?(.+?)(?:이?랑|와|과|하고|·)(.+?)(?:은|는|이|가)?(?:각각)?(몇.+|얼마나.+|(?:대기)?시간.*|건수.*)$/)
  if(pair){
   const a=fieldOf(pair[1]),b=fieldOf(pair[2]),tail=pair[3]
   const count=countQuery(tail)||/^건수(?:는|가|를)?(?:요|알려(?:줘|주세요|줄래요?)|보여줘)?$/.test(tail)
   if(a&&b&&a!==b&&(count||duration.test(tail)||time.test(tail)))return 'pair.'+a+'.'+b+(count?'.Count':'.Time')
  }
  const answer=q.match(/^답변대기(?:는|가|의)?(.*)$/)
  if(answer&&recent&&/^요?$/.test(answer[1]))return last?.[2]==='Time'?'answerTime':'answerCount'
  if(answer&&countQuery(answer[1]))return 'answerCount'
  if(answer&&(duration.test(answer[1])||time.test(answer[1])))return 'answerTime'
  const question=q.match(/^((?:제일|가장)오래(?:기다린|대기한))?(?:답변할)?질문(?:대기)?(?:은|는|이|가|도|의)?(.*)$/)
  if(question&&(recent||afterWait)){
   const tail=question[2]
   if(duration.test(tail)||time.test(tail))return 'questionTime'
   if(countQuery(tail))return 'questionCount'
   if((recent||question[1])&&/^요?$/.test(tail))return question[1]||last?.[2]==='Time'?'questionTime':'questionCount'
  }
  const ask=q.match(/^(?:내가|제가)?(?:답변이?필요한|답변대기(?:중인)?|답(?:변)?(?:해야하는|해야할|할))(작업|업무|건|것|게|거|질문)(?:은|는|이|가|을|를|의)?(.*)$/)
  if(ask&&!/할게$/.test(q)){
   const field=/^질문$/.test(ask[1])?'question':'answer'
   if(duration.test(ask[2])||time.test(ask[2]))return field+'Time'
   if(countQuery(ask[2])||/^(?:요|알려줘|알려주세요|보여줘|보여주세요)?$/.test(ask[2]))return field+'Count'
  }
  if(last&&(duration.test(q)||time.test(q)))return scopedTime
  if(last&&amount.test(q))return last[1]+'Count'
  if(recent&&/^(?:제일|가장)오래된(?:작업|업무|건|것|게)(?:은|는|이|가)?(?:요|몇분(?:째)?(?:이?야|인가요)|얼마나됐어)?$/.test(q))return scopedTime
  if(/^(?:왜|무슨이유로|뭐때문에)(?:응답)?대기(?:중)?(?:이?야|인가요|해|하는거야)$/.test(q)||
     /^(?:응답)?대기(?:중인(?:작업|업무|건|것)(?:은|는|이|의)?)?왜기다려(?:요)?$/.test(q))return 'waitReasons'
  const why=q.replace(/^(?:응답)?대기(?:중인(?:작업|업무|건|것)의?)?/,'')
  if((why!==q||recent)&&/^(?:이유|사유)(?:별로?)?(?:건수)?(?:가|는|를|은|이|을)?(?:요|뭐야|뭔가요|알려줘|알려주세요|보여줘|몇건(?:이야|인가요)?)?$/.test(why))return 'waitReasons'
  const corrected=q.replace(/^(?:승인|선택|로그인|입력|(?:전송(?:여부)?|시작|상태)(?:을|를)?확인)(?:대기|이?필요한작업)?(?:은|는|이|가)?(?:말고|대신|아니라|아니고)/,'')
  const reason=corrected.match(/^(?:오늘(?:은|의)?)?(?:내가|제가)?((?:가장|제일)오래(?:대기한|기다린|대기중인)?)?(승인|선택|로그인|입력|(?:전송(?:여부)?|시작|상태)(?:을|를)?확인)(.*)$/)
  if(reason){
   const [,longest,name,rest]=reason
   const field=fieldOf(name)
   const topic=/^승인$/.test(name)&&/^요청/.test(rest)?rest.slice(2):rest.replace(/^(?:(?:을|를)?해야(?:할|하는)(?=(?:작업|업무|건|것|게|거).+)|(?:이|가)?필요(?:한)?|(?:을|를)?(?:대기(?:중인?|한지)?|기다린지|기다리는|기다리고있는)|할(?=(?:작업|업무|건|것|게|거).*(?:몇|있|없|남았)))/,'')
   const short=recent&&/^(?:[은는도]요?|(?:은|는|도)?몇(?:건|개).*)$/.test(rest)
   const tail=topic.replace(/^(?:작업|업무|건수|대상|건|것|게|거|일)?(?:은|는|이|가|을|를|도|만)?/,'')
   const check=/확인$/.test(name)
   if((topic!==rest||check)&&(duration.test(tail)||time.test(tail)))return field+'Time'
   const named=check&&(countQuery(tail)||/^(?:건수|대상|작업|업무)/.test(rest)||longest)
   if((topic!==rest||short||named)&&(countQuery(tail)||/^(?:요|알려(?:줘|주세요|줄래요?)|보여(?:줘|주세요))?$/.test(tail))){
    const timed=longest||short&&last?.[2]==='Time'&&!countQuery(tail)
    return field+(timed?'Time':'Count')
   }
  }
  if((recent||afterWait)&&/^(?:어떤(?:(?:작업|업무)(?:이|가)|게)(?:가장|제일)오래(?:대기중이야|기다렸어|걸렸어)|(?:대기|대기시간)(?:가|이)(?:제일|가장)긴(?:건|것|작업|업무)(?:은|이뭐야)?)$/.test(q))return scopedTime
  if(duration.test(q))return afterWait||prior&&input!==q?'waitTime':undefined
  if(/^(?:몇분(?:이나|째)?|얼마나)(?:응답)?(?:대기중|기다리고있|기다렸)(?:이?야|인가요|어|어요|나요)$/.test(q))return scopedTime
  const m=q.match(/^(?:전체|모든)?((?:가장|제일)오래)?(?:응답)?(?:대기(?:중인?|한지?|하는)?|기다린지?|기다리는|기다리고있는)(?:작업|업무|건|것|게)?(?:은|는|이|가|을|를)?(.*)$/)
  if(!m)return
  const tail=m[2]
  if(m[1]&&/^(?:뭐야|뭔가요|어떤거야|어떤건가요|뭐예요)$/.test(tail))return scopedTime
  if(duration.test(tail)||time.test(tail))return scopedTime
  if(countQuery(tail)||/^(?:요|알려줘|알려주세요|보여줘|보여주세요)?$/.test(tail))
   return m[1]?scopedTime:'wait'
}
function hudDayScope(previous){
  if(previous?.startsWith('metric.'))return previous.split('.')[1]
  if(previous?.startsWith('diff.'))return 'compare'
  return {today:'today',todayWait:'today',yesterday:'yesterday',compare:'compare',pastProgress:'yesterday',pastCompare:'compare'}[previous]
}
function hudDayFollow(text,previous){
  const when=text.match(/^(오늘|어제)(?:은|는|의)?(?:업무|작업|기록|집계|걸로|거|것|걸)?(?:을|를|도|만)?(?:다시|한번더)(?:불러|조회해|알려|보여|확인해)(?:줘|주세요|줄래요?)$/)||
   text.match(/^(오늘|어제)(?:걸로|거는|것은|것도|거도)요?$/)
  if(when)return /^오늘$/.test(when[1])?'today':'yesterday'
  if(/^(?:어제(?:랑|와|하고)오늘|오늘(?:이?랑|과|하고)어제)(?:업무|기록|집계)?(?:를|을)?(?:다시|한번더)비교해(?:줘|주세요|줄래요?)$/.test(text))return 'compare'
  const period=hudDayScope(previous)
  if(!period)return
  if(/^(?:todayWait|pastProgress|pastCompare)$/.test(previous)&&/^(?:둘|두개|두가지|양쪽)(?:다|모두)(?:오늘|어제)(?:은|는|도)?요?$/.test(text))
   return /오늘/.test(text)?'todayWait':'pastProgress'
  if(previous.startsWith('metric.')&&/^(?:오늘|어제)(?:은|는|도)?요?$/.test(text))
   return 'metric.'+(/^오늘/.test(text)?'today':'yesterday')+'.'+previous.split('.')[2]
  const m=text.match(/^(?:그중(?:에서[도는]?|에는|에|엔)?|그가운데(?:서)?)(성공(?:한)?|실패(?:한)?|산출물|건너뜀|건너뛴|확인이?필요한)(?:업무|작업|건수|수|건|것|게|거)?(?:은|는|이|가|도)?(?:몇(?:건|개)(?:이?야|인가요|예요|이었어|였어|이나돼|인지알려줘)?|만알려(?:줘|주세요)|요?)$/)
  if(m){
   const field=/^성공/.test(m[1])?'ok':/^산출물/.test(m[1])?'outputs':/^건너/.test(m[1])?'skipped':'issue'
   return 'metric.'+period+'.'+field
  }
}
function hudWorkLookup(q,follow,previous){
  const lastQuery=previous
  previous=previous?.replace(/\.(?:sum|more|less|gap|longer|shorter|timeGap|secondsGap)$/,'')
  const lastMeasure=follow&&previous?.match(/\.(?:mean|median|shortest|longest(?=\+))(?:\+(?:mean|median|shortest|longest)){0,3}$/)?.[0]
  previous=previous?.replace(/\.(?:longest|min|max|known|mean|median|shortest)(?:\+(?:mean|median|shortest|longest)){0,3}$/,'')
  const words=q.replace(/^(?:그럼|그러면|아니(?:요|야)?(?=.*(?:말고|대신|아니)))/,'')
  const source=words.replace(/^((?:지금|현재|오늘|어제)?)(?:허브|hub)(?:의|에서|에)?/i,'$1')
  const swap=source.match(/^(?:오늘|어제|지금|현재)의?(?:업무(?:요약)?|작업|기록|내역|거|것|건)?(?:은|는|이|가)?(?:말고|대신|아니라|아니고|아닌)(오늘|어제|지금|현재)(.*)$/)
  const text=swap?swap[1]+swap[2]:source
  if(!follow&&source===words&&!/^(?:오늘|어제)(?:(?:이?랑|와|과|하고)(?:어제|오늘))?(?:의|은|는)?(?:(?:지금|현재)까지|누적)?업무/.test(text))return
  const daily=hudDayFollow(text,follow?previous:undefined)
  if(daily)return daily
  if(swap){
   const tail=swap[2].replace(/^(?:의|은|는)?(?:업무|작업|기록|내역|거|걸|것|건)?(?:은|는|만|을|를)?/,'')
   const past=/^어제$/.test(swap[1])
   if(/^(?:요|어때요?|어땠어요?|(?:요약|정리|조회)(?:해(?:줘|주세요)?)?|(?:다시)?(?:보여|알려)(?:줘|주세요))?$/.test(tail))
    return past?'yesterday':/^오늘$/.test(swap[1])?'today':'all'
   if(past&&/^(?:진행률|진행상황|진행중|대기|새답변)(?:은|는|이|을|가)?(?:요|어땠어|알려줘|알려주세요|보여줘|몇퍼센트였어)?$/.test(tail))return 'pastProgress'
  }
  const again=text.match(/^(오늘|어제)?(?:은|는)?(?:업무|작업|기록|거|걸|것)?(?:를|을)?(?:다시(?:조회해?|확인해|알려|보여)|재조회해?)(?:줘|주세요|줄래요?)?$/)
  if(again)return again[1]?/^어제$/.test(again[1])?'yesterday':'today':follow?'again':'all'
  const numbered=text.match(/^(오늘|어제|지금|현재)?(?:([1-9])번|(첫|두|세|네)번째)작업(?:의|은)?(?:지금|현재)?(?:진행률|진행상황)?(?:은|이|을)?(.*)$/)
  if(numbered){
   const [,when,digit,word,what]=numbered
   const delta=/^(?:비교해(?:줘|주세요)|얼마나(?:올랐|달라졌|바뀌었)(?:어|어요|나요))$/.test(what)
   if(delta||/^(?:요|알려줘|알려주세요|보여줘|다시확인해줘|몇(?:퍼(?:센트)?|프로|%)(?:야|인가요|였어|였나요)?|얼마나진행됐(?:어|어요|나요))?$/.test(what)){
    if(/^어제$/.test(when))return 'pastProgress'
    return (delta?'change':'busy')+(digit||{첫:1,두:2,세:3,네:4}[word])
   }
   return
  }
  const group=text.replace(/^(?:지금|현재|오늘|어제)(?:(?:이?랑|와|과|하고)(?:어제|오늘))?(?:은|는)?/,'')
  const per=group.replace(/^(?:진행률(?:은|이)?각각|각각|각작업|작업별로?|작업마다)(?:의|은|는)?/,'')
  if(per!==group){
   const question=per.replace(/^(?:진행률|진행상황)(?:은|이|을)?/,'')
   const delta=/^(?:비교(?:해(?:줘|주세요|줄래요?)?)?|얼마나(?:올랐|변했|달라졌|바뀌었)(?:어|어요|나요))$/.test(question)
   if(delta||question!==per&&/^(?:요|알려줘|알려주세요|보여줘)?$/.test(question)||
      /^(?:(?:몇(?:퍼(?:센트)?|프로|%)|얼마)(?:야|예요|인가요|였어|였나요)?|얼마나진행됐(?:어|어요|나요))$/.test(question)){
    if(/어제/.test(text))return /오늘|비교/.test(text)?'pastCompare':'pastProgress'
    return delta?'change':'busy'
   }
  }
  const yesterday=/^어제/.test(text)
  if(lastMeasure&&/^(?:전체|전체대기|모든대기)(?:는|은|도)요?$/.test(text))return 'known.all'+lastMeasure
  if(follow&&/^어제(?:(?:는|도)?요?|(?:와|랑|하고)비교(?:하면|해줘|해주세요))$/.test(text)&&/^(?:(?:un)?known\.[a-z]+(?:\+[a-z]+)?|threshold\.[a-z]+(?:\+[a-z]+)?\.(?:ge|gt|lt|le)\.(?:\d+|partial)|wait|waitTime|waitReasons|(?:pair\.[a-z]+\.[a-z]+\.|approval|selection|login|input|answer|question|delivery|startup|status)(?:Count|Time))$/.test(previous))return /비교/.test(text)?'pastCompare':'pastProgress'
  const statistic=/평균|최단|최장|최소|최대|최솟값|최댓값|중(?:앙|간)값|짧|통계|(?:제일|가장)(?:오래|긴)/.test(text)
  const whole=source!==words&&(/^(?:지금|현재)?(?:(?:제일|가장)오래)?(?:대기|기다|(?:\d+분|(?:\d+|한|두|세)시간).*(?:대기|기다))/.test(text)||statistic)
  const todayStats=/^오늘(?:은|의)?/.test(text)&&!/어제|지금|현재/.test(text)&&(statistic||/합계|합치|합해|합쳐|더많|더적|더오래|더길|차이/.test(text))
  const waiting=hudWaitIntent(text.replace(todayStats?/^오늘(?:은|의)?/:/^어제(?:는|의)?/,''),source!==words||follow&&['wait','waitTime','waitReasons'].includes(previous),
   follow&&!whole?previous:undefined,follow&&source===words&&text===source?lastQuery:undefined)
  if(waiting){
   if(todayStats)return 'todayWait'
   if(yesterday)return 'pastProgress'
   // Keep a filtered longest-wait question scoped unless the user asks for all waits.
   if(follow&&/^(?:threshold|(?:un)?known)\./.test(previous)){
    const topic=waiting.match(/^(?:pair\.([a-z]+)\.([a-z]+)\.|([a-z]+))(Count|Time)$/)
    if(topic){
     const scope=topic[3]==='wait'?'all':topic[3]||topic[1]+'+'+topic[2]
     if(lastMeasure&&source===words&&topic[4]==='Count'&&/^(?:그중(?:에서|에)?|그가운데)?(?:승인(?:요청)?|선택|로그인|입력|질문|답변(?:할질문)?|전송확인|시작확인|상태확인)(?:대기)?(?:은|는|도)요?$/.test(text))
      return previous.replace(/\.[a-z]+(?:\+[a-z]+)?/,'.'+scope)+lastMeasure
     const implicit=topic[4]==='Time'&&source===words&&!/전체|모든|응답|지금|현재/.test(text)&&scope===previous.split('.')[1]
     if(implicit||/^(?:그중|그가운데)/.test(text))
      return previous.replace(/\.[a-z]+(?:\+[a-z]+)?/,'.'+scope)+(topic[4]==='Time'?'.longest':'')
    }
   }
   return waiting
  }
  const difference=hudDayDifference(text,follow?previous:undefined)
  if(difference)return difference
  // A read-only request for an unsupported statistic must not fall through to a command.
  const waitScope=/대기|기다린/.test(text)||follow&&/^(?:wait|threshold\.|(?:un)?known\.|pair\.|(?:approval|selection|login|input|answer|question|delivery|startup|status)(?:Count|Time)$)/.test(previous)
  if(waitScope&&/평균|중(?:앙|간)(?:값|대기시간)|최단|최장|최솟값|최댓값|통계|표준편차|분산|백분위|사분위/.test(text)&&
     !/[:：]|뒤|(?:분|초|시간|일)후|알림|일정|예약|전송(?!확인)|보내|메일|저장|실행|작성|승인해|취소|삭제|하지마|주지마|명령|코드|매출|설정/.test(text)&&
     /(?:은|는|이야|인가|나요|까요|죠|요|어때|얼마야|얼마나돼|궁금해|보고싶어|알고싶어|볼수있어|보여줘|알려줘|말해줘|줄래|비교해줘|부탁해|다시불러줘|통계|표준편차|분산|백분위|사분위|만)$/.test(text))return 'waitHelp'
  const earlier=text.replace(/^(?:아까|직전조회|이전조회|지난조회)(?:이?랑|보다|와|하고|대비)/,'')
  if(earlier!==text&&/^(?:(?:업무|작업)?(?:진행률|진행상황|건수)?(?:을|를)?비교(?:해(?:줘|주세요|줄래요?)?)?|(?:업무|작업)?진행률(?:은|이)?(?:요|어때요?)?|얼마나진행됐어(?:요)?)$/.test(earlier))return 'change'
  if(/^(?:업무|작업)?(?:(?:뭐가|무엇이|어떻게)(?:달라졌|바뀌었|변했)(?:어|어요|나요)|(?:달라진|바뀐)(?:거|점|게)(?:있어|있나요|은|뭐야)?|진행률(?:이)?(?:얼마나|몇(?:퍼센트|%))(?:올랐|늘었|달라졌|바뀌었)(?:어|어요|나요))$/.test(earlier))return 'change'
  const clock=text.replace(/^(?:지금|현재)(?:은|는)?/,'')
  if(clock!==text&&/^(?:업무|작업|상황|현황|상태)?(?:은|는)?(?:요|어때요?|몇건(?:이야|인가요)?)?$/.test(clock))return 'all'
  const live=clock.match(/^(?:오늘(?:은|의)?)?(?:업무|작업)?(진행률|진행상황|진행중|대기|새답변)(?:인작업)?(?:은|는|이|가|을|를)?(?:요|어때요?|알려줘|알려주세요|보여줘|몇(?:건|개|퍼센트|%)(?:야|이야|인가요)?)?$/)
  if(live)return /^대기$/.test(live[1])?'wait':/^새답변$/.test(live[1])?'reply':'busy'
  const day=text.match(/^(오늘|어제|지금까지|현재까지)(?:의|은|는|도)?(.+)$/)
  const pair=text.match(/^(오늘|어제)(?:이?랑|와|과|하고)(오늘|어제)(?:의|은|는)?(.+)$/)
  const both=pair&&pair[1]!==pair[2]
  const raw=both?pair[3].replace(/^각각(?:의)?/,''):day?day[2]:text
  const scope=day&&!both&&!/^어제$/.test(day[1])?
   raw.replace(/^(?:(?:업무|작업)(?:은|는|이|가)?)?(?:지금까지|현재까지|누적)(?:의|는)?/,''):raw
  const topic=scope.replace(/^(?:업무|작업|실행)(?:은|는|이|가)?/,'')
  const count=topic.replace(/^(?:(?:성공|실패)(?:한(?:업무|작업|건|것|게))?|산출물|건너뜀|건너뛴(?:작업|업무|건|게|것)|확인이?필요한(?:작업|건|게))(?:은|는|이|가|도)?/,'')
  if(!day&&(!follow||topic===count&&!/^총몇(?:건|개)/.test(topic)))return
  const question=both?count.replace(/^각각/,''):count
  if(both&&/^(?:건수(?:를)?)?비교(?:해(?:줘|주세요|줄래요?)?)?$/.test(question))return 'compare'
  const short=topic!==count&&/^요?$/.test(question)&&/(?:은|는|도|건|게|것)요?$/.test(topic)
  if(short||/^(?:총?몇(?:건|개)(?:씩)?(?:이?야|인가요|이에요|예요|이?었(?:어|어요|나요|지)|였(?:어|어요|나요|지)|(?:이나|나|이|가)?(?:성공했|실패했|완료됐)(?:어|어요|나요))?|(?:건수|수)(?:도|는|를)?(?:알려줘|알려주세요|보여줘)?)$/.test(question))
   return both?'compare':!day?'dailyCount':/^어제$/.test(day[1])?'yesterday':'today'
}

function hudWorkPeriod(q,follow,previous){
  if(!q||q.length>100)return;
  const lookup=hudWorkLookup(q,follow,previous);
  if(lookup==='dailyCount')return hudDayScope(previous);
  if(lookup)return ['all','reply','review','busy'].includes(lookup)?'live':lookup;
  const plain=q.replace(/^(?:그럼|그러면)/,'').replace(/(?:허브|hub)(?:의|에서)?/i,'');
  if((/허브|hub|업무/i.test(q)||follow&&!/일정/.test(q))&&
     /^(?:(?:그저께|그제|내일|모레|(?:지난|이번|다음)[주달])(?:의|은|는)?(?:업무|작업|일정|진행률)?|(?:오늘|어제)?일정(?:목록)?)(?:은|는|을|이)?(?:요약|정리|브리핑|현황|기록|몇건(?:이야|인가요)?|어땠어)?(?:해줘|해주세요|알려줘|알려주세요|보여줘|조회해줘|요)?$/.test(plain))return 'range';
  const prefix=/^(?:지금|현재|오늘|어제)?허브(?:의|에서)?/;
  const scoped=prefix.test(q)||/^(?:오늘|어제)(?:(?:이?랑|와|과|하고)(?:어제|오늘))?의?업무/.test(q);
  if(!scoped&&!follow)return;
  const past=q.replace(/^(?:그럼|그러면)/,'').replace(/^(오늘|어제)?(?:허브|hub)(?:의|에서)?/i,'$1')
    .replace(/(?:진행률)?(?:이?랑|와|과|하고)(?:어제|오늘)/,'');
  if(/어제/.test(q)&&/^(?:어제|오늘)(?:의|는)?(?:업무|작업)?(?:진행률|진행상황|진척도?|대기|새답변|진행중(?:인업무|이던작업)?|몇퍼센트까지진행)(?:은|는|이|을|가)?(?:어땠어|어때|몇(?:건|퍼(?:센트)?|%)(?:이?야|이?었어|였어|였나요|인가요)?|됐어|알려줘|알려줄래|알려주세요|보여줘|확인해줘|정리해줘|비교해(?:줘|주세요))?$/.test(past))
    return /오늘|비교/.test(q)?'pastCompare':'pastProgress';
  const text=q.replace(scoped?prefix:/^(?:그럼|그러면)/,'').replace(/^(오늘|어제)의(?=업무)/,'$1');
  if(/^(?:오늘|어제)(?:(?:이?랑|와|과|하고)(?:어제|오늘)?(?:업무를?)?(?:비교(?:해줘|해주세요|해줄래|해서알려줘|하면)?|(?:은|는)?뭐가달라졌어)|보다(?:오늘|어제)(?:은|는)?어때요?)$/.test(text))return 'compare';
  if(/^(?:뭐|무엇)부터(?:확인할까|볼까|봐야해)$/.test(text))return 'live';
  const day=/^(?:오늘|어제)(?:은|는|도)?(?:(?:업무|작업)(?:은|는)?)?(?:(?:성공|실패)(?:한작업)?(?:은|는|가)?)?(?:몇건(?:이야|인가요|이에요|이었어요?|이었나요|이?(?:(?:성공|실패)했|완료됐)어요?)?|뭐했어|어때요?|어땠어요?|요약|정리|요)?$/.test(text);
  if(!day&&!(scoped&&/^(?:오늘|어제)?(?:업무|작업|데이터)?(?:요약|현황|상태|진행률|진행상황|정리|브리핑|기록|실행(?:결과|기록|내역)|뭐했어|몇건이야)(?:해줘|알려줘|보여줘|해줄래|해주세요)?$/.test(text)))return;
  return /어제/.test(q)?'yesterday':/오늘/.test(q)&&!/진행률/.test(q)?'today':'live';
}

function hudDayPanel(day,period,compact=false,field){
  const expected=new Date(Date.now()+9*3600000-(period==='yesterday'?86400000:0)).toISOString().slice(0,10);
  const metrics={ok:'실행 성공',issue:'실패·확인 필요',outputs:'산출물',skipped:'건너뜀'};
  if(!day||typeof day.partial!=='boolean'||day.date!==expected||
     !['total',...Object.keys(metrics)].every(k=>Number.isSafeInteger(day[k])&&day[k]>=0&&day[k]<=day.total)||
     day.ok+day.issue+day.skipped>day.total)return;
  if(!day.total)return '<p role="status">'+(day.partial?'조회 범위를 벗어난 날짜입니다.':'이날 기록된 업무가 없습니다.')+'</p>';
  const info=esc(day.date)+' · 한국 시간 · 집계 '+day.total+'건'+(day.partial?' · 일부 기록만 집계':'');
  return '<div class="ums">'+info+'</div>'+Object.entries(metrics).filter(([k])=>!field||field===k).map(([k,label])=>{
    const row=`<strong>${label} <span class="badge">${day[k]}건</span></strong>`;
    return compact?row:'<section>'+row+'</section>';
  }).join('');
}

// Only status labels from hud-brief are public. A missing detail does not invalidate its count.
function hudWorkReason(kind,row){
  // The Hub sends these fixed status keys in Korean regardless of the UI language.
  const labels=kind==='wait'?[
    [/^전송 확인$/,'전송 확인'],[/^승인 필요$/,'승인 필요'],[/^선택 필요$/,'선택 필요'],
    [/^로그인 필요$/,'로그인 필요'],[/^시작 확인$/,'시작 확인'],[/^입력 필요$/,'입력 필요'],
    [/^상태 확인$/,'상태 확인'],[/^답변할 질문$/,'답변할 질문'],[/^답변 필요$/,'답변 필요']
  ]:[
    [/^프로젝트 검토$/,'프로젝트 검토'],[/^예약 확인$/,'예약 확인'],[/^산출물 검증$/,'산출물 검증'],
    [/^공유 이슈$/,'공유 이슈'],[/^허브 오류$/,'허브 오류'],[/^알림 확인$/,'알림 확인']
  ]
  const label=typeof row?.label==='string'&&labels.find(([key])=>key.test(row.label))?.[1]
  if(!label)return '세부 상태 확인 불가'
  const minutes=row.minutes
  const timed=kind==='wait'&&Number.isSafeInteger(minutes)&&minutes>0&&minutes<=Date.now()/60000
  return label+(timed?' · '+minutes+'분 대기':'')
}

const hudWaitReasons={
  approvalCount:['승인 필요','승인 대기','전체 승인 대기 건수는 확인할 수 없어요.'],
  selectionCount:['선택 필요','선택 대기','전체 선택 대기 건수는 확인할 수 없어요.'],
  loginCount:['로그인 필요','로그인 대기','전체 로그인 대기 건수는 확인할 수 없어요.'],
  inputCount:['입력 필요','입력 대기','전체 입력 대기 건수는 확인할 수 없어요.'],
  answerCount:['답변 필요','답변 필요','세부 상태 확인 불가'],
  questionCount:['답변할 질문','답변할 질문','세부 상태 확인 불가'],
  deliveryCount:['전송 확인','전송 확인','세부 상태 확인 불가'],
  startupCount:['시작 확인','시작 확인','세부 상태 확인 불가'],
  statusCount:['상태 확인','상태 확인','세부 상태 확인 불가']
}
// Use complete, consistent totals only. A four-row preview cannot establish coverage.
function hudWaitCoverage(data,key){
  const all=key==='all',wait=data.counts.wait,rows=data.items.wait
  if(!data.waitTimes||!data.waitDisabled)return
  let total=0,known=0,off=0,longest=-1
  for(const [field,[label]] of Object.entries(hudWaitReasons)){
   const name=field.slice(0,-5)
   if(!all&&name!==key)continue
   const count=data[field],stats=data.waitTimes[name],disabled=data.waitDisabled[name]??0
   const n=stats===undefined?0:stats?.known
   const visible=rows.filter(r=>r?.label===label)
   const timed=visible.filter(r=>r.minutes!==undefined)
   if(!Number.isSafeInteger(count)||count<visible.length||count>wait-total||
      !Number.isSafeInteger(n)||n<timed.length||n-timed.length>count-visible.length||
      !Number.isSafeInteger(disabled)||disabled<0||disabled>count-n)return
   if(stats!==undefined){
    const m=stats?.longest
    if(!n||!Number.isSafeInteger(m)||m<0||m>Date.now()/60000||
       timed.some(r=>!Number.isSafeInteger(r.minutes)||r.minutes<0||r.minutes>m)||
       n===timed.length&&!timed.some(r=>r.minutes===m))return
    longest=Math.max(longest,m)
   }
   total+=count
   known+=n
   off+=disabled
  }
  if(all&&(total!==wait||known&&longest!==Math.max(...rows.map(r=>r?.minutes??-1))))return
  return {total,known,off,longest}
}
function hudWaitAvailability(key,data,longest,known){
  if(key.includes('+')){
   const parts=key.split('+').map(k=>hudWaitAvailability(k,data,longest,known))
   return {text:parts.map(r=>r.text).join(' '),retry:parts.some(r=>r.retry)}
  }
  const stats=hudWaitCoverage(data,key)
  if(!stats)return {text:'대기 시간을 확인할 수 없어요.',retry:true}
  const title=key==='all'?'응답 대기':hudWaitReasons[key+'Count'][1]
  const missing=stats.total-stats.known
  const heading=title+' '+stats.total+'건'+'. '
  if(known){
   const time=stats.longest>0?stats.longest+'분':'1분 미만'
   const note=longest&&stats.known?' '+'확인된 최장 대기'+' '+time+'.':''
   return {min:stats.known,max:stats.known,top:stats.known?stats.longest:null,text:heading+'대기 시간 확인'+' '+stats.known+'건'+'.'+note}
  }
  const note=longest&&missing?' '+'대기 시간을 확인할 수 없어요.':''
  return {min:missing,max:missing,text:heading+'대기 시간 미확인'+' '+missing+'건'+'.'+note}
}
function hudWaitUnavailable(heading,coverage){
  if(coverage?.total&&coverage.total===coverage.off)
   return {text:heading+'SMART가 꺼져 있어 대기 시간을 확인할 수 없어요.'}
  return {text:heading+'대기 시간을 확인할 수 없어요.',retry:true}
}
function hudWaitBins({waitBuckets,waitTriples},name){
  const bins=waitBuckets&&Object.hasOwn(waitBuckets,name)?waitBuckets[name]:[]
  if(!Array.isArray(bins)||bins.length>64)return
  if(!waitTriples||!Object.hasOwn(waitTriples,name))return bins
  const values=waitTriples[name]
  if(!Array.isArray(values)||!values.length||values.length%3||values.length>3*(512-bins.length)||
     waitBuckets&&bins.length!==64)return
  const result=bins.slice()
  for(let i=0;i<values.length;i+=3)
   result.push({minutes:values[i],count:values[i+1],over:values[i+2]})
  return result
}
const hudWaitLabels={mean:'평균 대기',median:'대기 시간 중앙값',shortest:'최단 대기',longest:'최장 대기'}
function hudWaitSeconds(n){
  const m=Math.floor(n/60),s=n%60
  if(!n)return '1초 미만'
  return (m?'{n}분'.replace('{n}',m):'')+(m&&s?' ':'')+(s?'{s}초'.replace('{s}',s):'')
}
function hudWaitStatistic(detail,samples,matched,coverage,stats,limited,ranked,skipped){
  const label=hudWaitLabels[detail]
  // Compute from weighted minute buckets without expanding one entry per job.
  const value=upper=>{
   if(detail==='longest'){
    const {m,over}=samples.at(-1)
    return (m+Number(upper&&over>0))*60
   }
   let i=skipped,sum=0,left,right
   for(const {m,count,over} of samples){
    const remainder=upper?over:0
    const at=k=>i+count>k?m+Number(k>=i+count-remainder):undefined
    left??=at(Math.floor((matched-1)/2))
    right??=at(Math.floor(matched/2))
    if(detail==='shortest')return (m+Number(remainder===count))*60
    sum+=m*count+remainder
    i+=count
   }
   return detail==='mean'?sum*60/matched:(left+right)*30
  }
  const low=ranked?value(false):0,high=ranked?value(true):(coverage.longest+1)*60
  if(stats!==undefined&&matched===coverage.known&&!limited&&(detail!=='longest'||stats?.longest!==undefined)){
   const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<(coverage.longest+1)*60
   const n=stats?.[detail]
   if(stats?.known!==matched||![stats.mean,stats.median,stats.shortest].every(valid)||
      stats.longest!==undefined&&(!valid(stats.longest)||Math.floor(stats.longest/60)!==coverage.longest||stats.longest<Math.max(stats.mean,stats.median))||
      stats.shortest>Math.min(stats.mean,stats.median)||n<Math.floor(low)||
      (low===high?n!==Math.floor(low):n>=Math.ceil(high)))return
   return n
  }
  if(!ranked)return null
  if(low===high)return Math.floor(low)
  if(high<=60)return label+' '+'1분 미만'+'.'
  return label+' '+'{n}분 이상 {m}분 미만.'.replace('{n}',Math.floor(low/60)).replace('{m}',Math.ceil(high/60))
}
function hudWaitThreshold(kind,data){
  const [,key,test,n,suffix]=kind.split('.'),plain=kind.startsWith('known.')
  const op=plain?'ge':test,limit=plain?0:Number(n),detail=plain?test:suffix
  const measures=detail==='peak'?['longest']:detail?.split('+')
  let samples=detail!=='longest'&&measures?.length<=4&&measures.every(k=>/^(?:mean|median|shortest|longest)$/.test(k))?[]:null
  if(n==='partial')return {text:'대기 시간은 1분 단위로 물어봐 주세요.'}
  if(key.includes('+')){
   const parts=key.split('+').map(k=>hudWaitThreshold(kind.replace(key,k),data))
   const shared=parts[0].omission
   if(shared&&parts.every(r=>r.omission===shared))
    return {text:parts.map(r=>r.text.replace(' '+shared,'')).join(' ')+' '+shared}
   return {text:parts.map(r=>r.text).join(' '),retry:parts.some(r=>r.retry)}
  }
  const inclusive=op==='ge'||op==='lt'
  const all=key==='all',wait=data.counts.wait,rows=data.items.wait
  const [label,title]=all?['','응답 대기']:hudWaitReasons[key+'Count']
  const unavailable={text:'대기 시간을 확인할 수 없어요.',retry:true}
  const total=all?wait:data[key+'Count']??(wait===rows.length?rows.filter(r=>r.label===label).length:null)
  if(!Number.isSafeInteger(total)||total<0||total>wait||!Number.isSafeInteger(limit)||!plain&&limit<1)return unavailable
  let heading=title+' '+total+'건'+'. '
  const coverage=samples||detail==='known'?hudWaitCoverage(data,key):null
  if(samples&&!coverage)return unavailable
  if(samples&&!total)return {text:heading.trim()}
  if(detail==='known'){
   if(!coverage)return unavailable
   if(!coverage.known)return hudWaitAvailability(key,data,false,true)
   heading+='대기 시간 확인'+' '+coverage.known+'건'+'. '
  }
  const below=op==='lt'||op==='le'
  let known=0,matched=0,limited=0,longest=-1,hiddenMax=-1
  function include(m,count,over){
   const above=m>limit?count:m<limit?0:inclusive?count:over
   const selected=below?count-above:above
   matched+=selected
   if(selected)longest=Math.max(longest,m)
   if(samples&&selected)samples.push({m,count:selected,over:below&&m===limit&&!inclusive?0:over})
  }
  const valid=m=>Number.isSafeInteger(m)&&m>=0&&m<=Date.now()/60000
  if(data.waitBuckets===undefined&&data.waitTriples===undefined){
   for(const row of rows){
    const m=row?.minutes
    if(!valid(m)||!all&&row.label!==label)continue
    // The preview has whole minutes only, so an exact boundary can be ambiguous.
    if(m===limit&&!inclusive){
     limited++
     if(below)hiddenMax=limit
     continue
    }
    known++
    include(m,1,samples?1:0)
   }
  }else{
   for(const list of [data.waitBuckets,data.waitTriples])
    if(list!==undefined&&(!list||typeof list!=='object'||Array.isArray(list)))return unavailable
   let sum=0
   for(const field of Object.keys(hudWaitReasons)){
    const name=field.slice(0,-5),count=data[field]
    if(!Number.isSafeInteger(count)||count<0||count>wait)return unavailable
    sum+=count
    if(!all&&name!==key)continue
    const bins=hudWaitBins(data,name),stats=data.waitTimes?.[name]
    if(!bins)return unavailable
    const shown=rows.filter(r=>r?.label===hudWaitReasons[field][0])
    if(shown.length>count)return unavailable
    for(const {minutes:m} of shown){
     if(m===undefined)continue
     const bin=bins.find(b=>b?.minutes===m)
     if(!bin||bin.count<shown.filter(r=>r.minutes===m).length)return unavailable
    }
    let seen=0,previous=Infinity
    for(const bin of bins){
     const {minutes:m,count:c,over}=bin||{}
     if(!valid(m)||m>=previous||!Number.isSafeInteger(c)||c<=0||c>count-seen||
        !Number.isSafeInteger(over)||over<0||over>c)return unavailable
     previous=m
     seen+=c
     include(m,c,over)
    }
    if((seen||stats)&&(!seen||!Number.isSafeInteger(stats?.known)||stats.known>count||stats.known<seen||
       stats.longest!==bins[0]?.minutes||bins.length<64&&stats.known!==seen))return unavailable
    // Omitted bins are strictly shorter than the last transmitted minute.
    const omitted=(stats?.known||0)-seen
    if(omitted&&previous===0)return unavailable
    if(omitted&&(below||limit<previous))
     hiddenMax=Math.max(hiddenMax,below?Math.min(previous-1,inclusive?limit-1:limit):previous-1)
    if(limit<previous)limited+=omitted
    else{
     known+=omitted
     if(below)matched+=omitted
    }
    known+=seen
   }
   if(sum!==wait)return unavailable
  }
  if(coverage){
   if(coverage.known<known+limited)return unavailable
   if((data.waitTriples||data.waitBuckets)&&coverage.known!==known+limited)return unavailable
   limited=coverage.known-known
   // No filter applies to the whole queue, including known waits outside the preview.
   if(plain){
    known=matched=coverage.known
    limited=0
   }
  }
  if(known+limited>total)return unavailable
  if(!known&&total&&!(samples&&limited))return hudWaitUnavailable(heading,hudWaitCoverage(data,key))
  const missing=known+limited<total?' '+'대기 시간 미확인'+' '+(total-known-limited)+'건'+'.':''
  const partial=limited?' '+'조건 확인 불가'+' '+limited+'건'+'.':''
  let note=''
  if(detail==='longest'&&(matched||limited)){
   if(longest<0||hiddenMax>longest)note=' '+'조건에 맞는 최장 대기는 확인할 수 없어요.'
   else{
    const label=known===total?'최장 대기':'확인된 최장 대기'
    const time=op==='gt'&&longest===limit?'{n}분 초과 {m}분 미만.'.replace('{n}',limit).replace('{m}',limit+1):
     longest?'{n}분.'.replace('{n}',longest):'1분 미만'+'.'
    note=' '+label+' '+time
   }
  }
  const range=({ge:'{n}분 이상',gt:'{n}분 초과',lt:'{n}분 미만',le:'{n}분 이하'})[op].replace('{n}',limit)
  // Unknown starts and omitted minutes are both possible matches.
  const maximum=matched+(total-known)
  const count=known===total?matched+'건':
   detail==='min'&&matched?'최소 {n}건'.replace('{n}',matched):
   detail==='max'||(!matched&&detail!=='min')?'최대 {n}건'.replace('{n}',maximum):
   '최소 {n}건, 최대 {m}건'.replace('{n}',matched).replace('{m}',maximum)
  if(samples){
   if(!plain)heading+=range+' '+count+'. '
   if(!matched&&!limited)return {text:heading.trim()+missing}
   const skipped=matched-samples.reduce((n,b)=>n+b.count,0)
   const complete=!skipped&&!limited
   if(samples.length){
    // A minute shared by multiple reasons must rank exact waits before partial minutes.
    const minutes=new Map()
    for(const {m,count,over} of samples){
     const bin=minutes.get(m)||{m,count:0,over:0}
     bin.count+=count
     bin.over+=over
     minutes.set(m,bin)
    }
    samples=[...minutes.values()].sort((a,b)=>a.m-b.m)
   }
   // Only ranks strictly above every omitted minute are fixed. Both middle ranks must be visible.
   const top=data.waitBuckets||data.waitTriples?samples.reduce((n,b)=>n+(b.m>hiddenMax?b.count:0),0):0
   let seconds
   const stats=measures.map(k=>{
    const ranked=complete||k==='longest'&&top>0||k==='median'&&!limited&&top>Math.floor(matched/2)
    const value=hudWaitStatistic(k,samples,matched,coverage,data.waitStats?.[key],limited,ranked,skipped)
    if(!Number.isSafeInteger(value))return value
    if(measures.length===1&&known===total&&!limited)seconds=value
    return hudWaitLabels[k]+' '+hudWaitSeconds(value)+'.'
   })
   if(stats.includes(undefined))return unavailable
   if(detail==='peak'){
    const s=data.waitStats?.[key]
    if(matched===1&&![s?.shortest,s?.median,s?.mean].every(n=>n===s?.longest))return unavailable
    return {seconds:s?.longest}
   }
   const values=stats.filter(Boolean)
   let omission
   if(values.length<stats.length){
    const labels=measures.filter((_,i)=>stats[i]===null).map(k=>hudWaitLabels[k])
    const unavailable='시간 정보 부족으로 계산 불가.'
    if(values.length)omission=labels.join(', ')+' · '+unavailable
    values.push(omission||unavailable)
   }
   const stat=values.join(' ')
   const basis=matched&&coverage.known<total&&!limited?'확인된 {n}건 기준'.replace('{n}',matched)+' ':''
   return {text:heading+basis+stat+missing+partial,omission,seconds}
  }
  const top=longest>=0&&hiddenMax<=longest&&known+limited===total?longest:null
  return {min:matched,max:maximum,top,text:heading+range+' '+count+'.'+note+missing+partial}
}
function hudWaitCompare(kind,data){
  const parts=kind.split('.'),op=parts.pop(),timed=/^(?:longer|shorter|timeGap|secondsGap)$/.test(op)
  const pair=parts[0]==='pair',keys=pair?parts.slice(1,3):parts[1].split('+')
  if(keys.length!==2||keys[0]===keys[1]||!keys.every(k=>Object.hasOwn(hudWaitReasons,k+'Count')))throw Error()
  const base=parts.join('.')
  const metric=timed&&/^(?:mean|median|shortest)$/.test(parts.at(-1))?parts.at(-1):null
  if(parts[3]==='partial')return hudWaitThreshold(base,data)
  const titles=keys.map(k=>hudWaitReasons[k+'Count'][1])
  const replies=keys.map((key,i)=>{
   const count=hudWaitCount(key+'Count',data)
   if(count.retry)return {retry:true,text:titles[i]+' · '+count.text}
   const one=pair?key+parts[3]:base.replace(parts[1],key)+(timed&&!metric?'.longest':'')
   const r=pair&&!timed?count:hudWaitCount(one,data)
   if(r.retry&&!r.text.includes(titles[i]))r.text=titles[i]+' · '+r.text
   return r
  })
  const [a,b]=replies,retry=replies.some(r=>r.retry)
  let details=replies.map(r=>r.text.replace(/([^.!?])$/,'$1.')).join(' ')
  let lead='두 유형을 비교할 정보가 부족해요.'
  if(metric&&a.seconds!=null&&b.seconds!=null){
   const diff=Math.abs(a.seconds-b.seconds),name=hudWaitLabels[metric]+' · '
   if(!diff)lead=name+'초 단위로는 같아요.'
   else if(op==='timeGap'||op==='secondsGap'){
    const value=op==='secondsGap'?'{s}초'.replace('{s}',diff):hudWaitSeconds(diff)
    lead=name+'차이'+' '+value+'.'
   }else{
    const longer=a.seconds>b.seconds?0:1
    lead=name+(op==='shorter'?'더 짧은 쪽'+' · '+titles[1-longer]:'더 긴 쪽'+' · '+titles[longer])+'.'
   }
  }else if(timed&&a.top!=null&&b.top!=null){
   const peaks=keys.map((key,i)=>{
    if(data.waitStats?.[key]?.longest==null)return
    // Only use a validated whole-queue maximum if it survived this filter.
    const peak=hudWaitThreshold('known.'+key+'.peak',data).seconds
    const top=replies[i].top
    if(Math.floor(peak/60)!==top)return
    return parts[2]==='le'&&Number(parts[3])===top?top*60:peak
   })
   const exact=peaks.every(Number.isSafeInteger)
   const [left,right]=exact?peaks:[a.top,b.top]
   const diff=Math.abs(left-right)
   if(exact&&peaks.some(n=>!n||n%60)){
    details=keys.map((k,i)=>{
     const summary=hudWaitCount(pair?k+'Count':base.replace(parts[1],k),data)
     return summary.text+' '+hudWaitLabels.longest+' '+hudWaitSeconds(peaks[i])+'.'
    }).join(' ')
   }
   if(op==='secondsGap'&&!exact)lead='초 단위 차이는 확인할 수 없어요.'
   else if(!diff)lead=exact?'초 단위로는 같아요.':'분 단위로는 같아요.'
   else if(op==='timeGap'||op==='secondsGap'){
    const value=!exact?'{n}분'.replace('{n}',diff):op==='secondsGap'?'{s}초'.replace('{s}',diff):hudWaitSeconds(diff)
    lead=(exact?'최장 대기 차이':'분 단위 차이')+' '+value+'.'
   }else{
    const longer=left>right?0:1
    lead=op==='shorter'?'최장 대기가 더 짧은 쪽'+' · '+titles[1-longer]+'.':'최장 대기가 더 긴 쪽'+' · '+titles[longer]+'.'
   }
  }else if(!timed&&a.min!=null&&b.min!=null){
   if(op==='sum'||op==='gap'){
    const min=op==='sum'?a.min+b.min:Math.max(0,a.min-b.max,b.min-a.max)
    const max=op==='sum'?a.max+b.max:Math.max(a.max-b.min,b.max-a.min)
    lead=(op==='sum'?'두 유형 합계':'건수 차이')+' '+(min===max?min+'건':'최소 {n}건, 최대 {m}건'.replace('{n}',min).replace('{m}',max))+'.'
   }else if(a.min>b.max||b.min>a.max){
    const more=a.min>b.max?0:1
    lead=op==='less'?'건수가 더 적은 쪽'+' · '+titles[1-more]+'.':'건수가 더 많은 쪽'+' · '+titles[more]+'.'
   }else if(a.min===a.max&&b.min===b.max)lead='건수가 같아요.'
  }
  return {text:lead+' '+details,retry}
}
function hudWaitCount(kind,data){
  if(/\.(?:sum|more|less|gap|longer|shorter|timeGap|secondsGap)$/.test(kind))return hudWaitCompare(kind,data)
  if(/^known\..+(?:[.+](?:mean|median|shortest)|\+longest)$/.test(kind))return hudWaitThreshold(kind,data)
  if(/^(?:un)?known\./.test(kind))return hudWaitAvailability(kind.split('.')[1],data,/[.+](?:longest|mean|median|shortest)$/.test(kind),kind.startsWith('known.'))
  if(kind.startsWith('threshold.'))return hudWaitThreshold(kind,data)
  if(kind.startsWith('pair.')){
   const [,a,b,metric]=kind.split('.')
   if(![a,b].every(k=>Object.hasOwn(hudWaitReasons,k+'Count'))||!['Count','Time'].includes(metric))throw Error()
   const replies=[a,b].map(field=>{
    const reply=hudWaitCount(field+metric,data)
    const title=hudWaitReasons[field+'Count'][1]
    if(reply.retry&&!reply.text.includes(title))reply.text=title+' · '+reply.text
    return reply
   })
   return {text:replies.map(r=>r.text.replace(/([^.!?])$/,'$1.')).join(' '),retry:replies.some(r=>r.retry)}
  }
  const field=kind.endsWith('Time')?kind.slice(0,-4):null
  if(field)kind=field+'Count'
  const all=kind==='waitReasons'
  const unknown={text:all?'세부 상태 확인 불가':hudWaitReasons[kind][2],retry:true}
  const {wait}=data.counts,rows=data.items.wait
  const totals=new Map()
  for(const row of rows){
   const label=hudWorkReason('wait',{label:row?.label})
   if(label==='세부 상태 확인 불가')return unknown
   totals.set(label,(totals.get(label)||0)+1)
  }
  // Each full count includes its visible rows. A hidden row can have only one reason.
  let remaining=wait-rows.length
  for(const [key,[label]] of Object.entries(hudWaitReasons)){
   const n=data[key],visible=totals.get(label)||0
   if(n===undefined)continue
   if(!Number.isSafeInteger(n)||n<visible||n-visible>remaining)return unknown
   remaining-=n-visible
   totals.set(label,n)
  }
  if(all){
   if(!wait)return {text:'지금 응답 대기 중인 작업이 없어요.'}
   if(remaining)totals.set('사유 미확인',remaining)
   const list=[...totals].filter(([,n])=>n).map(([label,n])=>label+' '+n+'건')
   return {text:'응답 대기 '+wait+'건'+'. '+list.join(', ')+'.',retry:remaining>0}
  }
  if(data[kind]===undefined&&wait>rows.length)return unknown
  const [label,title]=hudWaitReasons[kind],count=totals.get(label)||0
  if(!field||!count)return {min:count,max:count,text:title+' '+count+'건'+'.'}
  const matches=rows.filter(row=>hudWorkReason('wait',{label:row.label})===label)
  return hudWaitTime(count,matches,title,data.waitTimes?.[field],hudWaitCoverage(data,field))
}
function hudWaitTime(count,rows,topic,stats,coverage){
  if(!count)return {text:'지금 응답 대기 중인 작업이 없어요.'}
  const heading=(topic?topic+' ':'응답 대기 ')+count+'건'+'. '
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=Date.now()/60000
  let minutes=-1,reason,known=0
  for(const row of rows){
   const n=row?.minutes
   if(!valid(n))continue
   const label=hudWorkReason('wait',{label:row.label})
   if(label==='세부 상태 확인 불가')continue
   known++
   if(n>minutes){minutes=n;reason=label}
  }
  const unavailable={text:heading+'대기 시간을 확인할 수 없어요.',retry:true}
  if(stats!==undefined){
   const {known:n,longest}=stats||{}
   if(!Number.isSafeInteger(n)||n<1||n<known||n-known>count-rows.length||
      !valid(longest)||longest<minutes||n===known&&longest!==minutes)return unavailable
   known=n
   minutes=longest
  }
  if(!topic&&coverage&&coverage.known>=known)known=coverage.known
  if(!known)return hudWaitUnavailable(heading,coverage)
  const title=known===count?'최장 대기':'확인된 최장 대기'
  const time=title+' '+(minutes?minutes+'분 · ':'1분 미만'+' · ')
  const missing=coverage&&known<count?' '+'대기 시간 미확인'+' '+(count-known)+'건'+'.':''
  return {top:known===count?minutes:null,text:(topic?time+topic+' '+count+'건'+'.':heading+time+reason+'.')+missing}
}
function hudProgressSnapshot(counts,busy){
  const progress=new Map();
  for(const row of busy){
    if(/^\d{1,12}$/.test(row.term)&&Number.isSafeInteger(row.startedAt)&&row.startedAt>0&&
       Number.isInteger(row.percent)&&row.percent>=0&&row.percent<100)
      progress.set(String(row.term),{startedAt:row.startedAt,percent:row.percent});
  }
  return {at:Date.now(),counts:{...counts},progress};
}

function hudProgressChanges(before,after,labels,byJob){
  byJob.clear();
  const age=after.at-before?.at;
  if(!before||age<0||age>300000)return '최근 5분 안에 비교할 조회가 없어요. 현재 상태를 표시합니다.';
  const notes=Object.keys(labels).filter(k=>before.counts[k]!==after.counts[k])
    .map(k=>labels[k]+' '+before.counts[k]+'건 → '+after.counts[k]+'건');
  let replaced=false,matched=false;
  for(const [key,row] of after.progress){
    const old=before.progress.get(key);
    if(!old)continue;
    if(old.startedAt!==row.startedAt){replaced=true;continue}
    matched=true;
    if(old.percent===row.percent)continue;
    if(after.counts.busy>1)byJob.set(key,old.percent);
    else notes.push('진행률 '+old.percent+'% → '+row.percent+'%');
  }
  if(byJob.size)notes.push('진행률이 달라진 작업 '+byJob.size+'건');
  if(replaced)notes.push('작업이 바뀌어 해당 진행률은 비교에서 제외했어요');
  if(!replaced&&!matched&&before.counts.busy&&after.counts.busy)notes.push('같은 작업의 진행률을 확인할 수 없어요');
  if(notes.length)return '직전 조회 대비 · '+notes.join(', ');
  return matched?'직전 조회와 건수, 진행률이 같아요.':'직전 조회와 건수가 같아요.';
}

// A brief is read-only. Share the original deadline and retry budget with reconnection.
async function hudFetchBrief(url,signal,started,timeout,claimRetry){
  const send=()=>fetch(url,{method:'POST',headers:{'x-studio':'1','x-signal':'1'},
   signal,cache:'no-store',mode:'same-origin',redirect:'error',referrerPolicy:'no-referrer'})
  const response=await send()
  if(response.status!==503||response.headers?.has('retry-after')||
     !/^application\/json\b/i.test(response.headers?.get('content-type')))return response
  const problem=await response.json().catch(()=>null)
  // Only the Studio error envelope is retryable, never a proxy page or a partial brief.
  if(typeof problem?.error!=='string'||!problem.error.trim()||Object.keys(problem).length!==1)return response
  const inTime=()=>{
   const elapsed=Date.now()-started
   return !signal.aborted&&elapsed>=0&&elapsed<timeout-1500
  }
  if(!inTime())return response
  await new Promise(resolve=>setTimeout(resolve,150))
  if(!inTime()||claimRetry&&!claimRetry())return response
  return send()
}
function openHudWork(panel,period='live',onPeriod,onFailure,workHistory={}) {
  const query=period;
  const metric=period.startsWith('metric.')?period.split('.'):null;
  if(metric)period=metric[1];
  const dayField=period.startsWith('diff.')?period.slice(5):'';
  if(dayField)period='compare';
  const numbered=/^(busy|change)[1-9]$/.test(period);
  const changes=period==='change'||numbered&&period.startsWith('change');
  const waitTime=period==='waitTime';
  const waitKind=period==='waitReasons'||/^(?:un)?known\./.test(period)||period.startsWith('threshold.')||period.startsWith('pair.')||Object.hasOwn(hudWaitReasons,period.replace(/Time$/,'Count'))?period:null;
  if(changes||numbered||waitTime||waitKind||period==='wait')period='live';
  let difference='';
  const byJob=new Map();
  const pastProgress=period==='pastProgress'||period==='pastCompare'||period==='todayWait';
  if(pastProgress)period=period==='pastCompare'?'compare':period==='todayWait'?'today':'yesterday';
  const initialPeriod=period;
  const labels={wait:'응답 대기',reply:'새 답변',review:'확인할 알림',busy:'진행 중'};
  const life=new AbortController();
  let timer,midnight,relink,request,last='',snapshot,disconnected=false;
  const currentTerm=(t,at)=>t.exited===null&&!(Number.isSafeInteger(at)&&t.startedAt>at);
  function rollover(now){
    // A resume or manual refresh may beat a delayed midnight callback.
    clearTimeout(midnight);
    midnight=setTimeout(()=>{
      if(snapshot&&period!=='live')render(snapshot);
      recover();
    },86400000-(now+9*3600000)%86400000);
  }
  const drawer=openDrawer({title:'허브 업무',focus:true,onClose:()=>{
    if(request)onFailure?.(true);
    life.abort();clearTimeout(timer);clearTimeout(midnight);clearTimeout(relink);
  },bodyHTML:`<div class="art-line"><span role="status" class="ums">업무 확인 중…</span>
    <button class="btn-sm ghost" data-again>새로고침</button></div>
    <div class="hud-period" role="group" aria-label="업무 조회 기간">
      <button class="ghost" data-period="live">지금</button>
      <button class="ghost" data-period="today">오늘</button>
      <button class="ghost" data-period="yesterday">어제</button>
      <button class="ghost" data-period="compare">비교</button>
    </div>
    <div class="hud-work"></div>
    <p class="ums">휴대폰에서도 “허브 업무 정리해 줘”, “뭐부터 볼까?”라고 물어보세요.</p>`,
    footerHTML:'<button class="btn-sm" data-attention-all>확인이 필요한 작업 전체 보기</button>'});
  drawer.querySelector('[data-attention-all]').onclick=()=>{
    drawer.close();
    openAttentionDrawer();
  };
  const box=drawer.querySelector('.hud-work'),note=drawer.querySelector('[role=status]');
  const again=drawer.querySelector('[data-again]');
  function showPeriod(next){
    period=next;
    for(const b of drawer.querySelectorAll('[data-period]'))b.setAttribute('aria-pressed',String(b.dataset.period===period));
    if(snapshot)return render(snapshot);
  }
  for(const b of drawer.querySelectorAll('[data-period]'))b.onclick=()=>{
    const reselect=period===b.dataset.period;
    const missing=showPeriod(b.dataset.period);
    // Returning to the original panel also restores its visible filter or comparison.
    onPeriod?.(period===initialPeriod?query:period);
    if((disconnected&&!snapshot)||(reselect&&(missing||disconnected)))void refresh();
  };
  showPeriod(period);
  function render(data,fresh=false,checks=8){
    clearTimeout(relink);
    const unresolved=new Set();
    const {version,counts,items,days}=data;
    if(version!==1)throw Error();
    const progressNote=pastProgress&&period!=='live'?'<p class="ums">대기 상태와 진행률은 현재 작업만 확인할 수 있어요. 아래는 날짜별 업무 집계입니다.</p>':'';
    let missing=false;
    function unavailable(){
      missing=true;
      if(period==='live'&&data.liveUnavailable===true)return '<p role="status">현재 업무 현황을 불러오지 못했습니다. 오늘이나 어제를 선택하거나 새로고침해 주세요.</p>';
      return '<p role="status">업무 기록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';
    }
    const invalidLive=data.liveUnavailable===true||!Object.keys(labels).every(k=>
      Number.isSafeInteger(counts?.[k])&&counts[k]>=0&&Array.isArray(items?.[k])&&
      items[k].length===Math.min(4,counts[k])&&items[k].every(row=>typeof row?.label==='string'));
    const next=fresh&&!invalidLive?hudProgressSnapshot(counts,items.busy):null;
    if(next&&changes)difference=hudProgressChanges(workHistory.last,next,labels,byJob);
    const focus=period===initialPeriod?metric?.[2]:undefined;
    let html=period==='live'&&invalidLive?unavailable():period==='compare'?progressNote+
      (dayField.startsWith('reverse.')?['today','yesterday']:['yesterday','today']).map(key=>`<section><strong>${key==='today'?'오늘':'어제'}</strong>${hudDayPanel(days?.[key],key,true,focus)||unavailable()}</section>`).join(''):
      period!=='live'?progressNote+(hudDayPanel(days?.[period],period,false,focus)||unavailable()):Object.keys(labels).map(k=>{
      const rows=items[k].map(row=>{
        const t=row.term&&state.terms.find(r=>String(r.id)===row.term&&currentTerm(r,data.at));
        if(!t&&/^\d{1,12}$/.test(row.term))unresolved.add(row.term);
        const old=k==='busy'?byJob.get(String(row.term)):undefined;
        const from=old===undefined?'':old+'% → ';
        const status=k==='wait'||k==='review'?hudWorkReason(k,row):labels[k];
        const label=esc(status)+(k==='busy'&&Number.isInteger(row.percent)&&row.percent>=0&&row.percent<100?
          ' · '+from+row.percent+'%':'');
        return t?`<button type="button" class="ghost" data-job="${esc(t.id)}">
          <span>${esc(termLabel(t)||'세션 '+t.id)}</span><small>${label} ↗</small></button>`:
          `<div class="ums">${label}</div>`;
      });
      return `<section><strong>${labels[k]} <span class="badge">${counts[k]}건</span></strong>
        ${rows.join('')}${counts[k]>rows.length?'<small>외 '+(counts[k]-rows.length)+'건</small>':''}</section>`;
    }).join('');
    if(next&&!missing)workHistory.last=next;
    if(dayField&&period==='compare'&&!missing)
      html='<p class="ums" role="status">'+esc(hudDayDifferenceText(days,dayField))+'</p>'+html;
    if(period==='live'&&!missing&&(waitTime||waitKind)){
      const detail=waitTime?hudWaitTime(counts.wait,items.wait,null,undefined,hudWaitCoverage(data,'all')):hudWaitCount(waitKind,data);
      missing=!!detail.retry;
      html='<p class="ums" role="status">'+esc(detail.text)+'</p>'+html;
    }
    if(period==='live'&&!missing&&numbered)html='<p class="ums">휴대폰의 작업 번호는 PC와 공유되지 않아요. PC의 현재 업무 목록을 표시합니다.</p>'+html;
    if(period==='live'&&!missing&&difference)html='<p class="ums" role="status">'+esc(difference)+'</p>'+html;
    onFailure?.(disconnected||missing);
    if(last!==html){
      const focusId=box.contains(document.activeElement)&&document.activeElement.dataset.job;
      box.innerHTML=last=html;
      if(focusId){
        const next=Array.from(box.querySelectorAll('[data-job]')).find(b=>b.dataset.job===focusId);
        (next||again).focus({preventScroll:true});
      }
    }
    // A brief can arrive before its terminals. Only reconcile local links, never resample progress.
    if(unresolved.size&&checks&&!disconnected){
      const restore=()=>{
        if(life.signal.aborted||!drawer.isConnected||document.hidden||request||disconnected||
           snapshot!==data||period!=='live')return;
        checks--;
        if(state.terms.some(t=>unresolved.has(String(t.id))&&currentTerm(t,data.at)))render(data,false,checks);
        else if(checks)relink=setTimeout(restore,750);
      };
      relink=setTimeout(restore,750);
    }
    return missing;
  }
  box.onclick=e=>{
    const id=e.target.closest('[data-job]')?.dataset.job;
    if(!id)return;
    const t=state.terms.find(r=>String(r.id)===id&&currentTerm(r,snapshot?.at));
    if(!t){note.textContent='종료된 작업입니다. 새로고침해 주세요.';return}
    drawer.close();
    panel.closest('#topAppFloat')?.querySelector('[data-taf-close]')?.click();
    select({kind:'term',id:t.id},'chat');
  };
  function recover(event){
    request?.abort();
    void refresh(event?'허브 연결 확인 중…':undefined);
  }
  async function refresh(message='업무 확인 중…'){
    if((request&&!request.signal.aborted)||document.hidden||!drawer.isConnected)return;
    clearTimeout(timer);
    const req=request=new AbortController();
    const started=Date.now(),timeout=8000;
    rollover(started);
    if(snapshot&&period!=='live')render(snapshot);
    box.setAttribute('aria-busy','true');
    note.textContent=(last?'이전 결과 · ':'')+message;
    // Keep keyboard focus during manual and automatic updates.
    again.setAttribute('aria-disabled','true');
    again.textContent='조회 중…';
    try{
      const signal=AbortSignal.any([life.signal,req.signal,AbortSignal.timeout(timeout)]);
      const r=await hudFetchBrief(hubWebAppBase('hud-studio')+'/hub-brief',signal,started,timeout);
      if(!r.ok)throw Error();
      const data=await r.json();
      if(req.signal.aborted||!drawer.isConnected)return;
      const age=Date.now()-started;
      if(age<0||age>=timeout)throw new DOMException('HUD read expired','TimeoutError');
      disconnected=false;
      render(data,true);
      snapshot=data;
      note.textContent='30초마다 갱신 · '+new Date().toLocaleTimeString();
    }catch(error){
      if(req.signal.aborted||life.signal.aborted)return;
      disconnected=true;
      onFailure?.(true);
      const detail=error?.name==='TimeoutError'?'응답이 늦었습니다. 새로고침해 주세요.':'허브와 Signal HUD Studio 연결을 확인하세요.';
      note.textContent=(last?'이전 결과 · ':'')+detail;
    }finally{
      if(request===req){
        box.removeAttribute('aria-busy');
        again.removeAttribute('aria-disabled');
        again.textContent='새로고침';
        request=null;
        if(drawer.isConnected&&!document.hidden)timer=setTimeout(refresh,30000);
      }
    }
  }
  window.addEventListener('online',recover,{signal:life.signal});
  window.addEventListener('offline',recover,{signal:life.signal});
  again.onclick=()=>{
    if(request)return;
    onPeriod?.();
    void refresh();
  };
  document.addEventListener('visibilitychange',recover,{signal:life.signal});
  void refresh();
}
