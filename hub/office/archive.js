import {unzipSync} from 'fflate';
import {checkArchive} from './bounds.js';
import './tools.css';

export function open(host,data,ext){
  checkArchive(data.buffer);
  const names=[];
  unzipSync(data,{filter:f=>{
    if(!f.name.endsWith('/')&&f.originalSize<=33554432)names.push(f.name);
    return false;
  }});
  if(!names.length)throw {userMessage:'빈 압축 파일입니다.'};
  host.className='work';
  host.innerHTML='<nav><select aria-label="내부 파일"></select><button>선택 파일 저장</button></nav><div class="surface data-tree"></div>';
  const list=host.querySelector('select'),save=host.querySelector('button'),view=host.lastChild;
  const note=document.querySelector('#bar output');
  document.querySelector('#bar button').style.display='none';
  for(const name of names)list.add(new Option(name,name));
  if(ext==='epub')list.value=names.find(n=>/\.x?html?$/i.test(n))||names[0];
  if(ext==='ods')list.value='content.xml';
  function read(){
    save.disabled=true;
    const name=list.value;
    try{
      const bytes=unzipSync(data,{filter:f=>f.name===name})[name];
      if(!(bytes instanceof Uint8Array))throw Error();
      note.textContent=names.length+'개 파일 · '+bytes.length.toLocaleString()+' B';
      const text=new TextDecoder().decode(bytes.subarray(0,524288));
      if((ext==='epub'&&/\.x?html?$/i.test(name))||ext==='ods'&&name==='content.xml'){
        const xml=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml');
        if(xml.querySelector('parsererror'))throw Error();
        const body=xml.querySelector('body')||xml.documentElement;
        view.textContent=Array.from(body.getElementsByTagNameNS('*','p'),p=>p.textContent).join('\n\n')||body.textContent;
      }else{
        view.textContent=/\.(txt|md|csv|tsv|jsonl?|ya?ml|xml|mmd|html?|css|js|py|opf)$/i.test(name)?text+(bytes.length>524288?'\n… 512 KB까지만 표시합니다.':''):'바이너리 파일 · 미리보기 없음';
      }
      save.disabled=false;
      save.onclick=()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([bytes]));
        a.download=name.split(/[\\/]/).pop().replace(/[\x00-\x1f:]/g,'_');
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      };
    }catch{view.textContent='파일을 읽지 못했습니다. 압축 방식과 암호 설정을 확인하세요.'}
  }
  list.onchange=read;
  read();
}
