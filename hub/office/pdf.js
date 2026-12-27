import {PDFDocument,degrees} from 'pdf-lib';
import {getDocument} from 'pdfjs-dist/build/pdf.mjs';
import {WorkerMessageHandler} from 'pdfjs-dist/build/pdf.worker.mjs';
import './tools.css';
import {annotate} from './pdf-notes';
globalThis.pdfjsWorker={WorkerMessageHandler};
export async function open(host,data,ready){
  const doc=await PDFDocument.load(data);
  if(!doc.getPageCount())throw Error();
  host.className='work';
  host.innerHTML='<nav><button>이전</button><span></span><button>다음</button><button>회전</button><button>이 쪽 추출</button><button>PDF 합치기</button><button>앞으로 이동</button><button>뒤로 이동</button><input type="file" hidden accept=".pdf"></nav><div class="surface"></div>';
  const [prev,next,rotate,extract,merge,earlier,later]=host.querySelectorAll('button');
  const input=host.querySelector('input'),view=host.lastChild;
  let index=0,version=0;
  const note=document.querySelector('#bar output');
  const draw=async()=>{
    const v=++version;
    const page=doc.getPage(index);
    earlier.disabled=prev.disabled=!index;
    later.disabled=next.disabled=index===doc.getPageCount()-1;
    host.querySelector('span').textContent=(index+1)+' / '+doc.getPageCount();
    const one=await PDFDocument.create();
    one.addPage((await one.copyPages(doc,[index]))[0]);
    const task=getDocument({data:await one.save(),isEvalSupported:false,useSystemFonts:true,useWasm:false});
    try{
      const pdf=await task.promise;
      const src=await pdf.getPage(1);
      const viewport=src.getViewport({scale:Math.min(2,2048/Math.max(...src.getViewport({scale:1}).viewBox.map(Math.abs)))});
      const canvas=document.createElement('canvas');
      canvas.width=viewport.width;
      canvas.height=viewport.height;
      await src.render({canvas,viewport}).promise;
      if(v===version){
        view.replaceChildren(canvas);
        annotate(host,canvas,page,viewport,draw);
      }
    }catch{note.textContent='페이지를 표시하지 못했습니다.'}
    finally{await task.destroy()}
  };
  prev.onclick=()=>{index--;draw()};
  next.onclick=()=>{index++;draw()};
  function changed(){
    host.dispatchEvent(new Event('office-change'));
    draw();
  }
  function move(delta){
    const dest=index+delta;
    if(dest<0||dest>=doc.getPageCount())return;
    const page=doc.getPage(index);
    doc.removePage(index);
    doc.insertPage(dest,page);
    index=dest;
    changed();
  }
  earlier.onclick=()=>move(-1);
  later.onclick=()=>move(1);
  rotate.onclick=()=>{const p=doc.getPage(index);p.setRotation(degrees((p.getRotation().angle+90)%360));changed()};
  require('./pdf-files').actions(doc,extract,merge,input,note,i=>{index=i;changed()},()=>index);
  ready(()=>doc.save(),'페이지 편집 · 사본 저장');
  await draw();
}
