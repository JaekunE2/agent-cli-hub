import {getDocument} from 'pdfjs-dist/build/pdf.mjs';
import {WorkerMessageHandler} from 'pdfjs-dist/build/pdf.worker.mjs';
globalThis.pdfjsWorker={WorkerMessageHandler};
export async function extract(file,recognize,status){
  const task=getDocument({data:await file.arrayBuffer(),isEvalSupported:false,
    useSystemFonts:true,useWasm:false,maxImageSize:16000000});
  try{
    const pdf=await task.promise,parts=[];
    if(pdf.numPages>200)throw Error('PDF를 200쪽 이하로 나눠 주세요.');
    for(let n=1;n<=pdf.numPages;n++){
      status('PDF 읽기 '+n+' / '+pdf.numPages);
      const page=await pdf.getPage(n);
      try{
        const content=await page.getTextContent();
        let text=content.items.map(t=>t.str?t.str+(t.hasEOL?'\n':' '):'').join('').trim();
        if(!text){
          status('스캔 페이지 문자 인식 '+n+' / '+pdf.numPages);
          const dims=page.getViewport({scale:1});
          const viewport=page.getViewport({scale:Math.min(2.5,2400/Math.max(dims.width,dims.height))});
          const canvas=document.createElement('canvas');
          canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
          await page.render({canvas,viewport}).promise;
          text=await recognize(canvas);
        }
        parts.push('## '+n+'쪽\n\n'+text);
        if(parts.reduce((n,s)=>n+s.length,0)>65536)throw Error('추출한 내용이 너무 깁니다. PDF를 나눠 주세요.');
      }finally{page.cleanup()}
    }
    return parts.join('\n\n');
  }finally{await task.destroy()}
}
