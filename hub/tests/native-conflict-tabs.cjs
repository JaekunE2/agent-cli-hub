'use strict';
// Keep both editors in the authenticated fixture context. A genuine conflict emits one Chromium resource error.
module.exports=async function conflictTabs(root,path,count){
  const errors=[],conflicts=[],pages=[];
  const origin=new URL(root.url()).origin;
  await root.context().route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  for(let i=0;i<count;i++){
    const popup=root.waitForEvent('popup');
    await root.evaluate(()=>{window.open('about:blank','_blank')});
    const p=await popup;
    p.setDefaultTimeout(8000);
    p.on('pageerror',e=>errors.push(e.name));
    p.on('console',m=>{
      if(m.type()!=='error')return;
      if(m.location().url===origin+path && m.text()==='Failed to load resource: the server responded with a status of 409 (Conflict)')conflicts.push(i);
      else errors.push(m.text().split('?')[0].slice(0,100));
    });
    await p.goto(root.url());
    await p.waitForFunction(()=>booted);
    pages.push(p);
  }
  return {pages,errors,conflicts};
};
