'use strict';
// The locale pass translates string literals. Unquoted keys match the API enums.
function memoryLabel(value){
  const labels={기록:'기록',관측:'관측',세션:'세션',추정:'추정',사용자결정:'사용자 결정',사용자선호:'사용자 선호',
    결정:'결정',기각된결정:'기각된 결정',변경된결정:'변경된 결정',철회된결정:'철회된 결정',문제해결:'문제 해결',작업결과:'작업 결과'};
  const key=String(value||'').replaceAll(' ','');
  return Object.hasOwn(labels,key)?labels[key]:value;
}
function memorySearch(view,request){
  const form=view.querySelector('form');
  const extra=document.createElement('div');
  extra.className='row';
  extra.style.flexWrap='wrap';
  const label=view.transcripts?'대화·위키·회의록·산출물·연결한 녹취 포함':'대화·위키·회의록·산출물 포함';
  extra.innerHTML='<label><input type="checkbox" data-memory-all> '+label+'</label><button class="btn-sm" type="button" data-daily>일일 요약</button>';
  form.after(extra);
  const daily=$('[data-daily]',extra);
  daily.hidden=typeof memoryDay!=='function';
  daily.onclick=()=>memoryDay(request);
  const basic=form.onsubmit;
  form.onsubmit=e=>{
    if(!extra.querySelector('input').checked)return basic(e);
    e.preventDefault();
    const args={action:'search',query:form.querySelector('input').value.trim(),
      sessionId:$('[data-session]',view).value,group:$('[data-groups]',view).value,agent:$('[data-agent]',view).value};
    const count=[...args.query].length;
    if(count<2||count>512){form.querySelector('input').focus();return toast('검색어를 2~512자로 입력하세요.')}
    const d=openDrawer({title:'프로젝트 통합 검색',width:600,focus:true,
      bodyHTML:'<p role="status">허용된 자료를 검색 중입니다…</p><div data-results class="ops-stack" style="overflow-wrap:anywhere"></div>'});
    const status=$('[role=status]',d),list=$('[data-results]',d);
    request(args).then(data=>{
      if(!d.isConnected)return;
      const labels=[data.items.length?'결과'+' ('+data.items.length+')':'일치하는 자료가 없습니다',data.ms+'ms'];
      if(data.attempts>1)labels.push('일반어 제외·동의어 재검색');
      if(!data.shared)labels.push('공용 위키 제외');
      if(data.shouldFlush)labels.push('요약 예산 80% 도달');
      if(data.partial)labels.push('일부 자료만 확인');
      status.textContent=labels.join(' · ');
      if(data.skills.length){
        const p=document.createElement('small');
        p.textContent='연결된 관련 스킬'+' · '+data.skills.join(', ');
        list.append(p);
      }
      if(data.tiers.drawer){
        const pack=document.createElement('details');
        pack.innerHTML='<summary>요약 · 추정 '+data.tokens+' / '+data.budget+' 토큰</summary><p style="white-space:pre-wrap"></p>';
        pack.querySelector('p').textContent=data.shouldFlush?data.tiers.closet:data.tiers.drawer;
        list.append(pack);
      }
      for(const item of data.items){
        const entry=document.createElement('article');
        entry.className='pg-card';
        entry.innerHTML='<strong></strong><p style="white-space:pre-wrap"></p><div class="row" style="flex-wrap:wrap"></div>';
        entry.firstChild.textContent=[memoryLabel(item.kind),memoryLabel(item.confidence),item.sources.some(s=>s.changed)?'근거 파일 변경 · 재확인 필요':'미검증'].join(' · ');
        entry.querySelector('p').textContent=item.text;
        for(const src of item.sources)memorySource(entry.lastChild,src,{args,view,d,request,list,status});
        list.append(entry);
      }
    }).catch(e=>status.textContent=e.message);
  };
}
