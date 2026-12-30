'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sources=require('./browser-vendor.json');
const names=Object.keys(sources).map(n=>'hub/vendor/'+n);
const bundle=/^hub\/vendor\/office\/([0-9a-f]{64})\.js(?:\.gz)?$/;
function allowed(name){
  return names.includes(name)||bundle.test(name);
}
function verify(file,name){
  const key=bundle.exec(name)?.[1];
  if(key&&crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==key)
    throw Error('Invalid Office bundle '+name);
}
async function stage(root,dev=false){
  const dir=path.join(root,'hub','vendor');
  fs.mkdirSync(dir,{recursive:true});
  if(fs.realpathSync.native(dir)!==dir)throw Error('Unsafe vendor directory');
  const modules=fs.realpathSync.native('hub/node_modules');
  for(const [name,src] of Object.entries(sources)){
    const file=path.resolve(modules,src);
    if(!/^[\w.-]+\.(js|css)$/.test(name)||!file.startsWith(modules+path.sep)
      ||fs.realpathSync.native(file)!==file||!fs.lstatSync(file).isFile()||!fs.statSync(file).size)
      throw Error('Invalid vendor file '+name);
    const target=path.join(dir,name);
    if(!dev)fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL);
    else{
      const tmp=target+'.'+crypto.randomUUID()+'.tmp';
      try{
        fs.copyFileSync(file,tmp,fs.constants.COPYFILE_EXCL);
        fs.renameSync(tmp,target);
      }finally{fs.rmSync(tmp,{force:true})}
    }
  }
  const manifest=await require('./native-office-assets.cjs').prepare(path.join(root,'hub'),'vendor/office');
  if(dev){
    const office=path.join(dir,'office');
    const keep=new Set(Object.values(manifest).flatMap(v=>[v.raw+'.js',v.gzip+'.js.gz']));
    for(const name of fs.readdirSync(office)){
      const file=path.join(office,name);
      const key=bundle.exec('hub/vendor/office/'+name)?.[1];
      if(key&&!keep.has(name)&&fs.lstatSync(file).isFile()&&
          crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')===key)
        fs.unlinkSync(file);
    }
  }
}
if(require.main===module){
  process.chdir(path.resolve(__dirname,'..'));
  stage(process.cwd(),true).catch(e=>{console.error(e.message);process.exitCode=1});
}
module.exports={names,allowed,verify,stage};
