'use strict';
const a=require('node:assert/strict');
require('./terminal-viewer-fixture')(390,async({page,wire,raw,read,write,output,until})=>{
  const tab=name=>page.locator('#bar [data-dock-toggle='+name+']').click();
  wire.report=true; // ConPTY answers cursor queries itself. Exercise the viewer's replay guard too.
  await tab('chat');
  await until(()=>wire.hidden);
  const initial=wire.frames.length;
  write(Array.from({length:500},(_,i)=>'\rupdate '+i).join('')+'\r\n\x1b[6nrestored');
  await until(async()=>(await output()).includes('restored'));
  a.equal(wire.frames.length,initial);
  await tab('term');
  await page.locator('#termwrap .xterm-rows').filter({hasText:'restored'}).waitFor();
  a.equal(wire.frames.length,initial+1);
  a.equal(wire.frames.at(-1).replay,true);
  await page.waitForTimeout(230);
  a.deepEqual(wire.input,[]);
  wire.inject('\r\n\x1b[6n');
  await until(()=>wire.input.length);
  a.match(wire.input[0],/^\x1b\[\d+;\d+R$/);
  await raw.press('z');
  await until(()=>read('keys').includes('z'));
  a.deepEqual(wire.input.slice(1).filter(s=>!/^\x1b\[[IO]$/.test(s)),['z']);
  console.log('PASS hidden Rust output, single replay, live reports and real keys');
}).catch(e=>{console.error(e);process.exitCode=1});
