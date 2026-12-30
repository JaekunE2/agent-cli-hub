const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
import {available,run} from './browser-tools.mjs';

export function panel(file,port,drop){
  document.body.innerHTML=`<main><h1>${tr('문서·데이터 정리 및 ZIP','Documents, data & ZIP')}</h1>
    <p>${tr('목록 순서로 처리합니다. 최대 40개 · 32MB · 텍스트 8MB','Files run in list order. Up to 40 files · 32MB · 8MB for text')}</p>
    <input type="file" multiple hidden><button></button>
    <ol></ol><label>${tr('작업','Action')}<select></select></label>
    <label hidden>${tr('페이지','Pages')} <input placeholder="1,3-5"></label>
    <p></p><div class="actions"><button>${tr('목록 비우기','Clear list')}</button><button class="primary">${tr('실행','Run')}</button></div>
    <output aria-live="polite"></output><a hidden download></a></main>`;
  const [pick,add,list,sel,pages,reset,go,note,link]=document.querySelectorAll('input,button,ol,select,output,a');
  const hint=pages.parentNode.nextElementSibling;
  const names={'pdf-merge':'Merge PDFs','pdf-extract':'Extract pages','pdf-rotate':'Rotate 90° clockwise',
    'images-pdf':'Images to PDF','csv-json':'CSV to JSON','csv-md':'Markdown table','csv-merge':'Merge CSV rows',
    'json-csv':'JSON to CSV','json-format':'Format JSON','json-min':'Minify JSON',
    unique:'Remove duplicate lines',join:'Join text files',zip:'Create ZIP'};
  const managed=Array.isArray(file);
  let files=managed?file:file?[file]:[];
  function clear(){
    if(link.href)URL.revokeObjectURL(link.href);
    link.hidden=true;
    link.removeAttribute('href');
    note.textContent='';
    port?.postMessage(null);
  }
  function change(){
    clear();
    pages.parentNode.hidden=sel.value!=='pdf-extract';
    hint.textContent=tr('AI 명령어 · ccd convert ','AI command · ccd convert ')+sel.value+(pages.parentNode.hidden?'':' --pages 1,3-5');
  }
  function update(){
    add.textContent=files.length?tr('＋ 파일 추가','＋ Add files'):tr('파일 선택','Choose files');
    list.replaceChildren(...files.map(f=>{
      const li=document.createElement('li');
      li.textContent=f.name;
      return li;
    }));
    const prev=sel.value;
    const total=files.reduce((n,f)=>n+f.size,0);
    const tasks=available(files).filter(t=>total<=8388608||['pdf','zip'].includes(t.ext));
    sel.replaceChildren(...tasks.map(t=>new Option(tr(t.label,names[t.id]),t.id,false,t.id===prev)));
    sel.size=Math.min(8,Math.max(2,tasks.length));
    if(sel.selectedIndex<0)sel.selectedIndex=0;
    go.disabled=reset.disabled=!files.length;
    change();
  }
  add.onclick=()=>pick.click();
  pick.onchange=()=>{
    if(files.length+pick.files.length>40)note.textContent=tr('최대 40개까지 가능합니다.','Choose up to 40 files.');
    else{files.push(...pick.files);update()}
    pick.value='';
  };
  reset.onclick=()=>{files=[];update()};
  sel.onchange=change;
  pages.oninput=clear;
  go.onclick=async()=>{
    clear();
    document.querySelector('main').inert=true;
    note.textContent=tr('처리 중…','Processing…');
    try{
      const result=await run(sel.value,files,pages.value);
      link.href=URL.createObjectURL(result.blob);
      link.download=files[0].name.replace(/\.[^.]+$/,'')+'-'+sel.value+'.'+result.ext;
      link.textContent=link.download+tr(' 다운로드',' download');
      link.hidden=false;
      port?.postMessage(result);
      note.textContent=tr('완료','Done');
    }catch(e){note.textContent=tr('처리 실패 · ','Failed · ')+e.message.slice(0,140)}
    finally{document.querySelector('main').inert=false}
  };
  if(managed){
    add.remove();reset.remove();list.remove();
    document.ondragover=e=>e.preventDefault();
    document.ondrop=e=>{e.preventDefault();drop?.postMessage(Array.from(e.dataTransfer.files))};
  }
  update();
}
