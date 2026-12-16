export function selected(range){
  const el=document.activeElement;
  let text=window.getSelection()?.toString();
  if(el?.selectionStart!=null)text=el.value.slice(el.selectionStart,el.selectionEnd);
  if(!text&&range)try{text=range()}catch{}
  return String(text||'');
}

export function selectionMenu(host,port,range){
  let current;
  function clear(){current?.remove();current=null}
  document.addEventListener('pointerdown',e=>{if(!current?.contains(e.target))clear()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')clear()});
  host.addEventListener('contextmenu',e=>{
    clear();
    if(range||e.shiftKey)return;
    const text=selected(range);
    if(!text.trim())return;
    e.preventDefault();
    e.stopPropagation();
    const menu=document.createElement('div');
    menu.style.cssText='position:fixed;z-index:99999;padding:6px;background:Canvas;border:1px solid ButtonBorder;border-radius:8px;max-width:95vw';
    for(const label of ['선택 영역 AI 요청','복사','닫기']){
      const button=document.createElement('button');
      button.textContent=label;
      button.style.cssText='display:block;padding:10px;width:100%;text-align:left;border:0;background:ButtonFace;color:ButtonText;cursor:pointer';
      button.onclick=()=>{
        clear();
        if(label==='선택 영역 AI 요청')port.postMessage({type:'selection-menu',text:text.slice(0,4000)});
        if(label==='복사'){
          const field=document.createElement('textarea');
          field.value=text;
          document.body.append(field);
          field.select();
          if(!document.execCommand('copy'))document.querySelector('#bar output').textContent='복사할 수 없습니다. Ctrl+C를 사용하세요.';
          field.remove();
        }
      };
      menu.append(button);
    }
    current=menu;
    document.body.append(menu);
    menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-menu.offsetWidth))+'px';
    menu.style.top=Math.max(0,Math.min(e.clientY,innerHeight-menu.offsetHeight))+'px';
    menu.firstChild.focus();
  },true);
}
