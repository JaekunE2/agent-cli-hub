'use strict';
function previewRequestSummary(r) {
  const status=r.status==='pending'?'응답 대기':r.status==='failed'?'요청 실패':r.status;
  return [(r.step?r.step+'단계':'시작'),r.method,status,r.ms!=null?r.ms+'ms':''].filter(Boolean).join(' · ');
}

function previewFigure(row, send) {
  const fig = document.createElement('figure');
  const status = row.passed === undefined ? '' : row.passed ? '통과' : '실패';
  const meta = [row.label, row.width + ' × ' + row.height, row.port && '포트 ' + row.port, status, row.elapsedMs && (row.elapsedMs/1000).toFixed(1)+'초'].filter(Boolean);
  if (row.visualQa) meta.push(`콘솔 오류 ${row.visualQa.consoleErrors}건 · 페이지 오류 ${row.visualQa.pageErrors}건`);
  const errors = [row.error, row.overflow && '가로 넘침', ...new Set(row.incidents)].filter(Boolean);
  fig.innerHTML = '<figcaption>' + esc(meta.join(' · ')) + '</figcaption>';
  const img = document.createElement('img');
  img.src = 'data:image/jpeg;base64,' + row.image;
  img.alt = meta.join(' ');
  if (send) {
    const target = document.createElement('div');
    target.className = 'lab-screen';
    target.append(img);
    img.onclick = event => {
      const box = img.getBoundingClientRect();
      const pick = $('[data-pick]', fig.closest('.preview-lab'));
      send(pick.checked && pick.closest('details').open ? 'pick' : 'click', {
        x:Math.floor((event.clientX - box.left) * row.width / box.width),
        y:Math.floor((event.clientY - box.top) * row.height / box.height),
      });
    };
    fig.append(target);
  } else fig.append(img);
  if (errors.length) {
    const p = document.createElement('p');
    p.textContent = errors.join(' · ');
    fig.append(p);
  }
  if(row.network?.length && !send) {
    const list=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='API 요청 기록 '+row.network.length+'건';
    list.append(summary);
    for(const item of row.network) {
      const line=document.createElement('div');
      line.textContent=previewRequestSummary(item);
      list.append(line);
    }
    fig.append(list);
  }
  return fig;
}

function previewFailure(host, data, scope, entry, label = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn-sm';
  b.textContent = '실패 단계와 오류를 채팅 초안에 넣기';
  b.onclick = () => {
    const target = scope.term && state.terms.find(t=>String(t.id)===String(scope.term) && t.startedAt===scope.startedAt && t.exited===null);
    const log = data.results.map(r=>[
      r.device, r.width+'×'+r.height, r.passed?'통과':'실패', r.error,
      r.overflow && '가로 넘침', ...new Set(r.incidents),
      ...(r.network||[]).filter(n=>typeof n.status!=='number'||n.status>=400).slice(-5).map(previewRequestSummary)
    ].filter(Boolean).join(' · '));
    const steps = data.steps.map(({type,selector},i)=>(i+1)+'. '+(type==='click'?'클릭':'테스트 값 입력')+' '+selector);
    const report=data.report;
    const replay=target && report?.replayable && /^[a-f0-9-]{36}$/.test(report.id)
      ? ['수정 후 재검증 명령','ccd preview replay '+report.id+' --session t:'+target.id+(report.dynamic?' --node-app':'')] : [];
    const text = ['화면 검증 실패 원인을 분석하고 수정 후 같은 순서로 다시 확인하세요.',
      label, '시작 파일 '+entry, ...log, ...steps, ...replay, '입력값과 화면 내용은 생략했습니다.'].join('\n');
    const destination=target ? {kind:'term',id:target.id} : scope.sid && state.sel.kind==='structured' ? {kind:'structured',id:scope.sid} : null;
    if (destination && stageReviewInChat(text,'',destination,{navigate:true})) {
      b.textContent = '초안에 추가했습니다.';
      b.disabled=true;
    } else deliverDiffComment(entry, [], text);
  };
  host.append(b);
}

async function downloadPreview(host, id, videos, scope) {
  const blob = await previewRequest({ ...scope, op:'video', id });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  videos.push(a.href);
  a.textContent = '실행 영상 저장 · WebM';
  a.download = 'preview-' + id + '.webm';
  $('[data-videos]', host).append(a);
}
