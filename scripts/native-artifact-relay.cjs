'use strict';
const a=require('node:assert/strict');
module.exports=async({get,sid,file,id})=>{
  const request=async(op,q,status=200,b)=>{
    const url='/api/'+op+'?'+new URLSearchParams({session:sid,...q});
    const r=await get(url,{},b?'POST':'GET','full',b?Buffer.from(JSON.stringify(b)).toString('base64'):'');
    a.equal(r.status,status,op);
    const raw=r.body.toString();
    a(!raw.includes(file)&&!raw.includes(JSON.stringify(file).slice(1,-1)));
    return raw;
  };
  const [{path}]=JSON.parse(await request('artifacts')).items;
  a.match(path,/^hub-file\/[a-f0-9]{32}\/작업.html$/);
  a.equal(await request('artifact-file',{path}),'<h1>변경</h1>');
  const preview=await request('artifact-file',{path,hub_menu:1});
  a.ok(preview.startsWith('<h1>변경</h1>'));
  a.match(preview,/data-hub-review-element/);
  a.equal(await request('artifact-file',{path,dl:1,hub_menu:1}),'<h1>변경</h1>');
  const list=JSON.parse(await request('artifact-reviews',{path})).items;
  a(list.some(r=>r.id===id&&r.state==='done'&&r.message==null));
  a.match(await request('artifact-reviews',{id,path,version:'before'}),/원본/);
  a.equal((await get('/api/artifacts?session='+sid)).status,403);
  await request('artifact-file',{path:file},403);
  await request('artifact-file',{session:'else',path},403);
  await request('artifacts/hide',{},200,{session:sid,path});
  a.equal(JSON.parse(await request('artifacts')).items.length,0);
};
