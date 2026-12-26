'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {quickApprovalId} = require('../terminal-approval');
const {createSessionRoutes} = require('../routes-sessions');
const {PTY_KEYS} = require('../immediate-send');

const prompt = 'Would you like to run the following command?\n  $ npm test\n› 1. Yes, proceed\n  2. No\nPress enter to confirm or esc to cancel';

test('quick approval requires an explicit one-off selection and an unambiguous footer',()=>{
  const t={};
  for (const screen of ['Allow this command? [y/N]',prompt.replace('Yes, proceed','Allow always'),
    prompt.replace('Yes, proceed','No, deny'),prompt.replace('esc to cancel','press q'),
    prompt.replace('  2.','❯ 2.'),prompt+'\n›']) assert.equal(quickApprovalId(t,screen),undefined);
  const id=quickApprovalId(t,prompt,'chat');
  assert.ok(id);
  assert.equal(quickApprovalId(t,prompt,'chat'),id);
  assert.notEqual(quickApprovalId(t,prompt,'other'),id);
  assert.ok(quickApprovalId(t,prompt.replace('Yes, proceed','Allow once')));
});

for(const mode of ['stale','other-input','duplicate','cancel']) {
  test('quick approval rechecks the live screen and is single use · '+mode,async()=>{
    let screen=prompt;
    const inputs=[];
    const term={id:'7',startedAt:300,exited:null,meta:{sessionId:'first'},proc:{async write(data,ready){
      if(mode==='stale')screen=screen.replace('npm test','other');
      if(mode==='other-input')term._interactiveInputSeq++;
      if(ready()){
        inputs.push(data);
        return {ok:true};
      }
    }}};
    const hub={config:{},PTY_KEYS,terms:new Map([['7',term]]),stripAnsi:s=>s,readTerm:()=>screen.split('\n')};
    const handle=createSessionRoutes(hub).handleSessionRoutes;
    const expectedApprovalId=quickApprovalId(term,prompt,'first');
    const key=mode==='cancel'?'esc':'enter';
    const request=async()=>{
      let result;
      const url=new URL('http://localhost/api/term/send');
      await handle(url.pathname,url,{method:'POST'},{},async()=>({id:'7',expectedApprovalId,keys:[key]}),
        (_,status,payload)=>result={status,...payload},()=>true);
      return result;
    };
    const replies=await Promise.all([request(),request()]);
    const accepted=mode==='duplicate'||mode==='cancel';
    assert.deepEqual(inputs,accepted?[PTY_KEYS[key]]:[]);
    assert.equal(replies.filter(r=>r.ok).length,Number(accepted));
    for(const r of replies.filter(r=>!r.ok))
      assert.deepEqual([r.status,r.code,r.delivery],[409,'APPROVAL_CHANGED','not-sent']);
    assert.equal(quickApprovalId(term,prompt,'first'),undefined);
  });
}
