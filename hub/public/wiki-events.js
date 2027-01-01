import {upload} from './wiki-media.js';
import {move} from './wiki-move.js';
import {template} from './wiki-commands.js';
import {menu} from './wiki-menu.js';
export function setup({field,rich,format,host,btn,picker,child,capture,update}){
  const status=host.querySelector('.wk-status');
  const html=()=>format.value==='html';
  const plain=t=>html()?'<p>'+esc(t)+'</p>':t;
  let busy=false;
  async function attach(file,pos){
    if(busy)return toast('앞선 첨부를 마친 후 다시 시도하세요.');
    busy=true;host.setAttribute('aria-busy','true');
    status.textContent='첨부 중…';
    try{
      const mark=await upload(file);
      status.textContent='';
      pos.insert(plain(mark));
    }catch(e){status.textContent=e.message}
    finally{busy=false;host.removeAttribute('aria-busy')}
  }
  function choose(id,pos){
    picker.accept=({image:'image/png,image/jpeg,image/gif,image/webp',video:'video/mp4,video/webm',pdf:'application/pdf'})[id]||'';
    picker.value='';
    picker.onchange=()=>{if(picker.files[0])attach(picker.files[0],pos)};
    picker.click();
  }
  const image=host.querySelector('[data-image]');
  image.onmousedown=e=>e.preventDefault();
  image.onclick=()=>choose('image',capture());
  function open(){
    const pos=capture();
    menu(host,item=>{
      const [label,id,kind]=item;
      if(kind==='preset'||kind==='span'){
        const preset=kind==='preset';
        if(preset&&(html()||field.value))return toast('서식은 빈 Markdown 문서에서 사용할 수 있습니다.');
        const select=host.querySelector(preset?'[data-template]':'[data-crosslink]');
        const entries=Array.from(select.options,o=>[o.text,o.value,'pick',item[3]]).slice(1);
        if(!preset)entries.unshift(['제목 직접 입력','','pick','＋']);
        return menu(host,([,key])=>{
          if(!key)return pos.insert(...template(item,html()));
          if(!preset)return pos.insert(html()?'<span>'+esc('[['+key+']]')+'</span>':'[['+key+']]','문서 제목');
          select.value=key;select.dispatchEvent(new Event('change'));
        },pos.restore,null,entries);
      }
      if(kind==='move')return move(field,rich,id,pos.range);
      if(kind==='action')return child();
      if(kind==='file')return choose(id,pos);
      if(kind==='link'){
        const project=id==='projects',target=project?state.projects:state.terms;
        if(id==='vault')return pos.insert(plain('::연결 vault | all | 스킬'));
        const items=(target||[]).map(x=>[x.title||x.name||String(x.id),x.id,'pick',item[3]]);
        if(!items.length)return toast('연결할 항목이 없습니다.');
        return menu(host,([title,key])=>pos.insert(plain('::연결 '+id+' | '+key+' | '+label+' · '+String(title).replace(/[|\n]/g,' '))),pos.restore,null,items);
      }
      pos.insert(...template(item,html()));
    },pos.restore,child);
  }
  btn.onmousedown=e=>e.preventDefault();btn.onclick=open;
  for(const el of [field,rich]){
    el.addEventListener('keydown',e=>{
      if(e.key==='/'&&(e.ctrlKey||e.metaKey)){e.preventDefault();e.stopPropagation();open()}
    });
    el.addEventListener('beforeinput',e=>{
      if(e.data!=='/'||e.isComposing||e.inputType!=='insertText'||!e.cancelable)return;
      const prefix=el===field?field.value.slice(0,field.selectionStart):getSelection()?.anchorNode?.data?.slice(0,getSelection().anchorOffset);
      if(prefix&&!/\s$/.test(prefix))return;
      e.preventDefault();open();
    });
    el.addEventListener('input',()=>queueMicrotask(update));
    for(const type of ['paste','drop'])el.addEventListener(type,e=>{
      const file=(e.clipboardData||e.dataTransfer)?.files?.[0];
      if(!file)return;
      e.preventDefault();e.stopImmediatePropagation();attach(file,capture());
    },true);
    el.ondragover=e=>e.preventDefault();
  }
}
