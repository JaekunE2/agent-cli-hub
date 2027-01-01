'use strict';
const a=require('node:assert/strict');
module.exports=async({p,mobile,data,jump})=>{
  const [root,operator]=data.sessions;
  const link=name=>p.getByRole('link',{name,exact:true});
  const peek=async()=>{
    const el=link('절대행');
    if(!mobile)return el.hover();
    await el.scrollIntoViewIfNeeded();
    await el.dispatchEvent('touchstart');
  };
  const watch=async(action,kind,reopen=false)=>{
    await jump(root);
    const gate=Promise.withResolvers();
    const match='**/api/code/file?*';
    await p.route(match,async r=>{
      const response=await r.fetch();
      await gate.promise;
      await r.fulfill({response});
    },{times:1});
    const requested=p.waitForRequest(match);
    try{
      await action();
      const req=await requested;
      a.ok(new URL(req.url()).searchParams.get('cwd')===root.cwd);
      await jump(operator);
      if(reopen){
        await link('상대행').press('Enter');
        await p.locator('[data-cw-ta]:enabled').waitFor();
      }
      gate.resolve();
      const reply=await req.response();
      if(reply)await reply.finished();
    }finally{gate.resolve()}
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    if(reopen){
      const ta=p.locator('[data-cw-ta]');
      await p.waitForFunction(()=>document.querySelectorAll('[data-cw-ta]').length===1);
      a.equal((await ta.inputValue()).split('\n')[2],'operator');
      await p.keyboard.press('Escape');
    }
    a.equal(await p.locator('.ux-code-peek:visible,[data-markdown-body] h1,[data-cw-ta]:enabled').count(),0,kind);
  };
  await watch(peek,'stale hover');
  await watch(()=>link('문서').press('Enter'),'stale Markdown');
  await watch(()=>link('절대행').press('Enter'),'stale numbered link');
  await watch(()=>link('절대행').press('Enter'),'new viewer',true);
  await jump(root);
  await peek();
  await p.locator('.ux-code-peek .peek-ln.hi').getByText('dev_rust').waitFor();
  if(mobile)await link('절대행').dispatchEvent('touchend');
  await p.locator('[data-peek-open]').press('Enter');
  await p.locator('[data-cw-ta]:enabled').waitFor();
  a.equal(await p.locator('[data-cw-line-badge]').innerText(),'L3');
};
