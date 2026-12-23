'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright'),fixture=require('./browser-fixture');
(async()=>{
const sends=[];
const app=await fixture({list:()=>[],hidden:()=>new Set()},async (url,req,res)=>{
  if(url.pathname!=='/api/term/send') return false;
  let raw='';
  for await(const c of req) raw+=c;
  sends.push(JSON.parse(raw));
  res.setHeader('content-type','application/json');
  res.end('{"ok":true}');
  return true;
});
const b=await chromium.launch({args:['--disable-gpu']});
try{
const p=await b.newPage({viewport:{width:1200,height:810}});p.setDefaultTimeout(10000);
await p.goto(app.url);await p.waitForFunction(()=>state.chatEventsOnline);
await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
const input=p.locator('[data-chat-prompt]:visible').first();await input.fill('/clear');await p.locator('.slash-menu:visible').first().waitFor();
await p.addStyleTag({content:'*,*::after,*::before {animation:none!important;transition:none!important}'});
for(const width of [320,1200]){
  await p.setViewportSize({width,height:720});
  await input.fill('/clear');
  const option=p.locator('.slash-option:visible').first();
  await option.waitFor();
  for(const style of ['default','sakuga'])for(const mode of ['light','dark','black','system']){
    if(mode==='system') await p.emulateMedia({colorScheme:width===320?'dark':'light'});
    await p.evaluate(([style,mode])=>{applyStyle(style,{remote:true});applyTheme(mode,{remote:true})},[style,mode]);
    assert.match(await option.innerText(),/새 대화 시작/);
    const valid=await option.evaluate(e=>{
      const c=getComputedStyle(e),a=getComputedStyle(e,'::after');
      const ctx=document.createElement('canvas').getContext('2d');
      const lum=color=>{
        ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
        const [r,g,b]=[...ctx.getImageData(0,0,1,1).data].map(v=>v<11?v/3294.6:((v/255+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722+.05;
      };
      const bg=lum(a.content==='none'?c.backgroundColor:a.backgroundColor);
      return [...e.children].every(x=>{
        const fg=lum(getComputedStyle(x).color);
        return Math.max(bg/fg,fg/bg)>=4.5 && x.scrollWidth<=x.clientWidth+1;
      });
    });
    assert.ok(valid,[style,mode,width].join('/'));
  }
  await input.press('Tab');
  assert.equal(await p.locator('[data-remove-command] code').textContent(),'/clear');
  if(width===320)await p.locator('[data-remove-command]').click();
}
await input.fill('demo');await input.press('Enter');
await p.waitForFunction(()=>!document.querySelector('[data-remove-command]'));
await p.waitForTimeout(600);
assert.deepEqual(sends.map(x=>[x.text,x.nativeSlash,x.submit]),[['/clear demo',true,true]]);
}finally{await b.close();await app.close()}})().catch(e=>{console.error(e);process.exitCode=1})
