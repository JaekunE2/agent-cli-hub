'use strict';
const fs=require('node:fs'),p=require('node:path');
const {hash,safe,newAsset}=require('./local-package.cjs');
module.exports=function swap(root,changes,verify){
  const folder=fs.mkdtempSync(p.join(root,'.hub-update-'));
  const completed=[];
  const paths=changes.map(({name,source,old,next},i)=>({
    file:old===null?newAsset(root,name):safe(root,name),name,source,old,next,
    copy:p.join(folder,i+'.new'),backup:p.join(folder,i+'.old')
  }));
  try{
    for(const f of paths){
      fs.copyFileSync(f.source,f.copy,fs.constants.COPYFILE_EXCL);
      if(hash(f.copy)!==f.next)throw Error('Build changed: '+f.name);
    }
    fs.writeFileSync(p.join(folder,'files.json'),JSON.stringify(changes.map(({name,old,next})=>({name,old,next}))));
    for(const f of paths){
      if(f.old===null){
        fs.copyFileSync(f.copy,f.file,fs.constants.COPYFILE_EXCL);
        completed.push(f);
        continue;
      }
      if(hash(safe(root,f.name))!==f.old)throw Error('Concurrent modification: '+f.name);
      if(f.name.endsWith('.exe'))fs.renameSync(f.file,f.backup);
      else fs.copyFileSync(f.file,f.backup,fs.constants.COPYFILE_EXCL);
      completed.push(f);
      fs.renameSync(f.copy,f.file);
    }
    verify();
    console.log('Verified replacements:',paths.length,'Backup:',folder);
  }catch(err){
    for(const f of completed.reverse()){
      if(fs.existsSync(f.file)){
        const value=hash(f.file);
        if(value===f.old)continue;
        if(value!==f.next)throw Error('Changed during rollback: '+f.name+' backup '+folder,{cause:err});
        if(f.old===null){fs.renameSync(f.file,f.backup);continue}
        fs.renameSync(f.file,f.copy);
      }
      if(f.old!==null)fs.renameSync(f.backup,f.file);
    }
    throw err;
  }
};
