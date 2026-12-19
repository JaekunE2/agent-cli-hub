import {objects} from './objects';
import './tools.css';
import init,{HwpDocument} from '@rhwp/core';
import wasm from '@rhwp/core/rhwp_bg.wasm';
export async function open(host,data,ext,ready){
  await init({module_or_path:wasm});
  const doc=new HwpDocument(data);
  const view=document.createElement('img');
  view.style.cssText='flex:none;display:block;width:100%;max-width:820px;margin:auto';
  host.className='work';
  host.style.overflow='auto';
  host.innerHTML='<nav style="display:flex;gap:10px;align-items:center;padding:8px"><button>이전 쪽</button><span></span><button>다음 쪽</button><button>본문 수정</button></nav><div hidden></div>';
  const [prev,next,toggle]=host.querySelectorAll('button');
  const list=host.lastChild;
  host.append(view);
  const {addSearch,findInText}=require('./search');
  addSearch((q,i)=>{
    if(list.hidden)toggle.click();
    return findInText(list,q,i);
  });
  view.style.cursor='pointer';
  view.title='본문 수정';
  view.onclick=()=>toggle.click();
  let page=0;
  function draw(){
    page=Math.max(0,Math.min(page,doc.pageCount()-1));
    prev.disabled=!page;
    next.disabled=page+1>=doc.pageCount();
    host.querySelector('span').textContent=(page+1)+' / '+doc.pageCount();
    view.alt='한글 문서 '+(page+1)+'쪽';
    view.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(doc.renderPageSvg(page));
  }
  prev.onclick=()=>{page--;draw()};
  next.onclick=()=>{page++;draw()};
  toggle.onclick=()=>{
    list.hidden=!list.hidden;
    view.style.display=list.hidden?'block':'none';
    prev.hidden=next.hidden=host.querySelector('span').hidden=!list.hidden;
    toggle.textContent=list.hidden?'본문 수정':'쪽 미리보기';
    if(list.hidden)return draw();
    if(list.children.length)return;
    for(let s=0;s<doc.getSectionCount();s++){
      for(let p=0;p<doc.getParagraphCount(s);p++){
        const len=doc.getParagraphLength(s,p);
        let old=doc.getTextRange(s,p,0,len);
        if(!old.trim()||Array.from(old).length!==len)continue;
        const input=document.createElement('input');
        input.style.cssText='width:96%;margin:4px 2%;padding:9px;box-sizing:border-box;font:inherit';
        input.setAttribute('aria-label',(s+1)+'구역 '+(p+1)+'문단');
        input.value=old;
        input.onchange=()=>{
          const a=Array.from(old),b=Array.from(input.value);
          let i=0,j=0;
          while(i<a.length&&a[i]===b[i])i++;
          while(j<Math.min(a.length,b.length)-i&&a.at(-1-j)===b.at(-1-j))j++;
          if(a.length-i-j)doc.deleteText(s,p,i,a.length-i-j);
          if(b.length-i-j)doc.insertText(s,p,i,b.slice(i,b.length-j).join(''));
          old=input.value;
        };
        list.append(input);
      }
    }
    objects(doc,list);
    if(!list.children.length)list.textContent='수정 가능한 본문 문단이 없습니다.';
    else require('./objects').compare(list);
  };
  draw();
  ready(()=>ext==='hwp'?doc.exportHwp():doc.exportHwpx(),'본문 수정에서 문단과 표 셀 편집');
}