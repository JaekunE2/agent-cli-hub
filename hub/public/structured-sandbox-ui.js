'use strict';

async function openSandboxDialog(opener, chatId) {
  if (document.querySelector('[data-local-sandbox]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog';
  dialog.dataset.localSandbox = '';
  dialog.setAttribute('aria-labelledby', 'local-sandbox-title');
  dialog.innerHTML = `<form method="dialog">
    <h3 id="local-sandbox-title">Windows Sandbox</h3>
    <section class="sandbox-status" aria-live="polite">현재 실행 환경 확인 중…</section>
    <section class="sandbox-profile" data-sandbox-profiles hidden>
      <div class="row">
        <button type="button" class="primary btn-sm" data-sandbox-action="desktop">웹에서 열기</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="connect-running">Hub PC에서 열기</button>
      </div>
      <h4>저장된 실행 환경</h4>
      <label>저장된 설정 <select data-sandbox-select><option value="">새 설정</option></select></label>
      <label>이름 <input data-sandbox-name maxlength="60" placeholder="예: 격리 테스트"></label>
      <label>메모리 (MB) <input type="number" data-sandbox-memory min="2048" step="1" value="4096"></label>
      <label>읽기 전용 공유 폴더 <input data-sandbox-folder readonly placeholder="공유 안 함"></label>
      <div class="row">
        <button type="button" class="ghost btn-sm" data-sandbox-folder-pick>폴더 선택</button>
        <button type="button" class="ghost btn-sm" data-sandbox-folder-clear>공유 해제</button>
      </div>
      <p class="muted">PC 한 대에서 동시에 하나만 실행할 수 있습니다. 끄면 Sandbox 내부 작업이 사라지고 설정은 저장됩니다.</p>
      <output role="status" data-sandbox-result></output>
      <div class="row">
        <button type="button" class="primary btn-sm" data-sandbox-action="save">설정 저장</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="start">켜기</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="probe">통신 확인</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="stop">끄기</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="delete">설정 삭제</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="download">.wsb 다운로드</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="refresh">새로고침</button>
      </div>
    </section>
    <details data-sandbox-setup hidden>
      <summary>설치 및 사전 점검</summary>
      <p data-sandbox-checks></p>
      <ol>
        <li>Hub PC의 작업 관리자에서 성능 → CPU → 가상화가 사용 상태인지 확인합니다. Windows Sandbox는 Windows Pro, Enterprise, Education 계열을 지원합니다.</li>
        <li>Hub PC의 시작 메뉴에서 <strong>Windows 기능 켜기/끄기</strong>를 열고 Windows Sandbox를 선택합니다. 관리자 PowerShell 명령으로도 설치할 수 있습니다.</li>
        <li>설치 후 Windows가 재부팅을 요청하면 작업을 저장한 뒤 재부팅합니다.</li>
        <li>시작 메뉴에서 Windows Sandbox를 한 번 열고 Microsoft Store 업데이트를 완료합니다. 별도로 열어 둔 Sandbox가 있다면 닫은 뒤 Hub에서 켭니다.</li>
        <li>이 화면에서 새로고침하고, 저장된 설정을 선택해 켜기와 웹에서 열기를 순서대로 실행합니다.</li>
      </ol>
      <button type="button" class="ghost btn-sm" data-sandbox-copy>설치 명령 복사</button>
      <a href="https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install" target="_blank" rel="noopener noreferrer">Microsoft 설치 안내</a>
      <textarea readonly rows="2" aria-label="관리자 PowerShell 명령">Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All -NoRestart</textarea>
    </details>
    <div class="row"><button class="ghost btn-sm" autofocus>닫기</button></div>
  </form>`;
  document.body.append(dialog);
  const status = $('.sandbox-status', dialog);
  const endpoint = '/api/sandbox' + (chatId ? '?' + new URLSearchParams({ id: chatId }) : '');
  const controller = new AbortController();
  dialog.addEventListener('close', () => {
    controller.abort();
    dialog.remove();
    if (opener?.isConnected) opener.focus();
  }, { once: true });
  dialog.showModal();
  try {
    const info = await api(endpoint, {
      requireOk: true, signal: controller.signal,
    });
    if (!dialog.open) return;
    const rows = info.host ? [
      ['로컬 LLM 도구 실행 위치', 'Hub PC · Windows Sandbox 격리 미적용'],
      ['작업 폴더', info.host.cwd],
      ['파일 도구 접근 범위', info.host.fullFolderAccess ? '로컬 드라이브 전체' : ['세션 작업 폴더', ...info.host.workspaceDirs].join(' · ')],
      ['명령 · 삭제', '명령 ' + (info.host.autoApproveCommands ? '자동 승인' : '수동 승인') + ' · 삭제 ' + (info.host.autoApproveDeletes ? '자동 승인' : '수동 승인')],
    ] : [];
    rows.push(
      ['Sandbox 실행 파일', !info.windows ? 'Hub 호스트가 Windows가 아님' :
        (info.clientDetected ? 'Windows Sandbox 감지됨' : 'Windows Sandbox 감지 안 됨') + (info.cliDetected ? ' · wsb CLI 감지됨' : '')],
    );
    const list = document.createElement('dl');
    for (const [label, value] of rows) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      list.append(term, description);
    }
    status.replaceChildren(list);
    mountSandboxSetup(dialog, info);
    mountSandboxProfiles(dialog, info, endpoint);
  } catch {
    if (dialog.open) status.textContent = '실행 환경을 가져오지 못했습니다. 창을 닫고 다시 열어 주세요.';
  }
}

function mountSandboxProfiles(dialog, info, endpoint) {
  const section = $('[data-sandbox-profiles]', dialog);
  const get = key => $('[data-sandbox-' + key + ']', section);
  const select = get('select'), name = get('name'), memory = get('memory'), folder = get('folder'), result = get('result');
  const buttons = [...section.querySelectorAll('[data-sandbox-action]')];
  const labels = { running: '실행 중', stopped: '꺼짐', starting: '시작 중', stopping: '종료 중', unknown: '상태 확인 필요', busy: '처리 중' };
  let data = info, pending = false;
  const current = () => data.profiles.find(profile => profile.id === select.value);
  const editable = profile => !profile || profile.status === 'stopped';
  const controls = () => {
    const profile = current();
    select.disabled = pending;
    name.disabled = memory.disabled = folder.disabled = pending || !editable(profile);
    get('folder-pick').disabled = folder.disabled || !info.windows;
    get('folder-clear').disabled = folder.disabled || !folder.value;
    for (const button of buttons) {
      const action = button.dataset.sandboxAction;
      const enabled = {
        save: editable(profile), start: data.available && data.hostBusy !== true && profile?.status === 'stopped',
        desktop: data.available && data.runningWindow,
        'connect-running': data.available && data.runningWindow, probe: data.available && profile?.status === 'running',
        stop: data.available && profile?.status === 'running',
        delete: profile?.status === 'stopped', download: !!profile, refresh: true,
      };
      button.disabled = pending || !enabled[action];
    }
  };
  const show = () => {
    const profile = current();
    name.value = profile?.name || '';
    memory.min = data.minMemoryMb;
    memory.max = data.maxMemoryMb;
    memory.value = profile?.memoryMb ?? Math.min(4096, data.maxMemoryMb);
    folder.value = profile?.folder || '';
    controls();
  };
  const paint = selected => {
    select.replaceChildren(new Option('새 설정', ''), ...data.profiles.map(p =>
      new Option(p.name + ' · ' + p.memoryMb + ' MB · ' + labels[p.status], p.id)));
    select.value = data.profiles.some(p => p.id === selected) ? selected : '';
    show();
  };
  const readyMessage = () => !data.available ? 'Windows Sandbox CLI가 감지되지 않았습니다. Windows 시작 메뉴에서 Sandbox를 처음 실행한 뒤 새로고침하세요.'
    : data.runningWindow && !data.profiles.some(p => p.status === 'running') ? 'Hub 밖에서 열린 Sandbox가 있습니다. 위 버튼으로 창을 엽니다.'
      : data.hostBusy && !data.runningWindow ? 'Sandbox가 시작 중입니다. 잠시 후 새로고침하세요.' : '';
  get('folder-pick').onclick = () => openFolderPickerDialog(folder.value || info.workspace || '', value => {
    if (!dialog.open) return;
    folder.value = value;
    controls();
  });
  get('folder-clear').onclick = () => { folder.value = ''; controls(); };
  select.onchange = show;
  section.hidden = false;
  paint('');
  result.textContent = readyMessage();
  for (const button of buttons) button.onclick = async () => {
    const profile = current();
    const action = button.dataset.sandboxAction;
    if (action === 'desktop') { openSandboxDesktop(button); return; }
    if (action === 'save' && (!name.value.trim() || !memory.reportValidity())) {
      result.textContent = '이름과 메모리 용량을 확인하세요.';
      return;
    }
    if (action === 'stop' && !window.confirm('이 Sandbox를 끄면 내부 작업이 사라집니다. 끌까요?')) return;
    if (action === 'delete' && !window.confirm('저장된 Sandbox 설정을 삭제할까요?')) return;
    pending = true;
    controls();
    result.textContent = '처리 중…';
    try {
      const request = action === 'refresh' ? {} :
        { method: 'POST', body: { action: action === 'save' ? (profile ? 'edit' : 'create') : action,
          profileId: profile?.id, name: name.value, memoryMb: memory.valueAsNumber, folder: folder.value,
          confirmed: action === 'stop' || action === 'delete' } };
      const next = await api(endpoint, { ...request, requireOk: true });
      if (action === 'download') {
        const url = URL.createObjectURL(new Blob([next.xml], { type: 'application/xml;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Hub-Windows-Sandbox.wsb';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (action !== 'probe') {
        const selected = action === 'save' ? next.profiles.at(-1)?.id : profile?.id;
        data = next;
        if (action === 'refresh') mountSandboxSetup(dialog, next);
        paint(selected);
      }
      if (action === 'probe') result.textContent = 'Hub ↔ Sandbox 파일 왕복 확인 · ' + next.probe.roundTripMs + ' ms';
      else result.textContent = action === 'connect-running' ? 'Hub PC에서 Windows 창 열기를 요청했습니다. 이미 창이 열려 있으면 Alt+Tab으로 전환하세요.' : readyMessage() || '완료했습니다.';
    } catch (error) {
      result.textContent = error.message;
    } finally {
      pending = false;
      controls();
    }
  };
}

function mountSandboxSetup(dialog, info) {
  const setup = $('[data-sandbox-setup]', dialog);
  setup.hidden = !info.windows;
  if (!info.windows) return;
  if (!setup.dataset.loaded) setup.open = !info.cliDetected || info.rebootPending;
  setup.dataset.loaded = '1';
  const facts = info.preflight;
  $('[data-sandbox-checks]', setup).textContent = [
    (facts.osVersion || 'Windows') + ' · 빌드 ' + (info.build || '확인 불가'),
    info.rebootPending ? 'Windows 재부팅 대기 중' : '',
    'RAM ' + (facts.memoryMb / 1024).toFixed(1) + ' GB',
    facts.systemFreeMb === null ? '시스템 드라이브 여유 확인 불가' : '시스템 드라이브 여유 ' + (facts.systemFreeMb / 1024).toFixed(1) + ' GB',
    info.build && info.build < 26100 ? 'Hub 제어에는 Windows 11 24H2 이상 필요' : '',
    facts.memoryMb < 4096 ? '최소 4 GB RAM 필요' : '',
    facts.systemFreeMb !== null && facts.systemFreeMb < 1024 ? '최소 1 GB 여유 공간 필요' : '',
  ].filter(Boolean).join(' · ');
  $('[data-sandbox-copy]', setup).onclick = async () => {
    const command = $('textarea', setup);
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(command.value);
      toast('설치 명령을 복사했습니다.');
    } catch {
      command.focus();
      command.select();
      toast(document.execCommand('copy') ? '설치 명령을 복사했습니다.' : '선택된 명령을 직접 복사하세요.');
    }
  };
}

async function openSandboxDesktop(opener) {
  if (document.querySelector('.sandbox-desktop')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog sandbox-desktop';
  dialog.setAttribute('aria-labelledby', 'sandbox-desktop-title');
  dialog.innerHTML = `<form method="dialog">
    <h3 id="sandbox-desktop-title">Windows Sandbox</h3>
    <p role="status" data-desktop-status>Sandbox 화면 연결 중…</p>
    <img alt="Sandbox 화면. 클릭하면 키보드 입력도 Sandbox로 전달됩니다." tabindex="0" draggable="false" hidden>
    <div class="row">
      <input aria-label="Sandbox에 보낼 텍스트" placeholder="모바일 키보드 · 텍스트 입력" maxlength="512">
      <button type="button" class="ghost btn-sm" data-desktop-text>입력</button>
      <button type="button" class="ghost btn-sm" data-desktop-key="9">Tab</button>
      <button type="button" class="ghost btn-sm" data-desktop-key="27">Esc</button>
      <button class="ghost btn-sm" autofocus>연결 닫기</button>
    </div>
  </form>`;
  document.body.append(dialog);
  const image = $('img', dialog), status = $('[data-desktop-status]', dialog), text = $('input', dialog);
  const controller = new AbortController();
  const queue = [];
  const send = (body, options = {}) => api('/api/sandbox/desktop', { method: 'POST', body, requireOk: true, ...options });
  let token, pointer = null, timer, frameUrl, binaryFrames = false, polling = false;
  let lastActivity = 0;
  function schedulePoll(wait) {
    clearTimeout(timer);
    timer = setTimeout(poll, wait);
  }
  function enqueue(event) {
    if (!token || !dialog.open) return;
    if (event.type === 'move' && queue.at(-1)?.type === 'move') queue[queue.length - 1] = event;
    else queue.push(event);
    lastActivity = performance.now();
    if (!polling) schedulePoll(0);
  }
  function release() {
    if (pointer === null) return;
    pointer = null;
    enqueue({ type: 'release' });
  }
  function disconnect() {
    clearTimeout(timer);
    controller.abort();
    if (frameUrl) URL.revokeObjectURL(frameUrl);
    frameUrl = undefined;
    if (token) void send({ action: 'close', token }, { keepalive: true }).catch(() => {});
    token = undefined;
  }
  dialog.addEventListener('close', () => {
    disconnect();
    dialog.remove();
    opener?.focus();
  }, { once: true });
  dialog.showModal();
  const point = (type, event) => {
    const rect = image.getBoundingClientRect();
    const clamp = value => Math.min(1, Math.max(0, value));
    return { type, x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  };
  const button = event => ({ 0: 0, 1: 2, 2: 1 })[event.button];
  image.addEventListener('pointerdown', event => {
    if (pointer !== null || button(event) === undefined) return;
    event.preventDefault();
    image.focus();
    image.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    enqueue({ ...point('down', event), button: button(event) });
  });
  image.addEventListener('pointermove', event => {
    if (pointer === event.pointerId || (pointer === null && event.pointerType === 'mouse')) enqueue(point('move', event));
  });
  image.addEventListener('pointerup', event => {
    if (pointer !== event.pointerId) return;
    enqueue({ ...point('up', event), button: button(event) });
    release();
  });
  image.addEventListener('lostpointercapture', release);
  image.addEventListener('pointercancel', release);
  image.addEventListener('blur', release);
  image.addEventListener('contextmenu', event => event.preventDefault());
  image.addEventListener('wheel', event => {
    if (!event.deltaY) return;
    event.preventDefault();
    enqueue({ ...point('wheel', event), delta: event.deltaY < 0 ? 120 : -120 });
  }, { passive: false });
  const keymap = {
    Backspace: 8, Enter: 13, Pause: 19, CapsLock: 20, PageUp: 33, PageDown: 34, End: 35, Home: 36,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46,
  };
  image.addEventListener('keydown', event => {
    const { key, ctrlKey: ctrl, altKey: alt, shiftKey: shift } = event;
    if (!token || event.isComposing || event.metaKey || key === 'Tab' || key === 'Escape') return;
    if (ctrl && !alt && key.toLowerCase() === 'v') return;
    if (!ctrl && !alt && Array.from(key).length === 1) {
      event.preventDefault();
      enqueue({ type: 'text', text: key });
      return;
    }
    const vk = keymap[key] || (/^F(?:[1-9]|1[0-2])$/.test(key) ? 111 + Number(key.slice(1)) :
      ctrl || alt ? /^[A-Z0-9 ]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0 : 0);
    if (vk) { event.preventDefault(); enqueue({ type: 'key', key: vk, ctrl, alt, shift }); }
  });
  image.addEventListener('paste', event => {
    const value = event.clipboardData?.getData('text/plain');
    if (value && value.length <= 512) { event.preventDefault(); enqueue({ type: 'text', text: value }); }
  });
  const sendText = () => {
    if (!token || !text.value) return;
    enqueue({ type: 'text', text: text.value });
    text.value = '';
  };
  $('[data-desktop-text]', dialog).onclick = sendText;
  text.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); sendText(); }
  });
  for (const key of dialog.querySelectorAll('[data-desktop-key]')) key.onclick = () => {
    enqueue({ type: 'key', key: Number(key.dataset.desktopKey) });
    image.focus();
  };
  const paint = data => {
    if (!data) return false;
    const nextUrl = data instanceof Blob ? URL.createObjectURL(data) : undefined;
    if (!nextUrl && !data.image) return false;
    image.src = nextUrl || 'data:image/jpeg;base64,' + data.image;
    if (frameUrl) URL.revokeObjectURL(frameUrl);
    frameUrl = nextUrl;
    image.hidden = false;
    return true;
  };
  async function poll() {
    if (!token || !dialog.open || polling) return;
    polling = true;
    const started = performance.now();
    try {
      const data = await send({ action: 'frame', token, events: queue.splice(0, 64), ...(binaryFrames ? { binary: true } : {}) },
        { signal: controller.signal, responseAsBlob: binaryFrames });
      if (!dialog.open) return;
      if (paint(data)) lastActivity = performance.now();
      const now = performance.now();
      const interval = now - lastActivity < 1200 ? 50 : 150;
      schedulePoll(queue.length ? 0 : Math.max(0, interval - (now - started)));
    } catch (error) {
      if (dialog.open) status.textContent = error.message;
      disconnect();
    } finally { polling = false; }
  }
  try {
    const data = await send({ action: 'open' });
    token = data.token;
    binaryFrames = data.binaryFrames === true;
    if (!dialog.open) { disconnect(); return; }
    paint(data);
    status.textContent = '연결됨. 화면을 클릭해 조작하세요.';
    void poll();
  } catch (error) {
    if (dialog.open) status.textContent = error.message;
  }
}
