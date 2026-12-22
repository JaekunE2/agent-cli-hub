import {readFileSync,writeFileSync,renameSync,unlinkSync,mkdirSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import catalog from './catalog.js';

function connect(){
  if(parent===window||location.hash!=='#hub')return;
  const css=document.createElement('style');
  css.textContent='body>header,body>nav,body>footer,main>div>nav,main>div>header,main>div>.mt-10{display:none!important}main>div{padding:8px!important}';
  document.head.append(css);
  const timer=setInterval(()=>{
    const input=document.querySelector('main section input[type=file]');
    if(!input)return;
    clearInterval(timer);
    window.addEventListener('message',function receive(e){
      if(e.source!==parent||!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(e.origin))return;
      const files=Array.isArray(e.data)?e.data:[e.data];
      if(!files.length||files.length>40||!files.every(f=>f instanceof File))return;
      if(files.length>1&&!input.multiple){
        input.closest('section').prepend('이 입력은 파일 1개만 지원합니다. / Single-file input only.');
        return;
      }
      window.removeEventListener('message',receive);
      const dt=new DataTransfer();
      for(const file of files)dt.items.add(file);
      input.files=dt.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    });
    parent.postMessage('kit-ready','*');
  },150);
  setTimeout(()=>clearInterval(timer),20000);
}

const root=process.argv[2];
const script='<script data-hub-editor>('+connect.toString()+')()</script>';
const tools=catalog.jelly(join(root,'../..'));
if(!tools.length)throw Error('Empty catalog');
mkdirSync(join(root,'hub-tools'),{recursive:true});
for(const name of ['shelf.html','shelf.css','shelf-labels.js','shelf-language.js','shelf-ko.json','shelf.js','shelf-render.js']){
  copyFileSync(new URL('./'+name,import.meta.url),join(root,'hub-tools',name==='shelf.html'?'index.html':name));
}
for(const {id:route} of tools){
  const path=join(root,route,'index.html');
  const html=readFileSync(path,'utf8');
  if(!html.includes('</body>'))throw Error(route);
  const next=html.replace(/<script data-hub-editor>[\s\S]*?<\/script>/,'').replace('</body>',()=>script+'</body>');
  if(html===next)continue;
  const tmp=path+'.'+process.pid+'.tmp';
  writeFileSync(tmp,next,{flag:'wx'});
  try{renameSync(tmp,path)}
  catch(error){
    if(error.code!=='EPERM'||process.platform!=='win32'||readFileSync(path,'utf8')!==html)throw error;
    writeFileSync(path,next);
    if(readFileSync(path,'utf8')!==next)throw error;
    unlinkSync(tmp);
  }
}
