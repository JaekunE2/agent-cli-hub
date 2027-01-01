'use strict';
const a=require('node:assert/strict');
function loseAcknowledgement(){
  const fetch=window.fetch;
  window.probes=0;
  window.attempts=0;
  window.fetch=async(url,opts)=>{
    if(opts?.method!=='POST'||!String(url).includes('/api/structured-chat'))return fetch(url,opts);
    const {action,text}=JSON.parse(opts.body);
    if(action==='receipt'){
      window.probes++;
      if(window.block)throw new TypeError('offline');
    }
    if(action!=='send'&&action!=='queue')return fetch(url,opts);
    window.attempts++;
    if(text!=='not delivered'){
      const response=await fetch(url,opts);
      if(!response.ok)return response;
      await response.text();
    }
    throw new TypeError('acknowledgement lost');
  };
}
module.exports=async({id,p,input,selectChat,send})=>{
  const key='ach-delivery:'+id;
  const stored=()=>p.evaluate(k=>sessionStorage.getItem(k),key);
  await p.evaluate(loseAcknowledgement);
  await p.evaluate(()=>window.block=true);
  await send('tool:|read_file|{"file_path":"note.md","line_start":2,"line_end":2}');
  const pending=p.locator('[data-structured-pending]');
  await pending.waitFor();
  a.match(await stored(),/^[0-9a-f]{32}$/);
  a.ok(await p.locator('form .chat-send-btn').isDisabled());
  a.ok(await pending.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.body.scrollWidth<=innerWidth));
  a.equal(await p.evaluate(()=>window.attempts),1);
  await p.addInitScript(loseAcknowledgement);
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
  await selectChat();
  await p.getByText('read complete',{exact:true}).first().waitFor();
  await p.waitForFunction(k=>!sessionStorage.getItem(k),key);
  a.equal(await p.evaluate(()=>window.attempts),0);
  await send('not delivered');
  await pending.waitFor();
  const n=await p.evaluate(()=>window.probes);
  await p.waitForTimeout(750);
  await p.locator('[data-check-delivery]').press('Enter');
  await p.waitForFunction(n=>window.probes>n,n);
  await p.locator('[data-dismiss-delivery]').click();
  await p.keyboard.press('Escape');
  await pending.waitFor();
  await p.locator('[data-dismiss-delivery]').click();
  await p.locator('dialog.hub-confirm button[value="ok"]').click();
  await pending.waitFor({state:'hidden'});
  a.equal(await stored(),null);
  a.equal(await input.inputValue(),'not delivered');
  a.equal(await p.evaluate(()=>window.attempts),1);
};
