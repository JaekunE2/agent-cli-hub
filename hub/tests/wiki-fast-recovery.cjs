'use strict';
const a=require('node:assert/strict');
process.env.ACH_LANG='ko';
require('./phase-fixture.cjs')(require('./memory-fixture.cjs'),async({open,data,post})=>{
  for(const [title,body] of [['First','needle'],['Second','[[ First ]]'+'Z'.repeat(18000)]]){
    const r=await post('session-groups/wiki?id=team&view=index',{action:'save',parent:'home',title,body});
    a.equal(r.status,200);
  }
  for(const width of [320,1280,390]){
    const mobile=width<760,reads=[],modules=[];
    const p=await open(width,async page=>{
      page.on('request',r=>{
        const u=new URL(r.url());
        if(u.pathname.endsWith('/session-groups/wiki'))reads.push(u.searchParams.get('view'));
        if(/wiki.*\.js$/.test(u.pathname))modules.push(u.pathname);
      });
      if(width!==390)return;
      // Local relay simulation has no event stream or live terminal.
      await page.routeWebSocket('**/*',()=>{});
      await page.addInitScript(()=>{
        window.HUB_RELAY_BASE='/h/test';
        window.HUB_RELAY=window.QUICK_TUNNEL=true;
      });
      await page.route('**/h/test/**',r=>{
        const u=new URL(r.request().url());
        u.pathname=u.pathname.slice('/h/test'.length);
        return r.fallback({url:u.href});
      });
    },mobile);
    await p.evaluate(async id=>{
      await refreshRecent();
      select({kind:'recent',id},'chat',true);
    },data.a);
    const q=s=>p.locator(s).first();
    const hit=s=>mobile?q(s).tap():q(s).click();
    const c={p,q,hit,width,reads};
    if(width===390){
      await hit('#btnMenu');
      await hit('[data-rfilt=""]');
      const entry='[data-sgrp-note=team]';
      const box=await q(entry).boundingBox();
      a.ok(box.width>=44&&box.height>=44);
      await hit(entry);
      await q('.group-note-preview').waitFor();
      a.ok(modules.includes('/h/test/group-wiki.js'));
      a.ok(modules.every(m=>m.startsWith('/h/test/')));
      await hit('[data-note-mode]');
      await q('.group-note-editor').fill('Mobile edit');
      await hit('[data-note-save]');
      await p.getByText('Mobile edit',{exact:true}).first().waitFor();
      await hit('[data-note-use]');
      a.match(await q('[data-chat-prompt]').inputValue(),/Mobile edit/);
    }else await require('./wiki-fast-recovery-nav.cjs')(c);
    if(width!==320)await require('./wiki-fast-recovery-edit.cjs')(c);
    if(width===390)await require('./wiki-fast-recovery-nav.cjs').screen(c,data.a);
    await p.close();
  }
}).then(()=>console.log('PASS wiki 320, 1280, 390')).catch(e=>{
  console.error(e.message.split('Call log')[0].split('?')[0],e.stack?.match(/wiki-fast-recovery[\w-]*\.cjs:\d+/)?.[0]);
  process.exitCode=1;
});
