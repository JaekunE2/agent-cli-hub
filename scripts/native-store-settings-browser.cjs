'use strict';
const a=require('node:assert/strict');
module.exports=async({browser,base,h,key})=>{
  const headers={'x-token':key,'content-type':'application/json'};
  const settings=[{key:'PORT',label:'포트',type:'number',default:'7123'},
    {key:'PASSWORD',label:'연결 암호',type:'secret',required:true},
    {key:'AUTH_MODE',label:'인증 방식',type:'select',required:true,options:[{label:'내부',value:'hidden-mode'}]}];
  const r=await h.api('apps',{method:'POST',headers,body:JSON.stringify({id:'screen-test',
    name:'설정 확인',type:'url',entryUrl:'http://127.0.0.1:{{PORT}}/',
    settings,settingValues:{PASSWORD:'hidden-screen',AUTH_MODE:'hidden-mode'}})});
  a.equal(r.status,200);
  const p=await browser.newPage({viewport:{width:360,height:720},serviceWorkers:'block'});
  p.setDefaultTimeout(6000);
  await p.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  await p.routeWebSocket('**/*',w=>new URL(w.url()).host===new URL(base).host?w.connectToServer():w.close());
  await p.goto(base+'/?open=appearance&t='+key,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>!!window.appStoreHelpers);
  const open=async()=>{
    const {app}=await (await h.api('apps/screen-test')).json();
    a.equal(app.settings[1].configured,true);
    a.ok(!JSON.stringify(app).includes('hidden-screen'));
    a.ok(!JSON.stringify(app).includes('hidden-mode'));
    await p.evaluate(a=>window.appStoreHelpers.showAppSettings(a),app);
  };
  const dialog=p.locator('.modal-bg.dlg').last();
  await open();
  for(const width of [360,1280]){
    await p.setViewportSize({width,height:720});
    const box=dialog.locator('.box');
    await box.waitFor();
    a.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'overflow '+width);
    a.equal(await p.inputValue('#set_PASSWORD'),'');
    a.equal(await p.getAttribute('#set_AUTH_MODE','type'),'password');
    a.equal(await p.inputValue('#set_AUTH_MODE'),'');
    a.match(await dialog.innerText(),/저장됨/);
  }
  await p.focus('#set_PORT');
  await p.keyboard.press('Tab');
  a.equal(await p.evaluate(()=>document.activeElement.id),'set_PASSWORD');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#set_PASSWORD',{state:'detached'});
  await open();
  await p.fill('#set_PORT','7134');
  const [saved]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/api/apps/screen-test')&&r.request().method()==='PUT'),
    dialog.locator('button[type=submit]').click()
  ]);
  a.equal(saved.status(),200);
  a.deepEqual(saved.request().postDataJSON(),{settingValues:{PORT:'7134'}});
  await open();
  a.equal(await p.inputValue('#set_PORT'),'7134');
  console.log('PASS app settings at 360/1280, Tab, Escape, hidden value retained');
};
