'use strict';
const assert=require('node:assert/strict');
require('./code-nav-fixture')(async({p,ta,fits,calls})=>{
  const content='header\n'+'가\tbc'.repeat(60)+'Z'+'x'.repeat(120)+'\n끝';
  await ta.fill(content);
  await ta.evaluate(el=>el.scrollLeft=0);
  const verify=async expected=>{
    const [char,x,overlay]=await ta.evaluate(async el=>{
      await new Promise(requestAnimationFrame);
      return [el.value.slice(el.selectionStart,el.selectionEnd),el.scrollLeft,
        el.parentNode.querySelector('.cw-highlight').scrollLeft];
    });
    assert.equal(char,expected);
    if(expected==='Z')assert.ok(x>1000);
    else assert.equal(x,0);
    assert.ok(Math.abs(overlay-x)<2);
    assert.equal(await ta.inputValue(),content);
    assert.ok(await fits());
  };
  await p.click('[data-cw-nav-btn]');
  await p.click('[data-cw-debug]');
  await p.locator('[data-cw-trace] textarea').fill('main.js:2:241\nmain.js:2:1');
  await p.locator('[data-cw-frames] button').first().click();
  await verify('Z');
  await ta.press('F8');
  await verify('가');
  await ta.press('Control+g');
  const goto=p.locator('[data-cw-goto]');
  await goto.fill('2:0');
  await goto.press('Enter');
  assert.ok(await goto.isVisible());
  await goto.fill('2:241');
  await goto.press('Enter');
  await verify('Z');
  await ta.press('Control+f');
  const query=p.locator('[data-cw-find-query]');
  for(const letter of ['가','Z']){
    await query.fill(letter);
    await query.press('Enter');
    await verify(letter);
  }
  assert.equal(calls.filter(x=>x.api==='file').length,1);
}).catch(e=>{console.error(e);process.exitCode=1});
