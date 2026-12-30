'use strict';

const previewRequest = body => api('/api/preview', { method: 'POST', body, requireOk: true, responseAsBlob: body.op === 'video' });

function showPreviewSetup(host,setup) {
  if(setup?.ready!==false)return;
  const box=document.createElement('details');
  box.innerHTML='<summary></summary><p>Hub PC의 hub 폴더에서 아래 명령을 실행한 뒤 이 창을 다시 여세요. 패키지와 브라우저를 다운로드합니다.</p><pre class="mdpre"></pre>';
  $('summary',box).textContent=setup.reason;
  $('pre',box).textContent=setup.commands.join('\n');
  host.prepend(box);
}

function openPreviewLab(scope, candidates = [], screen, saveSteps, options = {}) {
  const compare = candidates.length > 0;
  const runs = [], videos = [];
  let busy = false, timer, heartbeat;
  const ping = op => {
    for (const {id,lease} of runs) api('/api/preview',{method:'POST',keepalive:op==='detach',
      body:{op,id,lease}}).catch(()=>{});
  };
  const detach = event => { if (!event.persisted) ping('detach'); };
  const drawer = openDrawer({ title: compare ? '후보 화면 비교' : '화면 실행 및 검증', width: compare ? 1190 : 890,
    focus: true, beforeClose: () => !busy, onClose: () => {
      clearTimeout(timer);
      clearInterval(heartbeat);
      window.removeEventListener('pagehide',detach);
      for (const run of runs) previewRequest({ id: run.id, lease:run.lease, op:'close' }).catch(() => {});
      videos.forEach(url => URL.revokeObjectURL(url));
      options.onClose?.();
    },
    bodyHTML: `<section class="preview-lab">
      <div class="lab-target"><strong data-lab-target></strong><code data-lab-entry></code></div>
      <form data-start novalidate>
        <div class="lab-path">
          ${compare || saveSteps ? '' : '<select name="mode" aria-label="실행 방식"><option value="html">HTML</option><option value="node">Node HTTP 앱</option></select>'}
          <input name="entry" type="text" aria-label="시작 HTML 파일" value="index.html" required>
        </div>
        ${compare || saveSteps ? '' : `<div class="lab-options">
          <label hidden><input type="checkbox" name="install"> npm 의존성 준비</label>
          <label><input type="checkbox" name="record"> 녹화</label><label><input type="checkbox" name="keep"> 화면 결과 저장</label>
        </div>`}
        <button class="primary btn-sm">실행</button>
        <div class="ums" data-keep-info role="status" hidden></div>
      </form>
      <p class="ums" data-start-help>작업 폴더의 정적 HTML을 별도 포트로 엽니다. 외부 요청은 차단됩니다. 테스트 데이터만 입력하세요.</p>
      <div class="review-controls" data-tools hidden>
        <button class="btn-sm" data-size="desktop">PC</button><button class="btn-sm" data-size="mobile">모바일</button>
        <button class="btn-sm" data-op="reset">처음부터</button>
        <button class="btn-sm" data-op="close">실행 종료</button></div>
      <output data-lab-status role="status"></output>
      <div class="views" data-views></div>
      <section data-lab-actions hidden></section>
      <div class="views" data-results></div><div data-videos></div>
    </section>` });
  const host = $('.preview-lab', drawer);
  const status = $('output', host);
  const views = $('[data-views]', host), results = $('[data-results]', host);
  const actions = $('[data-lab-actions]', host);
  const tools = $('[data-tools]', host), start = $('form', host);
  mountPreviewActions(actions,send);
  if (screen) {
    start.elements.entry.value=screen.entry;
    $('[data-check] input',actions).value=screen.expected;
  }
  const term = scope.term && state.terms?.find(t=>String(t.id)===String(scope.term));
  const title = scope.appId ? `앱 · ${options.title || scope.appId}` :
    scope.project ? `프로젝트 · ${scope.task || scope.project}` :
    term?.cwd || options.title || (scope.sid && recentSession(scope.sid)?.cwd) || '현재 세션 작업 폴더';
  $('[data-lab-target]',host).textContent = title;
  const describe = () => {
    $('[data-lab-entry]',host).textContent = start.elements.entry.value.trim() || '시작 파일을 입력하세요.';
    const keep = start.elements.keep?.checked, record = start.elements.record?.checked;
    const info = $('[data-keep-info]',host);
    info.hidden = !keep && !record;
    info.textContent = [
      keep ? 'PC·모바일 결과는 이 대상의 검증 기록에 저장합니다. 재검증용 입력은 Hub 메모리에 최대 30분 보관합니다.' : '',
      record ? '종료 후 이 화면에서 WebM 영상을 저장할 수 있습니다.' : ''
    ].filter(Boolean).join(' ');
  };
  start.addEventListener('input', () => {
    start.elements.entry.removeAttribute('aria-invalid');
    describe();
  });
  describe();
  const refreshHistory=!compare && !saveSteps && typeof previewHistory==='function'
    ? previewHistory(host,scope,videos,row=>send('resume',{id:row.id})) : null;
  window.addEventListener('pagehide',detach);
  heartbeat=setInterval(()=>ping('heartbeat'),30000);
  if (compare) {
    $('details',actions).hidden=true;
    $('[data-start-help]',host).textContent='각 후보에서 같은 작업을 클릭해 기록하세요. 입력과 재생은 모든 후보에 적용됩니다.';
  }
  if (options.history) {
    const history = $('[data-reports]',host)?.closest('details');
    if (history) { history.open=true; history.scrollIntoView({block:'nearest'}); }
  }
  if(saveSteps || compare && screen?.actions?.length)previewStepButton(actions,saveSteps,screen,send);
  if(saveSteps) {
    $('details',actions).hidden=true;
    $('[data-start-help]',host).textContent='화면에서 클릭하고 테스트 값을 입력하세요. 후보를 실행하면 동작과 입력값이 이 PC에 저장됩니다. 민감한 정보는 입력하지 마세요.';
  }
  if (compare) $('[data-op="close"]', host).textContent = '비교 종료';
  function paintSelection({ selectors = [], elements = [], pending = 0, sheets = [], dynamic = false }) {
    const list = $('[data-selection]', actions);
    const clear = $('[data-clear-selection]', actions);
    const focus = Array.from(list.children).findIndex(row => row.contains(document.activeElement));
    clear.disabled = $('[data-style] button', actions).disabled = !selectors.length;
    const dest=$('[data-sheet]',actions),save=$('[data-save]',actions);
    const sources=dynamic?sheets:['',...sheets];
    if(JSON.stringify([...dest.options].map(o=>o.value))!==JSON.stringify(sources)){
      const before=dest.value;
      dest.replaceChildren(...sources.map(f=>new Option(f || '시작 HTML',f)));
      if(sources.includes(before))dest.value=before;
    }
    $('[data-output]',actions).hidden=!sheets.length;
    $('[data-no-source]',actions).hidden=!(dynamic && pending && !sheets.length);
    $('[data-style-draft]',actions).disabled=!pending;
    save.disabled=!pending || !sources.length;
    dest.onchange=()=>{save.textContent=dest.value?'CSS에 반영':'HTML에 반영';};
    dest.onchange();
    $('[data-pending]', actions).textContent = '저장 대기 ' + pending + '건';
    $('[data-selection-count]', actions).textContent = selectors.length ? selectors.length + '개 선택' : '요소 선택을 켜고 화면을 클릭하세요.';
    const signature=JSON.stringify([selectors,elements]);
    if(list._signature===signature)return;
    list._signature=signature;
    list.replaceChildren(...selectors.map((selector, i) => {
      const row = document.createElement('div');
      row.className = 'review-controls';
      row.title = selector;
      const code = document.createElement('code');
      const item=elements[i];
      code.textContent=(i+1)+'. '+(item ? item.label+' · '+item.width+' × '+item.height : selector);
      const remove = document.createElement('button');
      remove.className = 'btn-sm';
      remove.textContent = '해제';
      remove.setAttribute('aria-label', (i + 1) + '번 요소 선택 해제');
      remove.onclick = () => send('unpick', { selector });
      row.append(code, remove);
      if(item?.parent){
        const parent=document.createElement('button');
        parent.className='btn-sm';
        parent.textContent='상위 요소';
        parent.setAttribute('aria-label',(i+1)+'번 상위 요소');
        parent.onclick=()=>send('parent',{selector});
        row.append(parent);
      }
      return row;
    }));
    if (focus >= 0) (list.children[Math.min(focus, selectors.length - 1)]?.lastChild || $('[data-pick]', actions)).focus();
  }
  function paint() {
    tools.hidden = !runs.length;
    actions.hidden = !runs.length;
    start.hidden = runs.length > 0;
    describe();
    $('[data-start-help]',host).hidden = start.hidden;
    views.replaceChildren(...runs.map(r => previewFigure(r, (op,args)=>send(op,args,r))));
    if (compare) $('[data-count]',actions).textContent = runs.map(r=>r.label+' · '+r.count+'개').join(' / ');
    if (!compare && runs.length) {
      paintSelection(runs[0]);
      $('[data-count]', actions).textContent = '기록한 동작 ' + runs[0].count + '개';
    }
  }
  $('[data-style-draft]',actions).onclick=()=>{
    const rules=runs[0]?.changes;
    if(!rules?.length)return;
    const entry=start.elements.entry.value;
    const text=['선택한 요소의 스타일을 원본 코드에 반영하고 PC와 모바일에서 확인해 주세요.',entry,...rules].join('\n');
    if(stageReviewInChat(text,''))status.textContent='초안에 추가했습니다.';
    else deliverDiffComment(entry,[],text);
  };
  async function send(op, more = {}, only) {
    if (busy) return;
    busy = true;
    for (const button of tools.querySelectorAll('button')) button.disabled = true;
    clearTimeout(timer);
    $('[data-lab-status]', host).textContent = '처리 중…';
    host.setAttribute('aria-busy', 'true');
    const errors = [];
    let recorded;
    try {
      if (op === 'resume') {
        if (runs.length) throw Error('현재 미리보기를 종료하고 다시 시도하세요.');
        const data=await previewRequest({...scope,op,id:more.id});
        runs.push({...data,label:'실행 화면'});
        start.elements.mode.value=data.dynamic?'node':'html';
        start.elements.mode.onchange();
        start.elements.entry.value=data.entry;
        start.elements.record.checked=data.record;
        start.elements.keep.checked=data.keep;
        $('[data-op="close"]',host).textContent=data.record?'종료 및 녹화 저장':'실행 종료';
        refreshHistory?.();
      } else if (op === 'open') {
        $('[data-op="close"]', host).textContent = more.record ? '종료 및 녹화 저장' : '실행 종료';
        for (const row of compare ? candidates : [{}]) {
          try {
            const data = await previewRequest({ ...scope, op, ...more, candidate: row.id });
            runs.push({ ...data, candidate: row.id, label: row.label || '실행 화면' });
          } catch (error) { errors.push([row.label, error.message].filter(Boolean).join(' · ')); }
        }
      } else {
        if (op === 'check') results.replaceChildren();
        for (const run of only ? [only] : [...runs]) {
          try {
            const data = await previewRequest({op,id:run.id,lease:run.lease,...more});
            if(op==='recipe') recorded=data;
            else if (op === 'close') {
              runs.splice(runs.indexOf(run),1);
              if (data.video) await downloadPreview(host,run.id,videos,{...scope,candidate:run.candidate});
            } else if (data.results) {
              const group = document.createElement('section');
              group.dataset.candidate = run.label;
              for (const r of data.results) {
                const label = (compare ? run.label+' · ' : '') + (r.device === 'mobile' ? '모바일' : 'PC');
                group.append(previewFigure({...r,label}));
              }
              if (data.results.some(r=>!r.passed)) previewFailure(group,data,scope,start.elements.entry.value,run.label);
              results.append(group);
              Object.assign(run,await previewRequest({op:'frame',id:run.id,lease:run.lease}));
            } else Object.assign(run,data);
          } catch (e) {
            if (/미리보기가 종료되었|다른 창에서 미리보기/.test(e.message) && runs.includes(run)) runs.splice(runs.indexOf(run),1);
            errors.push(run.label+' · '+e.message);
          }
        }
      }
      if (!['check','frame','close','recipe'].includes(op)) results.replaceChildren();
    } catch (error) { errors.push(error.message); }
    finally {
      if (op === 'check') $('[data-live]', host).checked = false;
      if (op === 'close' || op === 'check') refreshHistory?.();
      busy = false;
      for (const button of tools.querySelectorAll('button')) button.disabled = false;
      host.setAttribute('aria-busy', 'false');
      paint();
      status.textContent = errors.join(' · ') || ({ apply:more.sheet?'CSS에 스타일을 반영했습니다.':'HTML에 스타일을 반영했습니다.', check:start.elements.keep?.checked ? 'PC 및 모바일 재생 결과를 저장했습니다.' : 'PC 및 모바일 재생을 마쳤습니다.', close:'종료했습니다.' }[op] || '');
      if (op === 'open' && errors.length && !runs.length && /ENOENT|찾을 수 없|파일이 없|시작 파일|경로/.test(status.textContent)) {
        status.textContent += ' ' + (more.dynamic ? '작업 폴더 안의 .js 또는 .cjs 파일을 확인하세요.' : '작업 폴더 기준 .html 경로를 확인하세요.');
        start.elements.entry.setAttribute('aria-invalid','true');
        start.elements.entry.focus();
      }
      if (runs.length && !errors.length && $('[data-live]:checked', host)) timer = setTimeout(() => send('frame'), 1000);
    }
    if (recorded && !errors.length && drawer.close())saveSteps(recorded);
  }
  let edited=false,plan;
  start.addEventListener('input',e=>{
    if(['mode','entry','install'].includes(e.target.name))edited=true;
  });
  if(typeof previewHistory==='function')previewRequest({...scope,op:'setup',suggest:!compare&&!saveSteps&&!screen}).then(setup=>{
    if(!host.isConnected)return;
    if(setup?.ready===false){
      showPreviewSetup(host,setup);
      $('button',start).disabled=true;
    }else if(setup?.plan && !edited && !busy && !runs.length){
      plan=setup.plan;
      start.elements.mode.value=plan.dynamic?'node':'html';
      start.elements.mode.onchange();
      start.elements.install.checked=plan.dynamic && plan.prepare;
    }
  }).catch(e=>{if(!busy&&!runs.length)status.textContent=e.message;});
  const help = $('[data-start-help]',host);
  const hint = help.textContent;
  if(start.elements.keep)start.elements.keep.title='재검증용 동작과 입력값은 최대 30분간 Hub 메모리에 보관합니다.';
  if (!compare && !saveSteps) start.elements.mode.onchange = () => {
    const dynamic = start.elements.mode.value === 'node';
    start.elements.entry.value = dynamic===plan?.dynamic ? plan.entry : dynamic ? 'app.cjs' : 'index.html';
    start.elements.entry.setAttribute('aria-label',dynamic?'Node 요청 처리 파일':'시작 HTML 파일');
    help.textContent = dynamic ? '독립 브랜치에서 HTTP 처리 함수를 내보내는 .js 또는 .cjs 파일을 선택하세요. PC와 모바일 재생 시 각각 최신 코드와 새 테스트 데이터로 앱을 시작합니다. 데이터 경로는 HUB_DATA_DIR로 전달됩니다. 앱의 파일·네트워크 접근은 격리되지 않습니다.' : hint;
    start.elements.install.parentElement.hidden = !dynamic;
    describe();
  };
  start.onsubmit = async event => {
    event.preventDefault();
    const dynamic = start.elements.mode?.value === 'node';
    const entry = start.elements.entry;
    if (!entry.value.trim()) {
      status.textContent = dynamic ? 'Node 요청 처리 파일을 입력하세요.' : '시작 HTML 파일의 상대 경로를 입력하세요.';
      entry.setAttribute('aria-invalid','true');
      entry.focus();
      return;
    }
    const install = dynamic && start.elements.install.checked;
    if (dynamic && !await confirmHubMessage(install
      ? '공개 npm 레지스트리에서 잠금 파일의 패키지를 준비한 뒤 Node 코드를 현재 PC 권한으로 실행할까요? 설치 스크립트는 실행하지 않습니다.'
      : '신뢰하는 작업 폴더의 Node 코드를 현재 PC 권한으로 실행할까요?')) return;
    send('open', { dynamic, install, keep:!!start.elements.keep?.checked, entry: start.elements.entry.value.trim(), record: !!start.elements.record?.checked });
  };
  if(saveSteps)start.requestSubmit();
  tools.onclick = event => {
    const d = event.target.dataset;
    if (d.size) send('size', { value:d.size });
    if (d.op) send(d.op);
  };
}
