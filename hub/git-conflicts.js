'use strict';
const path=require('node:path'), fs=require('node:fs');
const crypto=require('node:crypto');

module.exports=async function conflicts(git,root) {
  const [raw,dir]=await Promise.all([git('ls-files','-u','-z'),git('rev-parse','--absolute-git-dir')]);
  const rebase=['rebase-merge','rebase-apply'].some(name=>fs.existsSync(path.join(dir,name)));
  const files=new Map();
  for(const row of raw.split('\0')) {
    const m=/^(\d+) ([a-f0-9]+) ([123])\t([\s\S]+)$/.exec(row);
    if (!m) continue;
    const [,mode,oid,stage,name]=m;
    const item=files.get(name)||{name};
    if (mode.startsWith('100')) item[stage]=oid;
    files.set(name,item);
  }
  const conflicts=[];
  for (const file of files.values()) {
    const full=path.resolve(root,file.name);
    const item={name:file.name};
    if (full.startsWith(root+path.sep) && fs.existsSync(full) && fs.lstatSync(full).isFile() &&
        fs.statSync(full).size<4*1024*1024 && file[2] && file[3]) {
      const bytes=fs.readFileSync(full);
      item.version=crypto.createHash('sha256').update(file[2]+file[3]).update(bytes).digest('hex');
      item.markers=/^(<{7}|={7}|>{7})/m.test(bytes.toString());
    }
    conflicts.push(item);
  }
  return {rebase,conflicts};
};
