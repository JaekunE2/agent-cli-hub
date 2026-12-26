'use strict';
window.chatNavigation=function(scroll,term){
  if(!scroll?.closest('.chat-shell'))return [];
  return [
    {label:'채팅 미니맵',icon:ICO.layers,onClick:()=>openChatMap(scroll)},
    term?.cwd&&!term.remoteRun&&{label:'프로젝트 상황과 영향',icon:ICO.branch,onClick:()=>openProjectContext(term)}
  ];
};
function openChatMap(scroll){
  const rows=[...scroll.querySelectorAll('#chatMsgsHost .msg:is(.user,.assistant,.tool)')];
  const d=openDrawer({title:'채팅 미니맵',focus:true,width:430,bodyHTML:
    '<div class="ums">불러온 대화 기준</div><div class="chat-map"></div>'});
  const list=d.querySelector('.chat-map');
  for(const row of rows){
    const body=row.querySelector('.msg-body,.chat-work-summary')||row;
    const text=body.textContent.trim().replace(/\s+/g,' ');
    const failed=row.querySelector('.chat-work-failure,.error,[role=alert]')||/^(오류|실패|error|failed)(?:\s|$|:)/i.test(text);
    const file=row.querySelector('.artlink,.chat-work-file,[data-apath],.filechip');
    if(row.matches('.tool')&&!failed&&!file)continue;
    const label=row.matches('.user')?'질문':row.matches('.assistant')?'답변':'도구';
    const b=document.createElement('button');
    b.type='button';b.className='ghost';
    const mark=document.createElement('b');
    mark.textContent=label+(failed?' · 오류':'')+(file?' · 산출물':'');
    if(failed)mark.style.color='var(--danger)';
    b.append(mark,text.slice(0,90));
    b.onclick=()=>{
      d.close();
      const target=row.isConnected?row:[...scroll.querySelectorAll('.msg[data-gi]')].find(r=>r.dataset.gi===row.dataset.gi);
      if(!target)return;
      target.scrollIntoView({block:'center'});
      target.tabIndex=-1;target.focus({preventScroll:true});
    };
    list.append(b);
  }
  if(!list.childElementCount)list.textContent='표시할 대화가 없습니다.';
}
