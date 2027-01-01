'use strict';

async function openSandboxDialog(opener, chatId) {
  if (document.querySelector('[data-local-sandbox]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog';
  dialog.dataset.localSandbox = '';
  dialog.setAttribute('aria-labelledby', 'local-sandbox-title');
  dialog.innerHTML = `<form method="dialog">
    <div class="ops-toolbar"><h3 id="local-sandbox-title">Windows Sandbox</h3>
      <button class="ghost btn-sm" autofocus formnovalidate>닫기</button></div>
    <section class="sandbox-status" aria-live="polite">현재 실행 환경 확인 중…</section>
    <section class="sandbox-profile" data-sandbox-profiles hidden>
      <div class="row" data-sandbox-running>
        <button type="button" class="primary" data-sandbox-action="desktop">웹에서 열기</button>
        <button type="button" data-sandbox-action="connect-running">Hub PC에서 열기</button>
        <button type="button" data-sandbox-action="probe">통신 확인</button>
      </div>
      <output role="status" data-sandbox-result></output>
      <details data-sandbox-presets>
        <summary>저장된 실행 환경</summary>
        <label>저장된 설정 <select data-sandbox-select><option value="">새 설정</option></select></label>
        <p data-sandbox-summary></p>
        <div class="row">
          <button type="button" class="primary" data-sandbox-action="start">켜기</button>
          <button type="button" class="ghost btn-sm" data-sandbox-action="download">.wsb 다운로드</button>
        </div>
        <details data-sandbox-editor>
          <summary>실행 설정 편집</summary>
          <label>이름 <input data-sandbox-name maxlength="60" placeholder="예: 격리 테스트"></label>
          <label>메모리 (MB) <input type="number" data-sandbox-memory min="2048" step="1" required value="4096" aria-describedby="sandbox-memory-note"></label>
          <small id="sandbox-memory-note"></small>
          <label>읽기 전용 공유 폴더 <input data-sandbox-folder readonly placeholder="공유 안 함"></label>
          <div class="row">
            <button type="button" class="ghost btn-sm" data-sandbox-folder-pick>폴더 선택</button>
            <button type="button" class="ghost btn-sm" data-sandbox-folder-clear>공유 해제</button>
          </div>
          <div class="row">
            <button type="button" class="primary btn-sm" data-sandbox-action="save">설정 저장</button>
            <button type="button" class="ghost btn-sm" data-sandbox-action="delete">설정 삭제</button>
          </div>
        </details>
      </details>
      <div class="ops-toolbar">
        <button type="button" class="ghost btn-sm" data-sandbox-action="refresh">새로고침</button>
        <button type="button" class="ghost btn-sm" data-sandbox-action="stop">환경 종료</button>
      </div>
    </section>
    <details data-sandbox-setup hidden>
      <summary>설치 및 사전 점검</summary>
      <p data-sandbox-checks></p>
      <div data-sandbox-install>
        <p>Hub PC에서 작업 관리자 → 성능 → CPU로 들어가 가상화가 사용 상태인지 확인하세요.</p>
        <p>Windows 기능 켜기/끄기에서 Windows Sandbox를 선택하거나 아래 명령을 실행하세요.</p>
        <textarea readonly rows="3" aria-label="관리자 PowerShell 명령">Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All -NoRestart</textarea>
        <p>Hub PC의 관리자가 PowerShell에서 실행합니다. 설치 후 재시작이 필요할 수 있으니 작업을 저장하세요.</p>
        <button type="button" class="ghost btn-sm" data-sandbox-copy>설치 명령 복사</button>
      </div>
      <p data-sandbox-next></p>
      <button type="button" data-sandbox-recheck>다시 확인</button>
      <a href="https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install" target="_blank" rel="noopener noreferrer">Microsoft 설치 안내</a>
    </details>
    <details data-omh-optin>
      <summary>고급 안전 · 컨텍스트 옵션 (#60 · OMH, 기본 꺼짐)</summary>
      <p class="omh-note">기본값은 모두 꺼짐입니다. 변경하면 즉시 저장합니다. AppContainer는 명령을 승인할 때마다 임시 프로필을 만들고 격리를 확인합니다.</p>
      <div class="omh-switch-list" role="group" aria-label="고급 안전 · 컨텍스트 옵션"></div>
      <output class="omh-status" role="status" aria-live="polite" data-omh-status></output>
      <div class="omh-storage-bar">
        <button type="button" class="ghost btn-sm" data-omh-storage-check>디스크 · 캐시 안전 점검</button>
        <span class="omh-note">점검은 읽기 전용 · 정리 전 확인</span>
      </div>
      <div class="omh-storage-result" data-omh-storage-result aria-live="polite" hidden></div>
    </details>
  </form>`;
  ensureOmhOptinStyles();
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
  mountOmhOptinPanel(dialog, controller.signal);
  try {
    const info = await api(endpoint, {
      requireOk: true, signal: controller.signal,
    });
    if (!dialog.open) return;
    const rows = info.host ? [
      ['로컬 LLM 도구 실행 위치', 'Hub PC · 명령 격리는 아래 AppContainer 설정에서 확인'],
      ['작업 폴더', info.host.cwd],
      ['파일 도구 접근 범위', info.host.fullFolderAccess ? '로컬 드라이브 전체' : ['세션 작업 폴더', ...info.host.workspaceDirs].join(' · ')],
      ['명령 · 삭제', info.host.readOnly ? '실행 및 삭제 차단' :
        '명령 ' + (info.host.allowHostCommands === false ? '차단' : info.host.autoApproveCommands ? '자동 승인' : '수동 승인') +
        ' · 삭제 ' + (info.host.allowFileChanges === false ? '차단' : info.host.autoApproveDeletes ? '자동 승인' : '수동 승인')],
    ] : [];
    const header=document.createElement('strong');
    header.id='sandbox-headline';
    const list = document.createElement('dl');
    for (const [label, value] of rows) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      list.append(term, description);
    }
    status.replaceChildren(header);
    if(rows.length)status.append(list);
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
  const dirty=()=>{
    const p=current();
    return name.value!==(p?.name||'') || folder.value!==(p?.folder||'') ||
      memory.valueAsNumber!==(p?.memoryMb??Math.min(4096,data.maxMemoryMb));
  };
  function controls(){
    const p=current(),running=data.profiles.find(p=>p.status==='running');
    const connected=!!(data.available&&data.runningWindow);
    const changed=dirty(), edit=editable(p);
    const start=data.available&&!data.hostBusy&&data.hostBusy!==null&&!connected&&p?.status==='stopped';
    const describe=mb=>Number.isFinite(mb)?`${Number((mb/1024).toFixed(2))} GB`:'—';
    const lines=[connected?(running?`${running.name} · 실행 중 · ${describe(running.memoryMb)}`:'이미 실행 중인 Sandbox · 외부 실행'):
      !data.windows?'Windows 전용 기능입니다.':!data.available?'설치 및 사전 점검이 필요합니다.':
      data.hostBusy===null?'실행 상태 확인 필요':data.hostBusy?'실행 상태 변경 중':'준비됨 · 실행 중인 환경 없음'];
    if(connected)lines.push(running?'통신 확인 버튼으로 연결을 점검할 수 있습니다.':'기존 창에 바로 연결할 수 있습니다.');
    $('#sandbox-headline',dialog).textContent=lines.join('\n');
    select.disabled=pending;
    name.disabled=memory.disabled=folder.disabled=pending||!edit;
    get('folder-pick').disabled=folder.disabled||!data.windows;
    get('folder-clear').disabled=folder.disabled||!folder.value;
    get('running').hidden=!connected;
    get('editor').hidden=!edit;
    get('presets').hidden=!data.windows;
    get('presets').querySelector('summary').textContent=`저장된 실행 환경 · ${data.profiles.length}`;
    get('editor').querySelector('summary').textContent=(!p?'새 설정':'실행 설정 편집')+(changed?' · 저장 전':'');
    const note=$('#sandbox-memory-note',section);
    note.textContent=`${describe(memory.valueAsNumber)} · 허용 범위 ${data.minMemoryMb}–${data.maxMemoryMb} MB`;
    get('summary').textContent=[
      p?`${p.name} · ${describe(p.memoryMb)} · ${labels[p.status]}`:'',
      (p||folder.value)?'읽기 전용 · '+(folder.value||'공유 안 함'):'',
      changed?'변경한 설정을 저장한 뒤 켤 수 있습니다.':'',
      connected&&p?.status==='stopped'?'이미 실행 중인 환경이 있습니다. 동시에 한 환경만 실행할 수 있습니다.':'',
    ].filter(Boolean).join('\n');
    for(const button of buttons){
      const action=button.dataset.sandboxAction;
      const visible={save:edit, start, desktop:connected,'connect-running':connected,probe:connected&&!!running,
        stop:connected&&!!running, delete:p?.status==='stopped', download:!!p, refresh:true};
      button.hidden=!visible[action];
      button.disabled=pending||button.hidden||(action==='save'?!!p&&!changed:
        ['download','start','delete'].includes(action)&&changed);
    }
  }
  let previous;
  const show = () => {
    const profile = current();
    previous=select.value;
    get('editor').open=!profile;
    name.value = profile?.name || '';
    memory.min = data.minMemoryMb;
    memory.max = data.maxMemoryMb;
    memory.value = profile?.memoryMb ?? Math.min(4096, data.maxMemoryMb);
    folder.value = profile?.folder || '';
    controls();
  };
  const paint = selected => {
    select.replaceChildren(new Option('새 설정', ''), ...data.profiles.map(p =>
      new Option(p.name, p.id)));
    const running=data.profiles.find(p=>p.status==='running');
    select.value=data.profiles.some(p=>p.id===selected)?selected:running?.id||data.profiles[0]?.id||'';
    get('presets').open=!!data.available&&!data.runningWindow;
    show();
  };
  const readyMessage=()=>data.hostBusy&&!data.runningWindow?'Sandbox 상태가 변경 중입니다. 잠시 후 새로고침하세요.':'';
  const discard=async()=>!dirty()||await confirmHubMessage('저장하지 않은 Sandbox 설정을 버릴까요?');
  name.oninput=memory.oninput=controls;
  get('folder-pick').onclick = () => openFolderPickerDialog(folder.value || info.workspace || '', value => {
    if (!dialog.open) return;
    folder.value = value;
    controls();
  });
  get('folder-clear').onclick = () => { folder.value = ''; controls(); };
  select.onchange=async()=>{
    const next=select.value;
    select.value=previous;
    if(!await discard())return;
    select.value=next;
    show();
  };
  $('[data-sandbox-recheck]',dialog).onclick=()=>section.querySelector('[data-sandbox-action=refresh]').click();
  section.hidden = false;
  paint('');
  result.textContent = readyMessage();
  for (const button of buttons) button.onclick = async () => {
    const action=button.dataset.sandboxAction;
    if(pending||button.disabled||button.hidden)return;
    const profile=['stop','probe'].includes(action)?data.profiles.find(p=>p.status==='running'):current();
    if(['refresh','stop'].includes(action)&&!await discard())return;
    if (action === 'desktop') { openSandboxDesktop(button); return; }
    if (action === 'save' && (!name.value.trim() || !memory.reportValidity())) {
      result.textContent = '이름과 메모리 용량을 확인하세요.';
      return;
    }
    if(action==='stop'&&!await confirmHubMessage(`${profile.name} · 이 Sandbox를 끄면 내부 작업이 사라집니다. 끌까요?`))return;
    if (action === 'delete' && !await confirmHubMessage('저장된 Sandbox 설정을 삭제할까요?')) return;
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
      } else if (!['probe','connect-running'].includes(action)) {
        const selected = action === 'save' ? next.profiles.at(-1)?.id : profile?.id;
        data={...data,...next};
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
  const facts=info.preflight||{};
  const hardware=info.build&&info.build<26100||facts.memoryMb<4096||facts.systemFreeMb!=null&&facts.systemFreeMb<1024;
  const installed=info.cliDetected||info.available;
  const install=!info.clientDetected&&!installed&&!info.rebootPending;
  const label=hardware?'PC 사양 확인 필요':info.rebootPending?'재시작 확인 필요':installed?'설치됨':install?'설치 전 · 가상화 확인 필요':'첫 실행 및 CLI 확인 필요';
  setup.open=!!(hardware||info.rebootPending||!installed);
  $('summary',setup).textContent='설치 및 사전 점검 · '+label;
  $('[data-sandbox-install]',setup).hidden=!install||!!hardware;
  $('[data-sandbox-next]',setup).textContent=hardware?'사양을 확인한 후 다시 점검하세요.':info.rebootPending?
    '작업을 저장한 뒤 Hub PC를 재시작하고 다시 확인하세요.':
    installed?'Windows Sandbox 제어 도구가 감지되었습니다.':
    '설치 후 시작 메뉴에서 Windows Sandbox를 한 번 열고 업데이트한 뒤 다시 확인하세요.';
  $('[data-sandbox-checks]', setup).textContent = [
    (facts.osVersion || 'Windows') + ' · 빌드 ' + (info.build || '확인 불가'),
    info.rebootPending ? 'Windows 재부팅 대기 중' : '',
    facts.memoryMb?'RAM ' + (facts.memoryMb / 1024).toFixed(1) + ' GB':'',
    facts.systemFreeMb == null ? '시스템 드라이브 여유 확인 불가' : '시스템 드라이브 여유 ' + (facts.systemFreeMb / 1024).toFixed(1) + ' GB',
    info.build && info.build < 26100 ? 'Hub 제어에는 Windows 11 24H2 이상 필요' : '',
    facts.memoryMb < 4096 ? '최소 4 GB RAM 필요' : '',
    facts.systemFreeMb != null && facts.systemFreeMb < 1024 ? '최소 1 GB 여유 공간 필요' : '',
  ].filter(Boolean).join(' · ');
  $('[data-sandbox-copy]', setup).onclick = async () => {
    const command = $('textarea', setup);
    try {
      if (!navigator.clipboard) throw new Error();
      await window.writeHubClipboard(command.value, $('[data-sandbox-copy]', setup));
      toast('설치 명령을 복사했습니다.');
    } catch {
      command.focus();
      command.select();
      const ok = document.execCommand('copy');
      if (ok) window.hubStyleFx?.copied?.(window.hubStyleFx.copyPoint($('[data-sandbox-copy]', setup)));
      toast(ok ? '설치 명령을 복사했습니다.' : '선택된 명령을 직접 복사하세요.');
    }
  };
}

async function openSandboxDesktop(opener) {
  if (document.querySelector('.sandbox-desktop')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog sandbox-desktop';
  dialog.setAttribute('aria-labelledby', 'sandbox-desktop-title');
  dialog.innerHTML=`<form method="dialog">
    <div class="ops-toolbar">
      <h3 id="sandbox-desktop-title">Windows Sandbox</h3>
      <button class="btn-sm" autofocus>연결 닫기</button>
    </div>
    <small>연결을 닫아도 Sandbox는 계속 실행됩니다.</small>
    <div class="ops-toolbar">
      <div class="seg" role="group" aria-label="화면 조작">
        <button type="button" data-mode="pan">탐색</button><button type="button" data-mode="input">입력</button>
      </div>
      <div class="seg" role="group" aria-label="화면 배율">
        <button type="button" aria-label="화면 축소" data-zoom="-1">−</button>
        <button type="button" title="화면 맞춤" data-zoom="0">100%</button>
        <button type="button" aria-label="화면 확대" data-zoom="1">+</button>
      </div>
    </div>
    <div role="status" data-desktop-status>Sandbox 화면 연결 중…</div>
    <div class="desktop-viewport" aria-label="Sandbox 화면" role="region" tabindex="0">
      <img alt="Sandbox 화면" tabindex="0" draggable="false" hidden>
    </div>
    <div class="row" data-desktop-controls hidden>
      <input aria-label="Sandbox에 보낼 텍스트" placeholder="모바일 키보드 · 텍스트 입력" maxlength="512">
      <button type="button" class="ghost btn-sm" data-desktop-text>입력</button>
      <button type="button" class="ghost btn-sm" data-desktop-key="9">Tab</button>
      <button type="button" class="ghost btn-sm" data-desktop-key="27">Esc</button>
    </div>
  </form>`;
  document.body.append(dialog);
  const image = $('img', dialog), status = $('[data-desktop-status]', dialog), text = $('input', dialog);
  const controller = new AbortController();
  const queue = [];
  const send = (body, options = {}) => api('/api/sandbox/desktop', { method: 'POST', body, requireOk: true, ...options });
  let token, pointer = null, timer, frameUrl, binaryFrames = false, polling = false;
  let lastActivity=0;
  const viewport=$('.desktop-viewport',dialog);
  let editing=!matchMedia('(pointer:coarse)').matches, zoom=1, drag;
  function display(){
    viewport.classList.toggle('inspect',!editing);
    viewport.classList.toggle('zoomed',zoom>1);
    image.tabIndex=editing?0:-1;
    image.style.setProperty('--zoom',zoom);
    $('[data-desktop-controls]',dialog).hidden=!editing||!token;
    for(const b of dialog.querySelectorAll('[data-mode]')){
      const selected=editing===(b.dataset.mode==='input');
      b.classList.toggle('on',selected);
      b.setAttribute('aria-pressed',String(selected));
    }
    const fit = $('[data-zoom="0"]',dialog);
    fit.textContent = Math.round(zoom*100)+'%';
    fit.setAttribute('aria-label', fit.textContent + ' · ' + fit.title);
    $('[data-zoom="-1"]',dialog).disabled=zoom<=1;
    $('[data-zoom="1"]',dialog).disabled=zoom>=4;
    if(token)status.textContent=editing?'입력 모드 · 화면을 누르면 기기로 입력이 전달됩니다.':'탐색 모드 · 화면을 끌어 이동합니다. 기기로 입력을 보내지 않습니다.';
  }
  for(const b of dialog.querySelectorAll('[data-mode]'))b.onclick=()=>{
    release();
    editing=b.dataset.mode==='input';
    drag=null;
    display();
  };
  for(const b of dialog.querySelectorAll('[data-zoom]'))b.onclick=()=>{
    const step=Number(b.dataset.zoom);
    const x=(viewport.scrollLeft+viewport.clientWidth/2)/viewport.scrollWidth;
    const y=(viewport.scrollTop+viewport.clientHeight/2)/viewport.scrollHeight;
    zoom=step?Math.max(1,Math.min(4,zoom+step*.5)):1;
    display();
    viewport.scrollLeft=step?viewport.scrollWidth*x-viewport.clientWidth/2:0;
    viewport.scrollTop=step?viewport.scrollHeight*y-viewport.clientHeight/2:0;
  };
  viewport.onpointerdown=e=>{
    if(editing||e.pointerType==='touch'||e.button!==0)return;
    viewport.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX+viewport.scrollLeft,y:e.clientY+viewport.scrollTop};
  };
  viewport.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return;
    viewport.scrollLeft=drag.x-e.clientX;
    viewport.scrollTop=drag.y-e.clientY;
  };
  viewport.onlostpointercapture=()=>{drag=null;};
  display();
  function schedulePoll(wait) {
    clearTimeout(timer);
    timer = setTimeout(poll, wait);
  }
  function enqueue(event) {
    if(!token||!dialog.open||(!editing&&event.type!=='release'))return;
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
    display();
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
    if(!editing||!token||pointer!==null||button(event)===undefined)return;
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
  image.addEventListener('contextmenu',event=>{if(editing)event.preventDefault();});
  image.addEventListener('wheel', event => {
    if(!editing||event.ctrlKey||!event.deltaY)return;
    event.preventDefault();
    enqueue({ ...point('wheel', event), delta: event.deltaY < 0 ? 120 : -120 });
  }, { passive: false });
  const keymap = {
    Backspace: 8, Enter: 13, Pause: 19, CapsLock: 20, PageUp: 33, PageDown: 34, End: 35, Home: 36,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46,
  };
  image.addEventListener('keydown', event => {
    const { key, ctrlKey: ctrl, altKey: alt, shiftKey: shift } = event;
    if (!editing||!token || event.isComposing || event.metaKey || key === 'Tab' || key === 'Escape') return;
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
    if(!editing)return;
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
    display();
    void poll();
  } catch (error) {
    if (dialog.open) status.textContent = error.message;
  }
}

const OMH_OPTIN_ITEMS = [
  { key: 'windowsAclSandbox', action: 'windows-acl-sandbox', label: 'Windows AppContainer · 지정한 텍스트 파일만 복사, 미지원 시 실행 차단', code: 'OMH-09/I3' },
  { key: 'spillPruner', action: 'spill-pruner', label: '도구 결과 24,000자 초과 시 2,000자 미리보기와 임시 저장', code: 'OMH-08/K2' },
  { key: 'repeatToolReminder', action: 'repeat-tool-reminder', label: '같은 도구를 3·5·8회 반복하면 대안 안내와 실패 유형 집계', code: 'OMH-04/R5' },
  { key: 'casOverlapGuard', action: 'cas-overlap-guard', label: 'CAS 태스크 보드 · 파일 겹침 사전 경고', code: 'OMH-05/O6' },
  { key: 'streamWatchdog', action: 'stream-watchdog', label: '60초간 응답이 끊기면 중단하고 원인 표시', code: 'OMH-03/R4' },
  { key: 'promptCacheGuard', action: 'prompt-cache-guard', label: '요청 간 시스템 지침·도구 목록 변경 확인', code: 'OMH-07/M1' },
];

function ensureOmhOptinStyles() {
  if (document.querySelector('style[data-omh-optin-style]')) return;
  const style = document.createElement('style');
  style.dataset.omhOptinStyle = '';
  style.textContent = `
[data-local-sandbox] [data-omh-optin] summary { font-weight: 600; color: var(--text); }
[data-local-sandbox] [data-omh-optin] .omh-note { font-size: 12px; color: var(--muted); line-height: 1.45; }
[data-local-sandbox] [data-omh-optin] .omh-switch-list { display: grid; gap: 6px; }
[data-local-sandbox] [data-omh-optin] .omh-row {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  min-height: 44px; padding: 8px 10px; border: 1px solid var(--line);
  border-radius: 8px; background: var(--panel); color: var(--text); cursor: pointer;
}
[data-local-sandbox] [data-omh-optin] .omh-row:hover { background: var(--panel2); }
[data-local-sandbox] [data-omh-optin] .omh-row-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
[data-local-sandbox] [data-omh-optin] .omh-row-title { font-size: 12.5px; line-height: 1.35; overflow-wrap: anywhere; }
[data-local-sandbox] [data-omh-optin] .omh-row-meta { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
[data-local-sandbox] [data-omh-optin] .omh-row-ctrl { display: inline-flex; align-items: center; gap: 8px; flex: none; }
[data-local-sandbox] [data-omh-optin] .omh-state {
  font-size: 11px; font-weight: 600; color: var(--muted); min-width: 2.8em;
  text-align: right; font-variant-numeric: tabular-nums;
}
[data-local-sandbox] [data-omh-optin] .omh-state[data-tone="ok"] { color: var(--ok); }
[data-local-sandbox] [data-omh-optin] .omh-state[data-tone="warn"] { color: var(--warn); }
[data-local-sandbox] [data-omh-optin] .omh-state[data-tone="danger"] { color: var(--danger); }
[data-local-sandbox] [data-omh-optin] input.omh-toggle {
  appearance: none; -webkit-appearance: none; position: relative;
  width: 36px; height: 20px; border-radius: 999px; border: 1px solid var(--line);
  background: var(--panel2); cursor: pointer; flex: none; margin: 0;
  transition: background-color 150ms ease-out, border-color 150ms ease-out;
}
[data-local-sandbox] [data-omh-optin] input.omh-toggle::before {
  content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px;
  border-radius: 50%; background: var(--muted);
  transition: transform 150ms ease-out, background-color 150ms ease-out;
}
[data-local-sandbox] [data-omh-optin] input.omh-toggle:checked { background: var(--accent); border-color: var(--accent); }
[data-local-sandbox] [data-omh-optin] input.omh-toggle:checked::before { transform: translateX(16px); background: var(--panel); }
[data-local-sandbox] [data-omh-optin] input.omh-toggle:disabled { opacity: 0.55; cursor: not-allowed; }
[data-local-sandbox] [data-omh-optin] :is(summary, input.omh-toggle, button):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
[data-local-sandbox] [data-omh-optin] .omh-status {
  display: block; font-size: 12px; color: var(--muted); padding: 6px 8px;
  border: 1px solid var(--line); border-radius: 6px; background: var(--panel2); overflow-wrap: anywhere;
}
[data-local-sandbox] [data-omh-optin] .omh-status:empty { display: none; }
[data-local-sandbox] [data-omh-optin] .omh-status[data-tone="ok"] { color: var(--ok); }
[data-local-sandbox] [data-omh-optin] .omh-status[data-tone="warn"] { color: var(--warn); }
[data-local-sandbox] [data-omh-optin] .omh-status[data-tone="danger"] { color: var(--danger); }
[data-local-sandbox] [data-omh-optin] .omh-storage-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
[data-local-sandbox] [data-omh-optin] .omh-storage-result {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 8px 10px; border: 1px solid var(--line);
  border-radius: 8px; background: var(--panel); font-size: 12px; overflow-wrap: anywhere;
}
[data-local-sandbox] [data-omh-optin] .omh-storage-result[hidden] { display: none; }
[data-local-sandbox] [data-omh-optin] .omh-storage-summary { font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
[data-local-sandbox] [data-omh-optin] .omh-storage-items { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
[data-local-sandbox] [data-omh-optin] .omh-storage-items li {
  display: flex; justify-content: space-between; gap: 8px; padding: 4px 6px;
  border-radius: 6px; background: var(--panel2); color: var(--text); font-variant-numeric: tabular-nums;
}
[data-local-sandbox] [data-omh-optin] .omh-guidance {
  border: 1px solid var(--warn); border-radius: 6px; padding: 6px 8px; background: var(--panel2);
}
[data-local-sandbox] [data-omh-optin] .omh-guidance-title { font-weight: 600; color: var(--warn); margin-bottom: 4px; font-size: 12px; }
[data-local-sandbox] [data-omh-optin] .omh-guidance ul { margin: 0; padding-left: 16px; display: grid; gap: 3px; color: var(--text); }
[data-local-sandbox] [data-omh-optin] .omh-ok-note { color: var(--ok); font-weight: 600; font-size: 12px; }
@media (prefers-reduced-motion: reduce) {
  [data-local-sandbox] [data-omh-optin] input.omh-toggle,
  [data-local-sandbox] [data-omh-optin] input.omh-toggle::before { transition: none; }
}
`;
  document.head.append(style);
}

function formatOmhBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = n / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) { val /= 1024; idx++; }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function extractOmhSettings(res) {
  if (!res || typeof res !== 'object') return {};
  if (res.settings && typeof res.settings === 'object') return res.settings;
  return res;
}

function renderOmhStorageReport(box, data, signal) {
  const items = Array.isArray(data?.items)
    ? data.items
    : (data?.caches && typeof data.caches === 'object'
      ? Object.entries(data.caches).map(([id, v]) => ({ id, bytes: v?.bytes || 0, files: v?.files || 0 }))
      : []);
  let totalFiles = 0;
  let totalBytes = 0;
  for (const item of items) {
    totalFiles += Number(item?.files) || 0;
    totalBytes += Number(item?.bytes) || 0;
  }
  const rawGuidance = data?.securityGuidance?.warnings ?? data?.securityGuidance;
  const guidance = Array.isArray(rawGuidance)
    ? rawGuidance.map(entry => {
      if (typeof entry === 'string') return entry;
      if (entry && typeof entry === 'object') {
        const head = [entry.severity, entry.code, entry.title].filter(Boolean).join(' · ');
        const body = entry.message || entry.detail || entry.text || '';
        return [head, body].filter(Boolean).join(': ');
      }
      return '';
    }).filter(Boolean)
    : (typeof rawGuidance === 'string' && rawGuidance.trim() ? [rawGuidance.trim()] : []);

  const rowsHtml = items.length
    ? `<ul class="omh-storage-items">${items.map(item =>
      `<li><span>${esc(item?.id || '항목')}</span><span>파일 ${esc(Number(item?.files) || 0)}개 · ${esc(formatOmhBytes(item?.bytes))}</span></li>`
    ).join('')}</ul>`
    : '<p class="omh-note">표시할 저장소 항목이 없습니다.</p>';

  const stale = Array.isArray(data?.staleTempCaches) ? data.staleTempCaches : [];
  const rules = data?.securityGuidance?.principles;
  const guidanceHtml = guidance.length
    ? `<div class="omh-guidance" role="alert">
        <div class="omh-guidance-title">보안 안내 경고 (${esc(guidance.length)}건)</div>
        <ul>${guidance.map(msg => `<li>${esc(msg)}</li>`).join('')}</ul>
      </div>`
    : '<div class="omh-ok-note">보안 안내 경고 없음</div>';

  box.innerHTML = `<div class="omh-storage-summary">요약: 항목 ${esc(items.length)}개 · 파일 ${esc(totalFiles)}개 · ${esc(formatOmhBytes(totalBytes))}</div>
    ${data?.dataDir ? `<div class="omh-note">경로: ${esc(data.dataDir)}</div>` : ''}
    ${rowsHtml}
    ${guidanceHtml}
    ${Array.isArray(rules) ? rules.map(rule => `<div class="omh-note">${esc(rule)}</div>`).join('') : ''}
    ${stale.map((item, i) => `<div class="omh-storage-bar">
      <span>${esc(item.path)} · 파일 ${esc(item.files)}개 · ${esc(formatOmhBytes(item.bytes))}</span>
      ${item.fingerprint ? `<button class="ghost btn-sm" type="button" data-clean="${i}" aria-label="${esc(item.path)} 정리">정리…</button>` : '<span class="omh-note">점검만 가능</span>'}
    </div>`).join('')}
    <div class="omh-note" data-storage-feedback role="status">읽기 전용 점검 완료 · 어떤 파일도 삭제하지 않았습니다.</div>`;
  box.hidden = false;
  for (const button of box.querySelectorAll('[data-clean]')) {
    button.onclick = () => cleanOmhTemp(box, stale[button.dataset.clean], signal);
  }
}

async function cleanOmhTemp(box, item, signal) {
  const panel = box.closest('[data-omh-optin]');
  const check = panel.querySelector('[data-omh-storage-check]');
  if (check.disabled || signal.aborted) return;
  const confirmed = await confirmHubAction({
    title: '오래된 임시 폴더를 삭제할까요?',
    target: item.path,
    detail: `파일 ${item.files}개 · ${formatOmhBytes(item.bytes)}\n사용 중인 작업이 없는지 확인하세요. 삭제하면 되돌릴 수 없습니다.`,
    action: '폴더 삭제',
  });
  if (!confirmed || signal.aborted || check.disabled || !box.isConnected) return;
  check.disabled = true;
  box.querySelectorAll('[data-clean]').forEach(b => b.disabled = true);
  box.querySelector('[data-storage-feedback]').textContent = '변경 여부 확인 및 정리 중…';
  try {
    const result = await api('/api/system/storage/temp', {method: 'POST', requireOk: true, signal,
      body: {path: item.path, fingerprint: item.fingerprint, confirm: true}});
    box.textContent = `${item.path} 정리 완료 · 파일 ${result.removedFiles}개 · ${formatOmhBytes(result.freedBytes)}`;
  } catch (error) {
    box.textContent = error?.message || '정리가 중단되었습니다. 다시 점검하세요.';
  } finally {
    check.disabled = false;
    if (!signal.aborted) check.focus();
  }
}

function mountOmhOptinPanel(dialog, signal) {
  const details = $('[data-omh-optin]', dialog);
  if (!details) return;
  const list = $('.omh-switch-list', details);
  const statusEl = $('[data-omh-status]', details);
  const storageBtn = $('[data-omh-storage-check]', details);
  const storageBox = $('[data-omh-storage-result]', details);

  const setStatus = (text, tone = '') => {
    statusEl.textContent = text;
    if (tone) statusEl.dataset.tone = tone;
    else delete statusEl.dataset.tone;
  };

  const inputs = new Map();
  const badges = new Map();
  const setBadge = (key, text, tone = '') => {
    const badge = badges.get(key);
    if (!badge) return;
    badge.textContent = key === 'windowsAclSandbox' && text === '켜짐' ? '설정 켜짐' : text;
    if (tone) badge.dataset.tone = tone;
    else delete badge.dataset.tone;
  };

  list.innerHTML = OMH_OPTIN_ITEMS.map(item => `
    <label class="omh-row" for="omh-opt-${esc(item.key)}">
      <span class="omh-row-main">
        <span class="omh-row-title">${esc(item.label)}</span>
        <span class="omh-row-meta">${esc(item.code)}</span>
      </span>
      <span class="omh-row-ctrl">
        <span class="omh-state" data-omh-badge="${esc(item.key)}">확인 중</span>
        <input id="omh-opt-${esc(item.key)}" class="omh-toggle" type="checkbox" switch role="switch" data-omh-key="${esc(item.key)}">
      </span>
    </label>
  `).join('');

  for (const item of OMH_OPTIN_ITEMS) {
    const input = $(`[data-omh-key="${item.key}"]`, list);
    const badge = $(`[data-omh-badge="${item.key}"]`, list);
    input.disabled = true;
    inputs.set(item.key, input);
    badges.set(item.key, badge);
    input.addEventListener('change', async () => {
      const next = input.checked;
      input.disabled = true;
      setBadge(item.key, '저장 중', 'warn');
      setStatus('저장 중', 'warn');
      try {
        const res = await api('/api/local-llm/settings', {
          method: 'POST',
          body: { action: item.action, enabled: next },
          requireOk: true,
          signal,
        });
        if (!dialog.open) return;
        const settings = extractOmhSettings(res);
        const applied = settings[item.key];
        if (applied !== next) throw new Error('설정 응답을 확인할 수 없습니다.');
        input.checked = applied;
        input.indeterminate = false;
        setBadge(item.key, applied ? '켜짐' : '꺼짐', applied ? 'ok' : '');
        setStatus('설정을 저장했습니다.', 'ok');
        input.disabled = false;
      } catch (error) {
        if (!dialog.open) return;
        loaded = false;
        input.indeterminate = true;
        setBadge(item.key, '확인 불가', 'warn');
        setStatus('저장 여부를 확인할 수 없습니다. 옵션을 접었다 다시 열어 확인하세요.', 'danger');
      }
    });
  }

  let loaded = false;
  let loading = false;
  const loadSettings = async () => {
    if (loaded || loading) return;
    loading = true;
    setStatus('설정 불러오는 중…', 'warn');
    try {
      const res = await api('/api/local-llm/settings', { requireOk: true, signal });
      if (!dialog.open) return;
      const settings = extractOmhSettings(res);
      const invalid = settings.windowsAclSandbox === null;
      if (invalid) settings.windowsAclSandbox = false;
      if (OMH_OPTIN_ITEMS.some(item => typeof settings[item.key] !== 'boolean')) throw new Error();
      for (const item of OMH_OPTIN_ITEMS) {
        const enabled = settings[item.key];
        const input = inputs.get(item.key);
        input.indeterminate = false;
        input.checked = enabled;
        input.disabled = false;
        setBadge(item.key, enabled ? '켜짐' : '꺼짐', enabled ? 'ok' : '');
      }
      loaded = true;
      if (invalid) {
        inputs.get('windowsAclSandbox').indeterminate = true;
        setBadge('windowsAclSandbox', '확인 불가', 'danger');
        setStatus('격리 설정 오류로 명령 실행이 차단됐습니다. AppContainer를 켜서 다시 저장하세요.', 'danger');
      } else setStatus('설정을 불러왔습니다.', 'ok');
    } catch (error) {
      if (!dialog.open) return;
      for (const [key, input] of inputs) {
        input.disabled = input.indeterminate = true;
        setBadge(key, '확인 불가', 'warn');
      }
      setStatus('설정을 불러오지 못했습니다. 옵션을 접었다 다시 열어 확인하세요.', 'danger');
    } finally {
      loading = false;
    }
  };

  details.addEventListener('toggle', () => {
    if (details.open) void loadSettings();
  });

  storageBtn.addEventListener('click', async () => {
    if (storageBtn.disabled) return;
    storageBtn.disabled = true;
    storageBox.hidden = false;
    storageBox.innerHTML = '<div class="omh-note">디스크 · 캐시 상태 점검 중… (읽기 전용)</div>';
    try {
      const data = await api('/api/system/storage', { requireOk: true, signal });
      if (!dialog.open) return;
      renderOmhStorageReport(storageBox, data, signal);
    } catch (error) {
      if (!dialog.open) return;
      storageBox.innerHTML = `<div class="omh-status" data-tone="danger">점검 실패: ${esc(error?.message || '요청을 처리하지 못했습니다.')}</div>`;
    } finally {
      if (dialog.open) storageBtn.disabled = false;
    }
  });
}
