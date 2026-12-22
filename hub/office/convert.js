const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
import {run} from './convert-engine';
import {layout} from './convert-layout';
import './convert.css';

export {panel} from './artifact-panel';
export {bundle} from './convert-batch';
export function start(file,port,drop){
  document.body.innerHTML=layout;
  const [input,format,size]=document.querySelectorAll('input,select');
  const [add,reset,go]=document.querySelectorAll('button');
  const note=document.querySelector('output'),list=document.querySelector('ol');
  const link=document.querySelector('a');
  let files=[],busy=false;
  const mb=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(2)+' MB';
  function clear(){
    port?.postMessage(null);
    if(link.href)URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
    link.hidden=true;
    note.textContent='';
  }
  function update(next){
    if(busy)return;
    clear();
    const all=files.concat(Array.from(next));
    if(all.length>40||all.reduce((sum,f)=>sum+f.size,0)>32*1048576){
      note.textContent=tr('한 번에 40개, 총 32MB까지 선택하세요.','Select up to 40 files and 32MB in total.');
      return;
    }
    files=all.filter(f=>/\.(jpe?g|png|webp|bmp|pdf)$/i.test(f.name));
    if(all.length!==files.length)note.textContent=tr('지원하지 않는 형식은 제외했습니다.','Skipped unsupported files.');
    list.replaceChildren(...files.map(f=>{
      const li=document.createElement('li');
      li.textContent=f.name+' · '+mb(f.size);
      return li;
    }));
    add.classList.toggle('filled',!!files.length);
    add.firstChild.textContent=files.length?tr('＋ 파일 추가','＋ Add files'):tr('＋ 파일 선택','＋ Choose files');
    go.disabled=reset.disabled=!files.length;
    const pdf=files.some(f=>/\.pdf$/i.test(f.name));
    format.options[0].disabled=pdf;
    if(pdf&&format.value==='pdf')format.value='jpg';
  }
  add.onclick=()=>input.click();
  input.onchange=()=>{update(input.files);input.value=''};
  reset.onclick=()=>{files=[];update([]);add.focus()};
  format.onchange=size.onchange=clear;
  document.ondragover=e=>e.preventDefault();
  document.ondrop=e=>{e.preventDefault();update(e.dataTransfer.files)};
  go.onclick=async()=>{
    clear();
    busy=true;
    const controls=[add,go,reset,format,size];
    controls.forEach(c=>c.disabled=true);
    note.textContent=tr('변환 중…','Converting…');
    try{
      const {blob,ext,failed}=await run(files,format.value,+size.value,(name,i)=>note.textContent=i+' · '+name);
      link.href=URL.createObjectURL(blob);
      link.download=(files.length===1?files[0].name.replace(/\.[^.]+$/,''):'files')+'-converted.'+ext;
      link.textContent=ext.toUpperCase()+tr(' 다운로드 · ',' download · ')+mb(blob.size);
      link.hidden=false;
      port?.postMessage({blob,ext});
      note.textContent=failed.length?tr('일부 실패 · ','Some files failed · ')+failed.join(', '):tr('변환 완료','Conversion complete');
    }catch(e){
      note.textContent=e instanceof RangeError?tr('40쪽 이내로 줄이거나 크기를 낮추세요.','Use up to 40 pages or reduce the size.'):tr('파일을 읽지 못했습니다. 손상이나 암호 설정을 확인하세요.','Check for damage or password protection.');
    }finally{controls.forEach(c=>c.disabled=false);busy=false}
  };
  if(Array.isArray(file)){
    add.remove();
    reset.remove();
    list.remove();
    format.size=4;
    update(file);
    document.ondrop=e=>{e.preventDefault();drop?.postMessage(Array.from(e.dataTransfer.files))};
  }else if(file)update([file]);
}
