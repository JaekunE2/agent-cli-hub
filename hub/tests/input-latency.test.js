'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {submitPrompt}=require('../prompt-submission');
const {createTermManager}=require('../term-manager');

test('a verified short paste is submitted quickly, but changed text is never submitted', async()=>{
  const run=async change=>{
    const writes=[],delays=[];
    let screen='› Ask Codex to do anything';
    const job=submitPrompt({
      text:'hello',paste:'\x1b[200~hello\x1b[201~',pasteMarker:'codex',
      read:()=>({screen}),guard:()=>{},started:()=>true,
      sleep:async ms=>{delays.push(ms);if(change)screen='› different';},
      waitFor:async check=>check(),
      write:async s=>{writes.push(s);screen=s==='\r'?'Esc to interrupt':'› hello';},
    });
    if(change)await assert.rejects(job);
    else await job;
    assert.deepEqual(delays,[75]);
    assert.equal(writes.includes('\r'),!change);
  };
  await run(false);
  await run(true);
});

test('a pending input timestamp cannot stall ordered terminal writes',async t=>{
  const hub=createTermManager({baseDir:require('node:os').tmpdir(),port:7777});
  const term={id:'7',meta:{},exited:null};
  hub.terms.set(term.id,term);
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const calls=[];
  t.mock.method(global,'fetch',async (url,opts)=>{
    const path=new URL(url).pathname;
    calls.push(path==='/write'?JSON.parse(opts.body).data:path);
    if(path==='/meta')await pending;
    return {json:async()=>({ok:true})};
  });
  hub.touchUserInput(term);
  const writes=['first','second'].map(data=>hub.ptyPost(term.id,'/write',{data}));
  await new Promise(resolve=>setImmediate(resolve));
  release();
  assert.deepEqual(calls,['/meta','first','second']);
  await Promise.all(writes);
  hub.terms.delete(term.id);
});
