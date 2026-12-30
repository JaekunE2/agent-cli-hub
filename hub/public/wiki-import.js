'use strict';
function wikiArticle(html,source){
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const article=root.querySelector('article')||root.querySelector('main')||root;
  const canonical=source||root.querySelector('link[rel=canonical]')?.getAttribute('href');
  for(const el of article.querySelectorAll('script,style,svg,iframe,object,embed,form,nav,aside,footer,noscript,template,[hidden],[aria-hidden=true]'))el.remove();
  for(const el of article.querySelectorAll('h1,h2,h3,h4,p,div,li,br,tr,pre,section'))el.after('\n');
  const body=article.textContent.replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n\n').trim();
  if(!body)throw Error('웹 문서 본문이 비어 있습니다.');
  try{
    const url=new URL(canonical);
    if(/^https?:$/.test(url.protocol))return '출처: '+url.origin+url.pathname+'\n\n'+body;
  }catch{}
  return body;
}
async function wikiUpload(file,call,check,status){
  let upload,size=0;
  while(size<file.size){
    check();
    const part=file.slice(size,size+1024*1024);
    const chunk=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=()=>reject(Error('원본을 읽을 수 없습니다.'));
      reader.readAsDataURL(part);
    });
    const next=await call('chunk',{upload,offset:size,chunk});
    if(next.size!==size+part.size)throw Error('원본 전송 오류');
    upload=next.upload;size=next.size;
    status('원본 보관 준비 · '+Math.round(size/file.size*100)+'%');
  }
  check();
  return {upload,size};
}
function wikiDownload(page,binding,button,row){
  const b=button(row,'원본 내려받기',async()=>{
    b.disabled=true;
    try{
      const blob=await api('/api/shared-library',{method:'POST',body:{action:'original',id:page.id,binding},responseAsBlob:true,requireOk:true});
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download=page.id.split('/').pop().slice(0,-3)+'.'+page.original.split('.').pop();
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }catch(e){toast(e.message)}
    finally{b.disabled=false}
  });
}
async function wikiImport(file,call,status){
  if(file.size>24*1024*1024)throw Error('24MiB 이하의 자료를 선택하세요.');
  const recognize=async canvas=>{
    const image=canvas.toDataURL('image/png').split(',')[1];
    return (await call('ocr',{image})).text;
  };
  if(/\.pdf$/i.test(file.name)){
    const pdf=await import('/office-editor.js?format=wiki-pdf');
    return pdf.extract(file,recognize,status);
  }
  if(/\.(png|jpe?g|webp)$/i.test(file.name)){
    status('허브 PC에서 문자 인식 중…');
    const bitmap=await createImageBitmap(file);
    try{
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.ceil(bitmap.width*scale);canvas.height=Math.ceil(bitmap.height*scale);
      const ctx=canvas.getContext('2d',{alpha:false});
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      return await recognize(canvas);
    }finally{bitmap.close()}
  }
  if(file.size>3*1024*1024)throw Error('3MiB 이하의 웹 문서를 선택하세요.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  return /\.html?$/i.test(file.name)?wikiArticle(text):text;
}
