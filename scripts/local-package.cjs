'use strict';
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function safe(root,name){
  if(!/^[\w. -]+(?:\/[\w. -]+)*$/.test(name)||name.split('/').some(s=>/^\.+$/.test(s)))throw Error('Invalid package name '+name);
  let file=root;
  for(const part of ['',...name.split('/')]){
    file=p.join(file,part);
    if(fs.lstatSync(file).isSymbolicLink())throw Error('Linked package path '+name);
  }
  return file;
}
function plan(root,repo,target){
  const launcher=safe(root,'agent-cli-hub.exe');
  const raw=fs.readFileSync(safe(root,'integrity.json'));
  if(!fs.readFileSync(launcher).includes(raw))throw Error('Installed manifest differs from launcher');
  const manifest=JSON.parse(raw);
  const changes=[];
  const web=target==='web'||target==='all',server=target==='server'||target==='all';
  for(const pair of manifest){
    const [name,bytes]=pair,old=Buffer.from(bytes).toString('hex');
    const file=safe(root,name);
    if(hash(file)!==old)throw Error('Damaged package: '+name);
    let source;
    if(['importer','all'].includes(target) && name==='runtime/hub-import.exe')source=safe(repo,'dist/native-target/local/hub-import.exe');
    if(server && name==='runtime/hub-server.exe')source=safe(repo,'dist/native-target/local/hub-server.exe');
    if(web && /^(hub\/public\/|hub\/plugins\/[^/]+\/ui\.js$)/.test(name)&&fs.existsSync(p.join(repo,name)))
      source=safe(repo,name);
    if(!source)continue;
    const next=hash(source);
    if(next===old)continue;
    if(manifest.some(([s])=>s===name+'.gz'))throw Error('Compressed asset requires full packaging: '+name);
    pair[1]=Array.from(Buffer.from(next,'hex'));
    changes.push({name,source,old,next});
  }
  return {changes,manifest:changes.length?Buffer.from(JSON.stringify(manifest)):raw,launcher};
}
module.exports={plan,hash,safe};
