'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,key})=>{
  if(key==='settings-sgMemory'){
    await p.route('**/api/project-memory',r=>r.fulfill({json:{bytes:12,notes:2,root:'D:/demo'}}));
    await act('[data-memory-refresh]:enabled');
    await p.locator('[data-memory-path]').filter({hasText:'12 bytes'}).waitFor();
    if(!await p.isVisible('#everythingExe'))return;
    const status=s=>p.locator('[data-find-badge]').filter({hasText:s}).waitFor();
    const exe='#everythingExe';
    await p.route('**/api/code/search-settings**',r=>r.fulfill({json:
      r.request().method()==='POST'?r.request().postDataJSON():{desktop:{running:true},candidate:'D:/demo/es.exe'}}));
    await act('[data-everything-find]:enabled');
    await status('자동 감지');
    a.equal(await p.inputValue(exe),'D:/demo/es.exe');
    await p.press(exe,'Enter');
    await status('연결 확인됨');
    await p.fill(exe,'');
    await p.press(exe,'Enter');
    await status('기본 검색');
    return;
  }
  const calls=[];
  await p.route('**/api/remote/settings',r=>{
    if(r.request().method()!=='POST')return r.fallback();
    const body=r.request().postDataJSON();
    calls.push(body);
    return r.fulfill({json:{options:{},ips:[],urls:[],local:7777,https:8443,...body}});
  });
  for(const kind of ['vpn','https']){
    const form='#remoteSettings [data-kind='+kind+'] ',port=form+'[name=port]';
    await p.locator(port+':disabled').waitFor();
    if(kind==='vpn')await p.selectOption(form+'select','auto');
    else await p.press(form+'[name=enabled]','Space');
    a.ok(await p.isEnabled(port));
    await p.fill(port,'8');
    await act(form+'button');
    a.ok(await p.locator(port+':invalid').count());
    await p.fill(port,kind==='vpn'?'7780':'8443');
    await act(form+'button');
    await act('.hub-confirm [value=cancel]');
    a.equal(calls.length,kind==='vpn'?0:1);
    await act(form+'button');
    await act('.hub-confirm [value=ok]');
    await p.locator(form+'button:enabled').waitFor();
  }
  a.deepEqual(calls.map(x=>[x.kind,x.port]),[['vpn',7780],['https',8443]]);
  await p.route('**/api/relay/**',r=>r.fulfill({json:{enabled:false,devices:[]}}));
  await act('[data-open-remote-relay]');
  await act('[data-rl-refresh]');
  await p.keyboard.press('Escape');
  await p.locator('[data-rl-root]').waitFor({state:'hidden'});
};