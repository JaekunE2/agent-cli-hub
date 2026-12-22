'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {note,check,ensure}=require('./memory-files');
module.exports=async function copy(from,to,project){
  if(!from||from===to||!await check(from,true))return 0;
  let count=0;
  const pending=[];
  for(const name of project?[project]:await fs.readdir(from)){
    if(!/^[\p{L}\p{N}_-]+-[a-f0-9]{16}$/u.test(name))continue;
    const src=path.join(from,name),dest=path.join(to,name);
    if(!await check(src,true))continue;
    const names=await fs.readdir(src);
    if(await check(dest,true))for(const id of await fs.readdir(dest)){
      if((id==='.auto-on'||/^\.session-[a-f0-9]{16}$/.test(id))&&!names.includes(id))
        throw Error('Conflicting destination settings');
    }
    for(const id of names){
      if(!note.test(id)&&!/^(\.auto-on|\.session-[a-f0-9]{16})$/.test(id))continue;
      const a=path.join(src,id),b=path.join(dest,id);
      if(!await check(a))throw Error('Missing source');
      if(!await check(b))pending.push({a,b,dest});
      else if(!(await fs.readFile(a)).equals(await fs.readFile(b)))
        throw Error('Memory conflict');
      if(note.test(id))count++;
    }
  }
  for(const {a,b,dest} of pending){
    await ensure(dest);
    if(!await check(a))throw Error('Missing source');
    await fs.copyFile(a,b,fs.constants.COPYFILE_EXCL);
    if(!await check(b)||!(await fs.readFile(a)).equals(await fs.readFile(b)))
      throw Error('Copy verification failed');
  }
  return count;
};
