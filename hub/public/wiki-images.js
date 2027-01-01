import {mediaPattern,marker,figure} from './wiki-media.js';

export function images(field,rich,host){
  const tray=document.createElement('div');
  tray.className='wk-tray';host.append(tray);
  let prior;
  function update(){
    if(!rich.hidden){
      prior=null;tray.replaceChildren();
      inline(rich,edit);return;
    }
    const matches=[...field.value.matchAll(mediaPattern)];
    const key=JSON.stringify(matches.map(m=>m[0]));
    if(key===prior)return;
    prior=key;
    tray.replaceChildren(...matches.map((m,i)=>figure(m,()=>edit(m,i))));
  }
  function edit(m,i,node){
    const d=document.createElement('dialog');
    d.className='wk-menu';
    d.setAttribute('aria-label','이미지 설정');
    d.innerHTML='<form method="dialog"><b>이미지 설정</b><label>설명<input maxlength="120"></label><label>너비<select><option>25%</option><option>50%</option><option>75%</option><option>100%</option></select></label><label>정렬<select><option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option></select></label><button class="primary" value="apply">적용</button><button value="cancel">취소</button></form>';
    const [input,w,a]=d.querySelectorAll('input,select');
    input.value=m[1];w.value=m[4]+'%';a.value=m[5];
    host.append(d);
    d.onclose=()=>{
      d.remove();
      if(d.returnValue!=='apply')return;

      const next=marker(m[2],m[3],input.value.replace(/[&]/g,'＋'),parseInt(w.value),a.value);
      if(node){
        if(!rich.contains(node))return;
        node.replaceWith(next);
        rich.dispatchEvent(new Event('input'));return;
      }
      const found=[...field.value.matchAll(mediaPattern)][i];
      if(found?.[0]!==m[0])return;
      field.focus();field.setSelectionRange(found.index,found.index+m[0].length);
      document.execCommand('insertText',false,next);
    };
    d.showModal();
  }
  return update;
}

// The saved document contains only the marker. Authenticated URLs stay in the shadow tree.
function inline(root,edit){
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
  while(walker.nextNode()){
    const n=walker.currentNode;
    if(n.data.includes('/api/wiki-media?')&&!n.parentElement.closest('.wk-inline,pre,code,a'))nodes.push(n);
  }
  for(const n of nodes){
    const parts=[];let start=0;
    for(const m of n.data.matchAll(mediaPattern)){
      const span=document.createElement('span');
      span.className='wk-inline';span.contentEditable='false';span.textContent=m[0];
      const shadow=span.attachShadow({mode:'closed'});
      const style=document.createElement('style');
      style.textContent='figure{margin:8px 0;text-align:center}button{border:0;padding:0;cursor:pointer;background:none;color:inherit}img,video,button{max-width:100%;max-height:42dvh}a{color:var(--accent);overflow-wrap:anywhere}button:focus-visible{outline:2px solid var(--accent)}';
      shadow.append(style,figure(m,()=>edit(m,null,span)));
      parts.push(n.data.slice(start,m.index),span);start=m.index+m[0].length;
    }
    if(start)n.replaceWith(...parts,n.data.slice(start));
  }
}
export function sourceHTML(rich){
  if(!rich.querySelector('.wk-inline'))return rich.innerHTML;
  const copy=rich.cloneNode(true);
  for(const span of copy.querySelectorAll('.wk-inline'))span.replaceWith(span.textContent);
  return copy.innerHTML;
}
