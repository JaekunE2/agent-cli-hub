import {commands} from './wiki-commands.js';
export function menu(host,choose,restore,child,items=commands) {
  const d=document.createElement('dialog');
  d.className='wk-menu';
  d.setAttribute('aria-label','블록 삽입');
  d.innerHTML='<header><input type="search" placeholder="블록 검색" aria-label="블록 검색"><button type="button" class="ghost" title="닫기" aria-label="닫기">×</button></header><div class="wk-items"></div><small>↑ ↓ 이동 · Enter 선택 · Esc 닫기</small>';
  if(items!==commands)d.querySelector('input').placeholder='검색';
  host.append(d);
  const input=d.querySelector('input'),list=d.querySelector('.wk-items');
  let index,buttons,chosen,all=items!==commands;
  const quick=['제목 1','체크리스트','표','이미지','코드','토글','문서 연결'];
  if(!all)items=[...commands,['빈 문서 서식','template','preset','▤']];
  function mark(i){
    if(!buttons.length)return;
    index=(i+buttons.length)%buttons.length;
    buttons.forEach((b,k)=>b.classList.toggle('wk-on',k===index));
    buttons[index].scrollIntoView({block:'nearest'});
  }
  function draw(){
    const key=input.value.trim().toLowerCase();
    const visible=key||all?items:[...quick.map(name=>items.find(c=>c[0]===name)),['모든 블록 보기','','more','…']];
    buttons=visible.filter(([label,id,kind,icon])=>(child||id!=='child')&&
      (label+' '+icon+' '+(kind==='pick'?'':id)).toLowerCase().includes(key)).map(item=>{
      const b=document.createElement('button');
      b.type='button';b.className='ghost';b.setAttribute('aria-label',item[0]);
      const icon=document.createElement('b');
      icon.setAttribute('aria-hidden','true');icon.textContent=item[3];b.append(icon,item[0]);
      b.onclick=()=>{
        if(item[2]==='more'){all=true;draw();input.focus();return}
        chosen=item;d.close();restore();choose(item)};
      return b;
    });
    list.replaceChildren(...buttons);
    if(!buttons.length)list.textContent='일치하는 블록이 없습니다.';
    list.scrollTop=0;mark(0);
  }
  input.oninput=draw;
  list.onfocusin=e=>{if(e.target.matches('button'))mark(buttons.indexOf(e.target))};
  d.onkeydown=e=>{
    e.stopPropagation();
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();d.close()}
    if(e.key==='Enter'&&e.target===input){e.preventDefault();buttons[index]?.click()}
    const delta={ArrowDown:1,ArrowUp:-1,ArrowLeft:-1,ArrowRight:1}[e.key];
    if(delta&&(!['ArrowLeft','ArrowRight'].includes(e.key)||!input.value)){
      e.preventDefault();input.focus();mark(index+delta);
    }
  };
  d.querySelector('button').onclick=()=>d.close();
  d.onclick=e=>{if(e.target===d)d.close()};
  d.onclose=()=>{d.remove();if(!chosen)restore()};
  d.showModal();draw();input.focus();
}
