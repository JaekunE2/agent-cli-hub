'use strict';
function previewHistory(host,scope,videos) {
  const box=document.createElement('details');
  box.innerHTML='<summary>에이전트 실행 및 최근 검증 기록</summary><div data-reports></div><p role="status"></p><div class="views"></div>';
  host.append(box);
  const reports=$('[data-reports]',box),status=$('p',box),views=$('.views',box);
  let timer,generation=0;
  function button(label,fn) {
    const el=document.createElement('button');
    el.className='btn-sm';
    el.textContent=label;
    el.onclick=fn;
    return el;
  }
  async function load(op='history',row={},command={}) {
    clearTimeout(timer);
    const key=++generation;
    if(!box.open || !box.isConnected) return;
    try {
      if (op==='replay') {
        if(row.dynamic && !confirm('현재 작업 폴더의 Node 코드를 이 PC 권한으로 다시 실행할까요?'))return;
        status.textContent='현재 코드에서 PC와 모바일을 다시 검증하는 중…';
      }
      if (command.action || op==='replay') {
        for (const el of reports.querySelectorAll('button,input')) el.disabled=true;
        const img=views.querySelector('img');
        if(img) img.style.pointerEvents='none';
      }
      const data=await previewRequest({...scope,op,id:row.id,...command});
      if(generation!==key) return;
      if(op==='replay') {
        await load();
        if(generation===key+1)return load('report',data);
        return;
      }
      if(op==='history') {
        reports.replaceChildren();
        views.replaceChildren();
        status.textContent=data.active.length || data.reports.length ? '' : '저장된 검증이 없습니다.';
        if(!data.active.length && !data.reports.length) timer=setTimeout(()=>load(),2000);
        for(const r of data.active) reports.append(button(r.entry+' · 실시간 보기',()=>load('observe',r)));
        for(const r of data.reports) {
          const line=document.createElement('p');
          line.append(button(new Date(r.at).toLocaleString()+' · '+r.entry+(r.replayOf?' · 재검증':'')+(r.assisted?' · 직접 조작':'')+(r.passed?' · 통과':' · 실패'),()=>load('report',r)));
          if(r.replayable)line.append(button('같은 동작 재검증',()=>load('replay',r,{dynamic:r.dynamic})));
          reports.append(line);
        }
      } else if (op==='observe') {
        if(data.resumed) return load('observe',row);
        const p=data.progress;
        status.textContent=p ? p.device+' · '+p.index+' / '+p.total : '실행 준비 중…';
        const act=command=>load('observe',row,command);
        reports.replaceChildren();
        if (data.paused) {
          status.textContent+=' · 직접 조작 '+data.manualCount+'회 · 3분 이내에 계속을 누르세요.';
          reports.append(button('계속',()=>act({action:'resume'})));
          const input=document.createElement('input');
          input.placeholder='클릭한 입력칸에 넣을 값';
          input.setAttribute('aria-label',input.placeholder);
          reports.append(input,button('입력',()=>act({action:'fill',value:input.value})));
        } else {
          if (!data.requested) reports.append(button('일시정지',()=>act({action:'pause'})));
          else status.textContent+=' · 동작이 끝나면 정지합니다.';
          timer=setTimeout(()=>load('observe',row),900);
        }
        views.replaceChildren(previewFigure({...data,label:row.entry},data.paused ? (_,point)=>act({action:'click',...point}) : null));
      } else {
        status.textContent='';
        views.replaceChildren(...data.results.map(r=>previewFigure({...r,label:r.device==='mobile'?'모바일':'PC'})));
        if(!row.passed)previewFailure(views,{...data,steps:[],report:row},scope,row.entry);
        if(row.video) await downloadPreview(host,row.videoId || row.id,videos);
      }
    } catch(e) {
      if(generation!==key)return;
      if(op==='replay') {
        for(const el of reports.querySelectorAll('button'))el.disabled=false;
        const img=views.querySelector('img');
        if(img)img.style.pointerEvents='';
      }
      status.textContent=e.message;
      if(op==='observe') timer=setTimeout(()=>load(command.action?'observe':'history',row),900);
    }
  }
  box.ontoggle=()=>load();
  reports.before(button('기록 새로고침',()=>load()));
  return ()=>load();
}
