'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,panel,field,open,jobs})=>{
  await open('확인 부탁드립니다','긴 인용문입니다. '.repeat(32));
  const pin=panel.locator('[data-sc-pin]'),options=panel.locator('[data-sc-options]');
  const body=panel.locator('.sidechat-msgs');
  const hit=async selector=>{
    const visible=await panel.locator(selector).evaluateAll(nodes=>nodes.map(n=>{
      const r=n.getBoundingClientRect();
      return r.width>0 && r.height>0 && n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    assert.ok(visible.length&&visible.every(Boolean),selector+': '+visible);
  };
  await pin.tap();
  for(const [width,height] of [[320,320],[390,390],[844,390],[390,740]]){
    await p.setViewportSize({width,height});
    await p.waitForFunction(short=>document.querySelector('.sidechat-pop').classList.contains('is-compact')===short,height<500);
    for(let i=0;i<2;i++){
      await hit('[data-sc-close],[data-sc-pin],[data-sc-send],[data-sc-in]');
      if(height<500)await options.tap();
      await hit('select');
      if(height<500)await options.press('Escape');
      await pin.tap();
      assert.equal(await field.inputValue(),'확인 부탁드립니다');
    }
  }
  await p.setViewportSize({width:320,height:320});
  await options.waitFor();
  await field.press('Enter');
  await panel.locator('[data-sc-stream]').waitFor();
  await hit('[data-sc-cancel]');
  const end=()=>body.evaluate(e=>e.scrollHeight-e.scrollTop-e.clientHeight);
  assert.ok(await end()<=2);
  jobs[0].finish('모바일에서 답변이 보입니다. '.repeat(15));
  await panel.locator('[data-sc-send]').waitFor();
  assert.ok(await end()<=2);
  await body.evaluate(e=>e.scrollTop=16);
  await pin.tap();
  assert.ok(Math.abs(await body.evaluate(e=>e.scrollTop)-16)<2);
  await panel.locator('[data-sc-close]').tap();
  assert.ok(await panel.isHidden());
  console.log('PASS short side panel controls, reading position and answer following');
}).catch(e=>{console.error(e);process.exitCode=1});
