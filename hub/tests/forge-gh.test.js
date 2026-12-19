'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const gh=require('../forge-gh');
const {forge}=require('../forge');
test('gh authentication, pagination and unambiguous writes',async()=>{
  let posted,cmd;
  const run=(exe,args,opts,cb)=>{
    cmd=args;
    assert.equal(exe,'gh');
    assert.equal(opts.windowsHide,true);
    cb(null,'HTTP/2.0 200 OK\r\nLink: <https://other.invalid>; rel="next"\r\n\r\n[1]','');
    return {stdin:{on(){},end(data){posted=data;}}};
  };
  const page={};
  assert.deepEqual(await gh('org/app','/pulls',null,page,run),[1]);
  assert.equal(page.more,true);
  assert.ok(cmd.includes('GET'));
  await gh('org/app','/pulls',{title:'draft'},null,run);
  assert.ok(cmd.includes('POST'));
  assert.equal(cmd.includes('draft'),false);
  assert.equal(JSON.parse(posted).title,'draft');
  let attempts=0;
  const fail=(exe,args,opt,cb)=>{
    attempts++;
    cb({code:'ENOENT'},'','private stderr');
    return {stdin:{on(){},end(){}}};
  };
  const site=forge('https://github.com/org/app',assert.fail,{},(...args)=>gh(...args,fail));
  await assert.rejects(site.call('/pulls',{title:'abc'}),/로그인/);
  assert.equal(attempts,1);
  assert.equal(await gh('org/app','/pulls',null,null,fail),undefined);
});
