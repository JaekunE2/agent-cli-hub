'use strict';
const a=require('node:assert/strict');
async function main(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.abort());
    p.setDefaultTimeout(1600);
    await p.setContent('<header></header><main id="view"></main>');
    await p.evaluate(()=>Object.assign(window,{
      $:(s,d=document)=>d.querySelector(s),setBar:html=>{$('header').innerHTML=html},esc:s=>String(s??''),
      TOKEN:'relay-session',viewGen:1,HubPlugins:{register(){}},relTime:()=>'now',open:u=>window.opened=u,
      state:{nativeDrives:true,drive:false,drives:[{id:'mock',label:'test'}]},
      api:async url=>{
        if(url.startsWith('/api/plugins/requests'))return{main:true,items:[{id:'R1',text:'test',type:'bug',status:'open'}]};
        if(!url.includes('d=mock'))throw Error('wrong drive');
        return {entries:[{name:'file.txt',dir:false},{name:'dir',dir:true}]};
      }
    }) && true);
    for(const f of ['drives/drive','requests/ui'])await p.addScriptTag({path:'hub/plugins/'+f+'.js'});
    for(const w of [360,1280])for(const remote of [true,false]){
      await p.setViewportSize({width:w,height:800});
      await p.evaluate(relay=>{
        window.HUB_RELAY_NATIVE=relay;window.opened='';
        state.sel={kind:'drive',id:'mock'};return viewDrive();
      },remote);
      a.equal(await p.locator('#dNew,#dUpload,[data-dact]').count(),remote?0:7);
      a.equal(await p.locator('a[download]').count(),1);
      await p.locator('[data-dopen]').first().click();
      a.match(await p.evaluate(()=>opened),/d=mock&path=file\.txt/);
      await p.evaluate(()=>{state.sel={kind:'requests'};return viewRequests()});
      a.equal(await p.locator('#rqForm').count(),remote?0:1);
      a.equal(await p.locator('[data-act]').count(),remote?0:5);
      a.equal(await p.locator('[data-rq]').count(),1);
      await p.locator('#rqFilter').selectOption('done');
    }
    a.deepEqual(errors,[]);
    console.log('drives / requests 360+1280 local, relay OK');
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
