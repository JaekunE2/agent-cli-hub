'use strict';
module.exports=async function history(app,browser,width=390,fromPrefs=false){
  const p=await browser.newPage({viewport:{width,height:780},isMobile:width<600,hasTouch:width<600});
  p.setDefaultTimeout(5000);
  const sid='aaaaaaaa-bbbb-cccc-dddd-000000000008';
  const stateRef={reads:0,launches:[],sends:[],errors:[],permit:Promise.withResolvers()};
  const {launches,sends,errors}=stateRef;
  const terms=[];
  stateRef.started=Promise.withResolvers();
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/overview*',r=>r.fulfill({json:{terms,live:[],consoles:[]}}));
  await p.route('**/api/switch/candidates?*',async r=>{
    stateRef.reads++;
    await stateRef.permit.promise;
    if(stateRef.failure || stateRef.reads<=stateRef.failReads)return r.fulfill({status:503,json:{error:'fixture offline'}});
    const candidates=[{id:'other',agent:'codex',label:'Other',current:true}];
    if(!stateRef.missing)candidates.push({id:'chosen',agent:'codex',label:'Demo'});
    await r.fulfill({json:{candidates}});
  });
  await p.route('**/api/term/new',async r=>{
    const body=r.request().postDataJSON();
    launches.push(body);
    stateRef.started.resolve();
    await stateRef.opening?.promise;
    const term={id:'51',agent:'codex',startedAt:321,sessionId:sid,exited:null,
      account:{id:body.account},model:body.model,effort:body.effort,status:'idle'};
    terms.push(term);
    await r.fulfill({json:term});
  });
  await p.route('**/api/term/send',r=>{
    sends.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  await p.route('**/api/account-prefs',r=>{errors.push('unexpected settings write');return r.fulfill({json:{ok:true}})});
  await p.route('**/api/switch',r=>{errors.push('unexpected switch');return r.fulfill({json:{ok:false}})});
  await p.goto(app.url+'/#home');
  await p.waitForFunction(()=>booted);
  await p.evaluate(({id,fromPrefs})=>{
    const record={sessionId:id,agent:'codex',cwd:'D:/demo',firstPrompt:'test'};
    const pref={agent:'codex',account:'chosen',model:'demo-model',effort:'high'};
    if(fromPrefs)syncServerAccountPrefs({byAccount:{chosen:pref},byCli:{codex:pref}});
    else chatLaunchPrefs.set(id,pref);
    state.recent=[record];
    select({kind:'recent',id,archivedRecord:record},'chat');
  },{id:sid,fromPrefs});
  const field=p.locator('[data-chat-prompt]:visible').first();
  const acc=p.locator('[data-chat-acc]').first();
  await field.waitFor();
  return Object.assign(stateRef,{p,sid,field,acc});
};
