import {commands} from './commands.js';
import {checkArchive} from './bounds.js';
const status=document.querySelector('#bar output'),button=document.querySelector('#bar button');
const host=document.querySelector('#sheet');
const fail=e=>{
  button.disabled=true;
  status.textContent=e?.userMessage||'문서를 열지 못했습니다. 파일 형식과 암호 설정을 확인하세요.';
};
window.addEventListener('message',async function receive(event){
  if(event.source!==parent||!(event.data?.bytes instanceof ArrayBuffer))return;
  window.removeEventListener('message',receive);
  const {name,bytes,ext}=event.data;
  document.title=name;
  const save=()=>button.click();
  function ready(fn,note='편집 중 · 원본 유지'){
    button.disabled=false;
    commands(event.data.compare?null:event.ports[0],async type=>({output:await fn(type),ext}));
    status.textContent=note;
  }
  try{
    if(['hwpx','pptx','docx'].includes(ext))checkArchive(bytes);
    status.textContent='문서 여는 중…';
    const data=new Uint8Array(bytes);
    if(ARCHIVE)return require('./archive').open(host,data,ext);
    if(DATA)return require('./data').open(host,data,ext,ready);
    if(DATABASE)return await require('./database').open(host,data);
    if(DIAGRAM)return require('./diagram').open(host,data,name,ready);
    if(PDF_TOOL)return await require('./pdf').open(host,data,ready);
    if(HANGUL){
      await require('./hangul').open(host,data,ext,ready);
    }else{
      const React=require('react');
      const {createRoot}=require('react-dom/client');
      const {DocxEditor,PptxEditor}=await import('hub-editor');
      require('hub-style');
      class Guard extends React.Component{
        static getDerivedStateFromError(){return {failed:true}}
        componentDidCatch(){fail()}
        render(){return this.state?.failed?null:this.props.children}
      }
      createRoot(host).render(React.createElement(Guard,null,React.createElement(
        DocxEditor||PptxEditor,{document:data,fonts:[],onSave:save,
          onReady:editor=>ready(()=>editor.save())}
      )));
    }
  }catch(e){fail(e)}
});
parent.postMessage('document-ready','*');
