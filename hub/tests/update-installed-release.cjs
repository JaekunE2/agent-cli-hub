'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sha=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const candidate=process.env.HUB_WORKPLAN_CANDIDATE,setupName='Agent-CLI-Hub-Setup.exe';
function mock(){
  const name='Agent-CLI-Hub-Update-9.2.0.zip',buffer=Buffer.alloc(22);
  buffer.set([80,75,5,6]);
  const b=Buffer.from('mock installer'),setup={name:setupName,hash:sha(b),size:b.length,
    file:{name:setupName,buffer:b,mimeType:'application/octet-stream'}};
  return {setup,version:'9.2.0',file:{name,buffer,mimeType:'application/zip'},name,hash:sha(buffer),size:buffer.length};
}
function archive(){
  const root=path.resolve(candidate);
  a.equal(path.dirname(root),path.resolve('dist'));
  a.match(path.basename(root),/^candidate-[a-f0-9]{32}$/);
  const read=n=>{
    const p=path.join(root,n);
    a.equal(fs.realpathSync.native(p),p);a.ok(fs.lstatSync(p).isFile());
    return fs.readFileSync(p);
  };
  const {version,archive:name,archiveSha256:hash}=JSON.parse(read('update-manifest.json'));
  a.match(version,/^\d+\.\d+\.\d+$/);a.equal(name,'Agent-CLI-Hub-Update-'+version+'.zip');
  const data=read(name);
  a.equal(sha(data),hash);
  const b=read(setupName),digest=read(setupName+'.sha256').toString().split(/\s+/)[0];
  a.equal(sha(b),digest);
  const setup={name:setupName,hash:digest,size:b.length,file:path.join(root,setupName)};
  return {setup,version,file:path.join(root,name),name,hash,size:data.length};
}
module.exports=async function check(body){
  const data=candidate?archive():mock(),{name,size,hash,version}=data;
  const seen=[];
  const api=require('node:http').createServer((req,res)=>{
    seen.push(req.url);
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({tag_name:'v'+version,body:'Fixture notes',assets:[
      {name,state:'uploaded',size,digest:'sha256:'+hash},
      {name:setupName,state:'uploaded',size:data.setup.size,digest:'sha256:'+data.setup.hash},
      {name:'update-manifest.json',state:'uploaded'}
    ]}));
  });
  await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve));
  process.env.HUB_UPDATE_API_BASE='http://127.0.0.1:'+api.address().port;
  delete process.env.HUB_UPDATE_REPO;
  try{await body(data,seen)}
  finally{api.close()}
};
