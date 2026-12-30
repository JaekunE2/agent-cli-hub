'use strict';
// Browser bundles for development and distribution. No Node process is needed by the native server.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const build=require('../hub/office/build.cjs');
const folder='node_modules/.office-editors/bundles';
const formats='sheet docx pptx hwp mmd pdf wiki-pdf data database archive convert'.split(' ');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
async function prepare(root,destination=folder){
  let dir=root;
  for(const n of destination.split('/')){
    dir=path.join(dir,n);
    if(!fs.existsSync(dir))fs.mkdirSync(dir);
    if(!fs.lstatSync(dir).isDirectory())throw Error('Unsafe browser asset directory');
  }
  const manifest={};
  const put=(data,ext)=>{
    const key=hash(data),file=path.join(dir,key+ext);
    try{fs.writeFileSync(file,data,{flag:'wx'})}catch(e){
      if(e.code!=='EEXIST'||!fs.lstatSync(file).isFile()||hash(fs.readFileSync(file))!==key)throw e;
    }
    return key;
  };
  for(const kind of formats){
    const body=await build(kind,{fresh:true});
    const gzip=require('node:zlib').gzipSync(body,{level:4});
    manifest[kind]={raw:put(body,'.js'),gzip:put(gzip,'.js.gz')};
    console.log(kind,body.length);
  }
  const tmp=path.join(dir,crypto.randomUUID()+'.tmp');
  fs.writeFileSync(tmp,JSON.stringify(manifest),{flag:'wx'});
  try{fs.renameSync(tmp,path.join(dir,'v2.json'))}finally{fs.rmSync(tmp,{force:true})}
  return manifest;
}
module.exports={folder,formats,prepare,hash};
if(require.main===module)prepare(path.resolve(__dirname,'../hub')).catch(e=>{console.error(e.message);process.exitCode=1});
