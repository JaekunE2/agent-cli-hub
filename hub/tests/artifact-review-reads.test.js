'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {test}=require('node:test');
const {createArtifactReviews}=require('../artifact-reviews');
test('한 코멘트 조회와 상태 변경은 다른 이력 파일을 읽지 않는다',async t=>{
  const temp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(temp,'review-read-'));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(dir)),temp);
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const file=path.join(dir,'a.html');
  fs.writeFileSync(file,'before');
  const handle=createArtifactReviews(path.join(dir,'reviews'),{
    list:async()=>[{path:file,kind:'html'}],
    serve:(_req,_res,src)=>fs.readFileSync(src,'utf8')
  });
  const call=(body,id,version)=>{
    const url=new URL('http://localhost/api/artifact-reviews');
    url.search=new URLSearchParams({session:'a',path:file,...(id&&{id}),...(version&&{version})});
    return handle(url,{method:body?'POST':'GET'},null,async()=>body,(status,data)=>({status,...data}));
  };
  const create={operation:'create',comment:'글자',message:'제목 변경'};
  const ids=[];
  for(let i=0;i<24;i++) ids.push((await call(create)).review.id);
  let reads=0;
  const read=fs.readFileSync;
  t.mock.method(fs,'readFileSync',function(name,...args){
    if(path.basename(name)==='review.json')reads++;
    return read(name,...args);
  });
  assert.equal(await call(null,ids[1],'before'),'before');
  const before=reads; reads=0;
  assert.equal((await call({operation:'sent'},ids[0])).status,200);
  const sent=reads; reads=0;
  assert.equal((await call(create)).status,201);
  console.log({before,sent,create:reads});
  assert.deepEqual([before,sent,reads],[1,1,0]);
  assert.equal((await call({operation:'sent'},ids[0])).status,200);
  assert.equal((await call({operation:'discard'},ids[0])).status,409);
  for(const [i,operation] of ['discard','uncertain'].entries()){
    const id=ids[i+1];
    assert.equal((await call({operation},id)).status,200);
    assert.equal((await call({operation},id)).status,200);
    assert.equal((await call({operation:'sent'},id)).status,409);
  }
  assert.equal((await call(null,'../invalid','before')).status,404);
  assert.equal((await call({...create,parentId:ids[0]})).status,400);
  assert.equal((await call()).items.length,25);
});
