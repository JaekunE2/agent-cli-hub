import {PDFDocument} from 'pdf-lib';
import {zipSync} from 'fflate';
import {pages} from './convert-pages';

async function encode(canvas,format){
  const mime='image/'+(format==='jpg'?'jpeg':format);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,.92));
  if(blob?.type!==mime)throw Error();
  return new Uint8Array(await blob.arrayBuffer());
}

export async function run(files,format,edge,progress){
  const pdf=format==='pdf'?await PDFDocument.create():null;
  const images=Object.create(null);
  let count=0,total=0,pixels=0;
  const failed=[];
  for(const file of files){
    let page=0;
    const base=file.name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)||'file';
    try{
      for await(const canvas of pages(file,edge,format==='jpg'||pdf,40-count)){
        progress(file.name,++count);
        pixels+=canvas.width*canvas.height;
        if(count>40||pixels>100000000)throw new RangeError();
        try{
          const bytes=await encode(canvas,pdf?'jpg':format);
          total+=bytes.length;
          if(total>96000000)throw new RangeError();
          if(pdf){
            const img=await pdf.embedJpg(bytes);
            const size=img.scale(.75);
            pdf.addPage([size.width,size.height]).drawImage(img,size);
          }else{
            const suffix=/\.pdf$/i.test(file.name)?'-'+(++page):'';
            let name=base+suffix+'.'+format,i=1;
            while(images[name])name=base+suffix+'-'+(++i)+'.'+format;
            images[name]=bytes;
          }
        }finally{canvas.width=0}
      }
    }catch(e){
      if(e instanceof RangeError)throw e;
      failed.push(file.name);
    }
  }
  const keys=Object.keys(images);
  if(pdf?!pdf.getPageCount():!keys.length)throw Error();
  const zip=keys.length>1;
  const bytes=pdf?await pdf.save():zip?zipSync(images,{level:0}):images[keys[0]];
  const type=pdf?'application/pdf':zip?'application/zip':'image/'+(format==='jpg'?'jpeg':format);
  return {blob:new Blob([bytes],{type}),failed,ext:zip?'zip':format};
}
