'use strict';

function openAndroidTestDevice(attach) {
  const drawer = openDrawer({ title: 'Android 테스트 기기', width: 480, focus: true,
    bodyHTML: `<div class="sandbox-desktop">
      <p role="status" data-device-status>연결된 기기를 찾는 중…</p>
      <div class="review-controls"><label>기기 <select aria-label="Android 기기" disabled></select></label>
        <button type="button" class="btn-sm" data-device-reload>목록 갱신</button>
        <button type="button" class="primary btn-sm" data-device-open disabled>연결</button></div>
      <img alt="Android 화면" draggable="false" hidden>
      <div class="review-controls" data-device-actions hidden>
        <form class="review-controls"><label>기기에서 열 주소<input name="address" type="url" required maxlength="500"></label>
          <button type="submit" class="btn-sm">열기</button></form>
        <button type="button" class="btn-sm" data-device-back>뒤로</button>
        <button type="button" class="btn-sm" data-device-attach>현재 화면 첨부</button></div>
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
    status.textContent = '';
  }
  async function poll() {
    if (!drawer.isConnected || !token) return;
    if (document.hidden || pointer || busy) { again(); return; }
    busy = true;
    try { await screen(); again(); }
    catch (error) {
      showError(error);
      actions.hidden = true;
      image.hidden = true;
      connect.disabled = false;
    } finally { release(); }
  }
  async function list() {
    try {
      const { devices } = await api('/api/test-device', { requireOk: true, signal: controller.signal });
      if (!drawer.isConnected) return;
      device.replaceChildren();
      for (const row of devices) {
        const option = new Option(row.label + (row.state === 'device' ? '' : ' · 연결 확인 필요'), row.id);
        option.disabled = row.state !== 'device';
        device.add(option);
      }
      const ready = devices.some(row => row.state === 'device');
      device.disabled = connect.disabled = !ready;
      status.textContent = ready ? '' : 'Android를 USB로 연결하고 휴대전화에서 디버깅을 승인하세요.';
    } catch (error) { showError(error); }
  }
  refresh.onclick = () => { if (!busy) void list(); };
  connect.onclick = async () => {
    if (busy || !device.value) return;
    clearTimeout(timer);
    busy = true;
    connect.disabled = true;
    try {
      if (token) await post({ action: 'close', token });
      ({ token } = await post({ action: 'open', id: device.value }, { signal: controller.signal }));
      await screen();
      actions.hidden = false;
      add.hidden = !attach;
      again();
    } catch (error) { connect.disabled = false; showError(error); }
    finally { release(); }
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
    add.disabled = true;
    try { await attach(new File([frame], 'android-screen.png', { type: 'image/png' })); drawer.close(); }
    catch (error) { showError(error); }
    finally { add.disabled = false; }
  };
  void list();
}
