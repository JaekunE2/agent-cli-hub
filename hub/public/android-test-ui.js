'use strict';

function openAndroidTestDevice(attach) {
  const generation=viewGen;
  const term=state.sel.kind==='term'&&state.terms.find(t=>String(t.id)===String(state.sel.id));
  const recent=state.sel.id&&recentSession(state.sel.id);
  const target=term?`${termLabel(term)} · t:${term.id}`:recent?sessionLabel(recent):$('#bar h2')?.textContent||state.sel.id||'현재 대화';
  const drawer = openDrawer({ title: 'Android 테스트 기기', width: 480, focus: true,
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
      const {devices}=await api('/api/test-device',{requireOk:true,signal:controller.signal});
      if(!drawer.isConnected)return;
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
      status.textContent=first?'연결 가능':auth?'휴대전화에서 USB 디버깅을 승인하세요.':'데이터 USB 케이블로 휴대전화를 연결하세요.';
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
