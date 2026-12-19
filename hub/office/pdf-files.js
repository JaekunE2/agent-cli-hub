import {PDFDocument} from 'pdf-lib';
export function actions(doc,extract,merge,input,note,go,current){
  extract.onclick=async()=>{
    const i=current();
    const single=await PDFDocument.create();
    single.addPage((await single.copyPages(doc,[i]))[0]);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([await single.save()],{type:'application/pdf'}));
    a.download='page-'+(i+1)+'.pdf';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  merge.onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file)return;
    input.value='';
    merge.disabled=true;
    try{
      if(file.size>20971520)throw Error();
      const extra=await PDFDocument.load(await file.arrayBuffer());
      const start=doc.getPageCount();
      const pages=await doc.copyPages(extra,extra.getPageIndices());
      for(const p of pages)doc.addPage(p);
      if(pages.length)go(start);
      note.textContent=pages.length+'쪽 추가됨 · 사본을 저장하세요.';
    }catch{note.textContent='20MB 이하의 암호 없는 PDF를 선택하세요.'}
    finally{merge.disabled=false}
  };
}
