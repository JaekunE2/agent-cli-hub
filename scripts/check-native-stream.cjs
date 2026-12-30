'use strict';
const assert=require('node:assert/strict');
require('./native-viewer-fixture.cjs')(async({cwd,api,until,open,wait,hub})=>{
  const id='answer';
  const code=String.raw`
  process.stdin.setRawMode(true);
  process.stdin.on('data',b=>{
    if(b.toString()==='next'){
      process.stdout.write('하세요');
      setTimeout(()=>process.stdout.write('!'),750);
    }
    if(b.toString()==='tool')process.stdout.write('\r\n• Ran git status\r\n  └ private');
    if(b.toString()==='end')process.exit(0);
  });
  process.stdout.write('\x1b[2J\x1b[H• 안녕😀');
  setTimeout(()=>process.exit(4),13000);
  `;
  const t=await api('/spawn',{id,cmd:process.execPath,args:['-e',code],cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    meta:{agent:'codex',sessionId:'stream-test'}});
  const send=data=>api('/write',{id,data});
  try{
    await until(async()=> (await api('/buf?id=answer')).buf.includes('안녕'));
    const read=params=>hub('term/read?id=answer&lines=3&input=1&'+params);
    const first=await (await read('expectedStartedAt='+t.startedAt+'&expectedSessionId=stream-test')).json();
    assert(first.ok&&first.answerStream);
    assert.equal(first.lines.at(-1),'• 안녕😀');
    assert.deepEqual(first.lines,first.inputLines);
    assert.equal((await read('expectedStartedAt=0')).status,409);
    assert.equal((await read('expectedSessionId=wrong')).status,409);
    assert.equal((await hub('term/read?id=missing')).status,404);
    const stale=await open(t,{preview:1,text:1,pid:t.pid+1});
    assert.equal((await stale.closed)[0],4009);
    const p=await open(t,{preview:1,text:1,pid:t.pid});
    const a=await open(t,{preview:1,answer:1,delta:1});
    await until(()=>a.frames.some(m=>m.text==='안녕😀'));
    assert(p.frames[0].type==='preview'&&p.frames[0].text.includes('안녕'));
    await wait(250);
    assert.equal(a.frames.length,1);
    await send('next');
    await until(()=>a.frames.some(m=>m.text==='안녕😀하세요'));
    await until(()=>a.frames.some(m=>m.delta==='!'));
    assert.equal(a.frames.at(-1).offset,'안녕😀하세요'.length);
    const next=await (await read('')).json();
    assert.equal(next.lines.at(-1),'• 안녕😀하세요!');
    assert.deepEqual((await (await read('')).json()).lines,next.lines);
    await send('tool');
    await until(()=>p.frames.some(m=>m.text.includes('private')));
    await until(()=>a.frames.at(-1).text==='');
    assert(a.frames.every(m=>m.type==='answer'&&!JSON.stringify(m).includes('private')));
    console.log('Native answer, preview, PID checks, tool filtering and coalescing OK');
  }finally{await send('end')}
});
