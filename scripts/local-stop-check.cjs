const assert = require('node:assert/strict');
module.exports = async page => {
  const results = await page.evaluate(async () => {
    const btn = document.createElement('button');
    let release, sends=0, reads=0, errors=0;
    const stop=chatStopControl(()=>true,async()=>{reads++;},()=>errors++);
    const submit=()=>{ sends++; return new Promise(resolve=>{release=resolve;}); };
    const waiting=stop.send('test',btn,submit);
    const sent=btn.disabled && btn.textContent==='중단 요청 중…';
    await stop.send('test',btn,submit);
    release();
    await waiting;
    const pending=btn.disabled && stop.observe('test',false,false)==='중단 확인 중…';
    await new Promise(resolve=>setTimeout(resolve,100));
    stop.paint(btn,stop.observe('test',true,true));
    const cleared=!btn.disabled;
    await stop.send('test',btn,()=>Promise.reject(Error('test')));
    return [sent,sends,pending,reads>0,cleared,errors,!btn.disabled];
  });
  assert.deepEqual(results,[true,1,true,true,true,1,true]);
  assert.deepEqual(await page.evaluate(()=>[
    interruptedTerm({lastInputAt:10,turnStoppedAt:12}),
    interruptedTerm({lastInputAt:14,turnStoppedAt:12}),
    interruptedTerm({lastInputAt:10,turnAborted:true,turnEndedAt:11})
  ]),['stopped','','stopped']);
  console.log('stop: immediate, single submission, confirmed, new turn, failed ok');
};