'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {exclude}=require('./git-internal-paths');

// Porcelain v2 includes the HEAD and index object IDs, including staged edits
// that leave both the path and status unchanged.
async function reviewStamp(root,git,includeFiles=true) {
  const raw=await git(root,['status','--porcelain=v2','--branch','-z','--no-renames',
    '--untracked-files=all','--','.',exclude],{env:{GIT_OPTIONAL_LOCKS:'0'}});
  const staged=createHash('sha256'), all=createHash('sha256').update(raw);
  const files=[];
  for (const line of raw.split('\0')) {
    if (!line) continue;
    if (line.startsWith('# ')) { staged.update(line+'\0'); continue; }
    if (line.startsWith('? ')) { files.push(line.slice(2)); continue; }
    if (!line.startsWith('1 ')) return {};
    const parts=line.split(' ');
    if(parts[1][0]!=='.') staged.update(JSON.stringify([parts[1][0],parts[4],parts[7],parts.slice(8)]));
    if(!['.','D'].includes(parts[1][1]))files.push(parts.slice(8).join(' '));
  }
  const result={staged:staged.digest('hex')};
  if(!includeFiles || files.length>512)return result;
  // Large changes must be explicitly staged. Never hash ignored directories.
  let remaining=64*1024*1024;
  try {
    for(const file of files){
      const full=path.join(root,file);
      const st=await fs.promises.lstat(full);
      if(!st.isFile() || (remaining-=st.size)<0)return result;
      all.update(JSON.stringify([file,st.size,st.mode]));
      for await(const chunk of fs.createReadStream(full))all.update(chunk);
    }
    result.all=all.digest('hex');
  } catch { /* An unreadable or moving file cannot be committed implicitly. */ }
  return result;
}
module.exports=reviewStamp;
