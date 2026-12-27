import {getDocument} from 'pdfjs-dist/build/pdf.mjs';
import {WorkerMessageHandler} from 'pdfjs-dist/build/pdf.worker.mjs';
globalThis.pdfjsWorker={WorkerMessageHandler};

// Port of Filee's ImageEncoder.ResizeScale (LongEdge) and opaque background rule.
// See Filee-LICENSE.txt for attribution.
function raster(w,h,edge,opaque){
  const scale=Math.min(1,edge/Math.max(w,h));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.floor(w*scale));
  canvas.height=Math.max(1,Math.floor(h*scale));
  const ctx=canvas.getContext('2d');
  if(opaque){
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
  }
  return canvas;
}

export async function* pages(file,edge,opaque,remaining){
  if(!/\.pdf$/i.test(file.name)){
    const bitmap=await createImageBitmap(file);
    try{
      const c=raster(bitmap.width,bitmap.height,edge,opaque);
      c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);
      yield c;
    }finally{bitmap.close()}
    return;
  }
  const task=getDocument({data:await file.arrayBuffer(),isEvalSupported:false,
    useSystemFonts:true,useWasm:false,maxImageSize:32000000});
  try{
    const pdf=await task.promise;
    if(pdf.numPages>remaining)throw new RangeError();
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const {width,height}=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(2,edge/Math.max(width,height))});
      const canvas=raster(viewport.width,viewport.height,edge,false);
      await page.render({canvas,viewport}).promise;
      yield canvas;
      page.cleanup();
    }
  }finally{await task.destroy()}
}
