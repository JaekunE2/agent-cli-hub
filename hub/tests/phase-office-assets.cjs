'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

module.exports=function officeAssets(dir,...kinds){
  const folder=path.join(dir,'vendor/office');
  const staged=process.env.HUB_NATIVE_DEV==='0'&&process.env.HUB_STAGED_CHECK;
  const source=staged?folder:'hub/vendor/office';
  const index=JSON.parse(fs.readFileSync(path.join(source,'v2.json')));
  const names=kinds.map(k=>{
    a.match(index[k].gzip,/^[a-f0-9]{64}$/);
    return index[k].gzip+'.js.gz';
  });
  if(!staged)fs.mkdirSync(folder);
  for(const name of ['v2.json',...new Set(names)]){
    const file=path.join(folder,name);
    if(!staged)fs.copyFileSync(path.join(source,name),file,fs.constants.COPYFILE_EXCL);
    a.ok(fs.lstatSync(file).isFile(),name);
  }
};
