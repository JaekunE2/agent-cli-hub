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
const newAssets=['mini.html','mini.css','mini.js','mini-hub.js','mini-sync.js','mini-window.js',
    'memory-skills.js','memory-search.js','memory-sources.js','memory-transcripts.js','memory-day.js',
    'wiki-blocks.css','wiki-commands.js','wiki-events.js','wiki-images.js','wiki-insert.js','wiki-media.js','wiki-menu.js','wiki-move.js','wiki-render.js','wiki-widgets.js'];
const locale='hub/i18n/en.json',additions=[...newAssets.map(file=>'hub/public/'+file),locale];
function newAsset(root,name){
  if(!additions.includes(name))throw Error('Unexpected asset '+name);
  return p.join(safe(root,p.posix.dirname(name)),p.posix.basename(name));
}
function plan(root,repo,target){
  const launcher=safe(root,'agent-cli-hub.exe');
  const raw=fs.readFileSync(safe(root,'integrity.json'));
  if(!fs.readFileSync(launcher).includes(raw))throw Error('Installed manifest differs from launcher');
  const manifest=JSON.parse(raw);
  const installed=new Set(manifest.map(([name])=>name));
  function digest(name,next){
    if(installed.has(name+'.gz'))throw Error('Compressed asset requires full packaging: '+name);
    return [...Buffer.from(next,'hex')];
  }
  const changes=[];
  const web=target==='web'||target==='all',server=target==='server'||target==='all';
  for(const pair of manifest){
    const [name,bytes]=pair,old=Buffer.from(bytes).toString('hex');
    const file=safe(root,name);
    if(hash(file)!==old)throw Error('Damaged package: '+name);
    let source;
    if(['importer','all'].includes(target) && name==='runtime/hub-import.exe')source=safe(repo,'dist/native-target/local/hub-import.exe');
    if(server && name==='runtime/hub-server.exe')source=safe(repo,'dist/native-target/local/hub-server.exe');
    if(web && (additions.includes(name)||/^(hub\/public\/|hub\/plugins\/[^/]+\/ui\.js$)/.test(name)&&fs.existsSync(p.join(repo,name))))
      source=safe(repo,name);
    if(!source)continue;
    const next=hash(source);
    if(next===old)continue;
    pair[1]=digest(name,next);
    changes.push({name,source,old,next});
  }
  if(web)for(const name of additions){
    if(installed.has(name))continue;
    if(!server&&name!==locale)throw Error('New asset routes require node scripts/build-local.cjs all');
    if(fs.lstatSync(newAsset(root,name),{throwIfNoEntry:false}))throw Error('Unmanaged package asset: '+name);
    const source=safe(repo,name),next=hash(source);
    manifest.push([name,digest(name,next)]);
    changes.unshift({name,source,old:null,next});
  }
  return {changes,manifest:changes.length?Buffer.from(JSON.stringify(manifest)):raw,launcher};
}
module.exports={plan,hash,safe,newAssets,newAsset};
