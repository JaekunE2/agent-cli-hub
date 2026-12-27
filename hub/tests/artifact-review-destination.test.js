'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {test}=require('node:test');
const {createArtifactReviews}=require('../artifact-reviews');

test('코멘트를 저장하는 동안 터미널이 교체되면 다른 세션에 이력을 만들지 않는다',async t=>{
  const temp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(temp,'review-scope-'));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(dir)),temp);
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const file=path.join(dir,'page.html');
  fs.writeFileSync(file,'before');
  const term={id:'2',startedAt:10,sessionId:'first',exited:null};
  const terms=new Map([['2',term]]);
  let change;
  const messages=[];
  const reviews=createArtifactReviews(path.join(dir,'reviews'),{
    terms,termSessionId:t=>t.sessionId,
    index:{get:()=>({msgs:messages})},
    list:async()=>{change?.();return [{path:file,kind:'html'}]}
  });
  const call=(data,id)=>{
    const u=new URL('http://localhost/api/artifact-reviews');
    u.search=new URLSearchParams({session:'a',path:file,...(id&&{id})});
    return reviews(u,{method:data?'POST':'GET'},null,async()=>data,(status,result)=>({status,...result}));
  };
  const create={operation:'create',targetSid:'first',targetTerm:'2',expectedStartedAt:10,comment:'수정',message:'제목'};
  for(const edit of [{startedAt:20},{sessionId:'other'},{exited:0},{restoring:true}]){
    change=()=>terms.set('2',{...term,...edit});
    const failed=await call(create);
    assert.equal(failed.status,409);
    assert.equal(failed.delivery,'not-sent');
    assert.deepEqual((await call()).items,[]);
    terms.set('2',term);
  }
  change=null;
  term.sessionId='';
  const {review}=await call({...create,targetSid:''});
  assert.equal(review.targetStartedAt,10);
  await call({operation:'sent'},review.id);
  messages.push({role:'user',text:'Review-ID: '+review.id},{role:'assistant',text:'updated'});
  fs.writeFileSync(file,'after');
  term.sessionId='new';
  term.startedAt=20;
  assert.equal((await call()).items[0].state,'pending');
  term.startedAt=10;
  assert.equal((await call()).items[0].state,'ready');
});
