export function versionMenu({history,tools,frame,action,note,it,restore,request,compare}){
  const list=document.createElement('div');
  list.style.cssText='flex-basis:100%;display:flex;gap:6px;align-items:center;flex-wrap:wrap';
  const select=document.createElement('select');
  select.style.maxWidth='100%';
  select.setAttribute('aria-label','보관된 문서 버전');
  list.append(select);
  const bar=document.createElement('details');
  const summary=document.createElement('summary');
  summary.textContent='버전 관리';
  summary.className='btn-sm';
  summary.style.cursor='pointer';
  bar.append(summary,list);
  tools.append(bar);
  bar.style.maxWidth='100%';
  let entries=[];
  function add(label,fn){
    const button=action(label,fn);
    list.append(button);
    return button;
  }
  const open=add('복원',async()=>{
    const row=entries[select.selectedIndex];
    if(row&&await confirmHubMessage('선택한 버전을 편집기에 열까요? 저장하지 않은 변경은 사라집니다. 원본 파일은 유지됩니다.'))restore(row.blob);
  });
  add('원본 비교',compare);
  if(window.showOpenFilePicker&&it.name){
    const replace=add('내 파일 덮어쓰기',async()=>{
      try{
        const [handle]=await window.showOpenFilePicker({multiple:false});
        if(handle.name!==it.name){note.textContent='같은 이름의 원본을 선택하세요.';return}
        if(await handle.requestPermission({mode:'readwrite'})!=='granted')return;
        if(await confirmHubMessage('이 기기에 원본을 백업하고 선택한 파일을 바꿀까요?'))request('replace',handle);
      }catch(e){if(e.name!=='AbortError')note.textContent='파일 쓰기 권한을 확인하세요.'}
    });
    replace.dataset.officeReplace='';
  }
  add('기록 삭제',async()=>{
    if(await confirmHubMessage('이 기기의 임시본과 백업을 모두 삭제할까요?')){
      try{await history.clear();bar.open=false;note.textContent='기기 기록 삭제됨'}
      catch{note.textContent='기록 삭제 실패'}
    }
  });
  bar.ontoggle=async()=>{
    if(!bar.open)return;
    open.disabled=true;
    try{
      entries=await history.list();
      select.replaceChildren(...entries.map(v=>new Option(v.type+' · '+new Date(v.time).toLocaleString('ko-KR'))));
      if(!entries.length)select.add(new Option('저장된 버전 없음'));
      open.disabled=!entries.length;
    }catch{note.textContent='이 기기의 버전 기록을 열지 못했습니다.'}
  };
}
