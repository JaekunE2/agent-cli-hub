'use strict';
const a=require('node:assert/strict');
module.exports=async(p,target)=>{
  const result=await p.evaluate(async()=>{
    const notices=[];
    Object.assign(window,{hubRelayPrefix:'/h/test',UI_ICO:{refresh:''},ICO:{close:''},
      toast:x=>notices.push(x),TOKEN:'fake-hub-key',QUICK_TUNNEL:true,hubCookieReady:false});
    const click=port=>{
      const anchor=document.createElement('a');
      anchor.href='http://127.0.0.1:'+port+'/unsafe?private=1';
      document.body.append(anchor);
      const accepted=anchor.dispatchEvent(new MouseEvent('click',{cancelable:true,bubbles:true}));
      anchor.remove();
      return accepted;
    };
    const blocked=click(16010);
    window.HUB_RELAY_READONLY=false;
    const invalid=click(7779);
    await window.hubLoadWebApps();
    await new Promise(ok=>setTimeout(ok,0));
    const allowed=click(16010);
    const modal=document.querySelector('dialog');
    const frame=modal?.querySelector('iframe');
    const url=frame?.src;
    const safe=frame?.hasAttribute('credentialless')&&!modal.outerHTML.includes('unsafe');
    const auth=hubAuthUrl('https://demo.example.invalid/app/');
    window.HUB_RELAY_NATIVE=false;
    const local=port=>hubAppFrameUrl({id:'demo',viewUrl:'http://localhost:'+port});
    return {notices,blocked,invalid,allowed,url,safe,auth,valid:local(16010),
      rejected:[7777,7779,9222,9229].map(local)};
  });
  a.equal(result.blocked,false);a.equal(result.invalid,false);a.equal(result.allowed,false);
  a.match(result.notices[0],/전체 권한/);a.match(result.notices[1],/remoteUrl/);
  a.equal(result.url,target);a.equal(result.safe,true);a.equal(result.auth,target);
  a.equal(result.valid,'/api/webapps/demo/view/');
  a.deepEqual(result.rejected,['','','','']);
};
