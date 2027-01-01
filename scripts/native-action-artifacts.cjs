'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({h,key,sid,cwd})=>{
  const headers={'x-token':key};
  const api=async(route,status=200,options={})=>{
    const r=await h.api(route,{...options,headers:{...headers,...options.headers}});
    a.equal(r.status,status,route.split('?')[0]);return r;
  };
  const list=async()=> (await api('artifacts?session='+sid+'&details=1')).json();
  const call=async(action,file,status=200,extra={})=>(await api('artifacts/'+action,status,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:sid,path:file,...extra})
  })).json();
  const {items}=await list();
  a.equal(items.length,1);
  const row=items[0];
  a.equal(row.name,'new.html');a.equal(row.kind,'html');a.equal(row.main,true);
  const expected=require('node:crypto').createHash('sha256').update(JSON.stringify([sid,row.path,row.addedAt])).digest('hex');
  a.equal(row.pinId,expected.slice(0,32));
  const get='artifact-file?session='+sid+'&path='+encodeURIComponent(row.path);
  await api(get.replace(sid,'other'),403);
  await api(get,403,{headers:{'x-real-ip':'192.0.2.1'}});
  const res=await api(get);
  a.match(res.headers.get('content-security-policy'),/sandbox/);
  a.equal((await res.text()).trim(),'ok');
  const part=await api(get,206,{headers:{range:'bytes=0-1'}});
  a.equal(await part.text(),'ok');
  const slice=await api(get+'&hub_menu=1',206,{headers:{range:'bytes=0-1'}});
  a.doesNotMatch(slice.headers.get('content-security-policy'),/allow-scripts/);
  a.equal(await slice.text(),'ok');
  await api(get,416,{headers:{range:'bytes=9999-'}});
  await call('check',path.join(cwd,'.env'),403);
  const temp=path.join(cwd,'first.md'),next=path.join(cwd,'second.md');
  fs.writeFileSync(temp,'first');fs.writeFileSync(next,'second');
  const pin=await call('add',temp);
  await call('add',next,409,{replacePin:pin.pinId});
  fs.rmSync(temp);
  a.equal((await list()).missing[0].pinId,pin.pinId);
  await call('add',next,200,{replacePin:pin.pinId});
  await call('hide',next);
  a.ok(fs.existsSync(next));
  await api('artifact-file?session='+sid+'&path='+encodeURIComponent(next),403);
  a.equal((await list()).items.length,1);
  console.log('PASS session-bound pins, preview, range, replacement and non-destructive hide');
};
