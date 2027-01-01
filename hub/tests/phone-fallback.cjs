'use strict';
const a=require('node:assert/strict');

module.exports=async function fallback(p,show,lan,target,qr){
  const fixedUrl='https://relay.invalid/h/chb-qa12-qa34/';
  const relay={enabled:true,connected:true,fixedUrl,qr};
  const direct={urls:[lan],targets:[target],qr,validForSeconds:300};
  const open=(relayFallback,more={})=>show({nativeRemote:true,urls:[],targets:[],relayFallback,...more});
  const close=async()=>{
    await p.keyboard.press('Escape');
    await p.waitForSelector('.drw-backdrop',{state:'detached'});
  };
  const best=p.locator('[data-hp-copy-best]');
  const mutations=[];
  const observe=r=>{
    if(r.method()!=='GET'&&/\/api\/(remote|relay|chbook\/relay)/.test(new URL(r.url()).pathname)){
      mutations.push(r.method());
    }
  };
  const copy=async expected=>{
    a.equal(await best.count(),1);
    a.equal(await p.locator('.hp-primary').count(),1);
    a.ok(!(await p.locator('.hp-primary').innerText()).includes('?t='));
    a.equal(await p.locator('.hp-details').evaluate(el=>el.open),false);
    await p.waitForFunction(()=>document.querySelector('.hp-qr img')?.naturalWidth>0);
    await p.evaluate(()=>{window.lastLink=null});
    await best.focus();
    await p.keyboard.press('Enter');
    a.ok(await p.evaluate(value=>window.lastLink===value,expected));
  };
  p.on('request',observe);
  await open(relay,direct);
  await copy(target);
  await close();
  await open(relay,{...direct,targets:[target+'#invalid']});
  await copy(fixedUrl);
  await close();
  await open(relay);
  await copy(fixedUrl);
  a.ok(await p.evaluate(url=>![localStorage,sessionStorage].some(db=>JSON.stringify(db).includes(url)),fixedUrl));
  await close();
  for(const change of [{enabled:false},{connected:false},{enabled:null},{connected:null},
    {fixedUrl:'http://relay.invalid/h/chb-qa12-qa34/'},{fixedUrl:fixedUrl+'?t=synthetic'},
    {fixedUrl:'https://relay.invalid/not-a-hub/'},{fixedUrl:fixedUrl+'#fragment'}]){
    await open({...relay,...change});
    a.equal(await best.count(),0);
    a.equal(await p.locator('.hp-qr').count(),0);
    await close();
  }
  for(const change of [{validForSeconds:0},{enabled:false},{targets:[target+'&other=invalid']}]){
    await open(null,{...direct,...change});
    a.equal(await best.count(),0);
    await close();
  }
  p.off('request',observe);
  a.deepEqual(mutations,[]);
};
