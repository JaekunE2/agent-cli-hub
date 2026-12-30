'use strict';
const a=require('node:assert/strict'),{createHash}=require('node:crypto');
module.exports=async({host,key})=>{
  const api=async(body,status=200)=>{
    const res=await host.api('shared-library',{method:'POST',headers:{'x-token':key,
      'content-type':'application/json'},body:JSON.stringify(body)});
    const value=await res.json();
    a.equal(res.status,status,body.action+' '+String(value.error||''));
    return value;
  };
  const {binding,compile}=await api({action:'list'});
  a.equal(compile,true);
  const text='테스트 원문';
  const {id:raw}=await api({binding,action:'save',category:'raw',title:'기준',text});
  const sourceHash=createHash('sha256').update(text).digest('hex');
  const item={category:'concepts',title:'자료 · 기준',text:[
    '# 자료 · 기준','<!-- hub-wiki:start -->','근거 [[raw/기준]]','<!-- hub-wiki:end -->'].join('\n')};
  const request={action:'compile',binding,raw,sourceHash,items:[item]};
  await api({...request,sourceHash:'0'.repeat(64)},400);
  await api({...request,items:[item,{...item,title:'../거부'}]},400);
  a.equal((await api({action:'list'})).pages.length,1);
  a.equal((await api(request)).count,1);
  const {pages}=await api({action:'list'});
  const note=pages.find(p=>p.id==='concepts/자료 · 기준.md');
  a.ok(note.text.includes(':'+sourceHash+' -->'));
  const edit={...item,id:note.id,revision:note.revision,text:item.text.replace('근거','개정 근거')};
  a.equal((await api({...request,items:[edit]})).count,1);
  await api({...request,items:[edit]},400);
  const jobs={action:'jobs',binding};
  a.deepEqual((await api(jobs)).jobs,[]);
  await api({...jobs,mode:'enqueue',agent:'codex',sources:[{id:raw,hash:'old'}]},400);
  await api({...jobs,mode:'enqueue',agent:'unknown',sources:[{id:raw,hash:sourceHash}]},400);
  a.deepEqual((await api(jobs)).jobs,[]);
};
