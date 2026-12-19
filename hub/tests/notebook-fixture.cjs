'use strict';
const path=require('node:path');
module.exports=async(page)=>{
  const calls=[],errors=[];
  page.setDefaultTimeout(5500);
  page.on('pageerror',e=>errors.push(e.message));
  const notebooks=Array.from({length:30},(_,i)=>({name:'notebooks/nb'+i,displayName:'테스트 '+i}));
  const sources=[{name:'sources/doc1',displayName:'원본',state:'READY'},
    {name:'sources/doc2',displayName:'글',state:'PROCESSING'},
    {name:'sources/doc3',displayName:'링크',state:'FAILED',originalUrl:'https://source.invalid',errorMessage:'조회 실패'}];
  const mock={calls,errors,notebooks,sources,artifacts:[],notes:[]};
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.host!=='nb.invalid')return route.abort();
    if(p==='/')return route.fulfill({path:path.resolve(__dirname,'../../apps/gemini-notebook/web/index.html'),contentType:'text/html; charset=utf-8'});
    const ok=json=>route.fulfill({json});
    if(req.method()==='POST'){
      const body=req.postDataJSON();
      calls.push({p,body});
      if(p.endsWith('/ask')){
        if(mock.wait)await mock.wait;
        return ok({answer:{answer:'정답',references:[{source_id:'doc1',citation_number:1}],...mock.save}});
      }
      if(p.endsWith('/generate'))return ok({result:{artifact_id:'new1'}});
      if(p.endsWith('/refresh'))sources[2].state='READY';
      if(p.endsWith('/notes'))mock.notes.push({id:'saved',...body});
      return ok({ok:true});
    }
    if(p.endsWith('/notebooks'))return ok({notebooks});
    if(p.endsWith('/sources'))return ok({sources});
    if(p.endsWith('/studio'))return ok({artifacts:mock.artifacts,notes:mock.notes});
    return ok({ok:true,installed:true,loggedIn:true,projectId:'demo'});
  });
  await page.goto('http://nb.invalid/');
  await page.waitForFunction(()=>state.studioLoaded&&state.sources.length===3);
  return mock;
};
