'use strict';
const a=require('node:assert/strict');
module.exports=async(start,data)=>{
  // Keep OS dialogs out of a headless fixture; all folder saves still go to Rust.
  const ctx=await start(p=>p.addInitScript(paths=>{
    window.testPicks=[];
    window.__TAURI_INTERNALS__={invoke:async(command,args)=>{
      if(command!=='pick_folder')return;
      window.testPicks.push(args.initialPath);
      return paths.shift();
    }};
  },[data.extra,data.other,null]));
  const {page:p,show,use,close,main,other,second,ref,extra,title,detail,fit,get,route,width}=ctx;
  await title(main);
  await show();
  const picker=p.locator('[data-folder-pick=ref]');
  const draft=p.locator('[data-folder-ref]');
  for(const path of [extra,other]){
    await use(picker);
    await p.locator('[data-folder-draft] li',{hasText:path}).waitFor();
  }
  await draft.fill(ref);
  await use(picker);
  await p.locator('.folder-editor fieldset:enabled').waitFor();
  a.deepEqual(await p.evaluate(()=>window.testPicks),[main,main,ref]);
  a.equal(await draft.inputValue(),ref);
  a.equal(await p.locator('[data-folder-draft] li').count(),3);
  await draft.clear();
  const done=p.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/folders'));
  await use(p.locator('.folder-editor button.primary'));
  a.equal((await done).status(),200);
  const row=await get();
  a.deepEqual(row.referenceDirs,[ref,extra,other]);
  a.equal(row.revision,3);
  await fit();
  await close();
  const gate=Promise.withResolvers();
  const pattern='**/api/'+route;
  await p.route(pattern,async r=>{
    await gate.promise;
    await r.fallback();
  });
  try{
    await Promise.all([p.waitForRequest(pattern),show()]);
    await p.evaluate(id=>select({kind:'recent',id},'chat',true),second);
    await title(other);
    await detail.waitFor({state:'detached'});
    await show();
    await detail.getByText(other,{exact:true}).waitFor();
  }finally{gate.resolve()}
  a.ok(!(await detail.innerText()).includes(main));
  await close();
  await p.close();
  console.log('PASS desktop picker bridge, cancel draft, navigation during slow folder load',width);
};
