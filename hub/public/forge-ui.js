'use strict';
function mountForgeReview(drawer,query) {
  const host=document.createElement('section');
  $('.drw-body',drawer).append(host);
  if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
    host.textContent='Hub PC에서 리뷰를 관리하세요.';
    return;
  }
  host.style.overflowWrap='anywhere';
  host.innerHTML='<button class="btn-sm">리뷰 새로고침</button><p role="status"></p><div></div>';
  const status=$('p',host), area=$('div',host);
  let busy=false;
  async function run(input,source) {
    if (busy) return;
    busy=true;
    status.textContent='저장소 확인 중…';
    try {
      const data=await api('/api/projects/review?'+query,{method:'POST',body:input,requireOk:true});
      if (data.stopped) {area.replaceChildren();status.textContent='리뷰 자동 등록을 껐습니다.';return;}
      if (data.taskId) {source.disabled=true;status.textContent='프로젝트 검토 대기 카드에 등록했습니다.';return;}
      const {base,branch,commit,ref,notes}=data;
      const context={base,branch,commit};
      area.replaceChildren();
      if (ref) {
        const ready=commit && commit===ref.commit;
        status.textContent=notes ? '외부 의견 '+notes.length+'건 · 검토 자료로만 등록'+(ready?'':' · 읽기 전용. 작업 폴더와 요청 커밋을 일치시켜야 등록할 수 있습니다.') : '요청을 확인하세요.';
        if(data.reviewError)status.textContent=data.reviewError;
        area.innerHTML=`<a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">#${ref.number} 열기</a>`;
        for(const note of notes || []) {
          const row=document.createElement('p'), add=document.createElement('button');
          const tag={inline:'코드',discussion:'대화',review:'리뷰',note:'의견'}[note.kind] || '의견';
          row.textContent=tag+(note.stale?' · 이전 커밋':'')+' — '+note.text+' ';
          add.disabled=!ready || !!note.stale;
          add.className='btn-sm';
          add.textContent='검토 카드 등록';
          add.onclick=()=>run({...context,action:'register',number:ref.number,noteId:note.id,text:note.text},add);
          row.append(add);
          area.append(row);
        }
      } else {
        status.textContent=commit ? base+' · '+branch : '작업 폴더를 먼저 커밋하고 푸시하세요.';
        if (!commit) return;
        area.innerHTML=`<form class="schedule-form"><label>대상 브랜치<input name="target" required></label>
          <label>제목<input name="title" required maxlength="200"></label>
          <button class="btn-sm">${data.lab?'MR':'PR'} 초안 생성</button></form>`;
        $('form',area).onsubmit=async e=>{
          e.preventDefault();
          const fields=Object.fromEntries(new FormData(e.target));
          if(await confirmHubMessage(base+'에 '+branch+' → '+fields.target+' 초안을 게시할까요?')) run({...context,...fields,action:'create'});
        };
      }
      if(data.watching || data.watching===false && !data.reviewError && ref && commit && commit===ref.commit) {
        const button=document.createElement('button');
        button.className='btn-sm';
        button.textContent=data.watching?'리뷰 자동 등록 끄기':'이 커밋의 새 리뷰 자동 등록';
        if(data.watchStale && !data.reviewError) status.textContent='브랜치 또는 커밋이 달라 리뷰 자동 등록이 보류되었습니다.';
        button.onclick=async()=>{
          if(data.watching) return run({action:'unwatch'});
          if(await confirmHubMessage('5분마다 새 리뷰를 확인해 검토 대기 카드로 등록할까요? 자동 실행하지 않습니다.'))
            run({...context,number:ref.number,action:'watch'});
        };
        area.prepend(button);
      }
    } catch(error) {status.textContent=error.message;}
    finally {busy=false;}
  }
  $('button',host).onclick=()=>run({action:'inspect'});
  run({action:'inspect'});
}
