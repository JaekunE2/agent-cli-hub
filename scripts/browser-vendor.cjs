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
async function stage(root){
  const dir=path.join(root,'hub','vendor');
  fs.mkdirSync(dir,{recursive:true});
  const modules=fs.realpathSync.native('hub/node_modules');
  for(const [name,src] of Object.entries(sources)){
    const file=path.resolve(modules,src);
    if(!/^[\w.-]+\.(js|css)$/.test(name)||!file.startsWith(modules+path.sep)
      ||fs.realpathSync.native(file)!==file||!fs.lstatSync(file).isFile()||!fs.statSync(file).size)
      throw Error('Invalid vendor file '+name);
    fs.copyFileSync(file,path.join(dir,name),fs.constants.COPYFILE_EXCL);
  }
  await require('./native-office-assets.cjs').prepare(path.join(root,'hub'),'vendor/office');
}
module.exports={names,allowed,verify,stage};
