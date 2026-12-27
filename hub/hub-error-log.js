'use strict';
const fs = require('node:fs');
const { createHash } = require('node:crypto');

// Keep the append handle inherited from the launcher valid on Windows.
function rotate(file, limit = 8 * 1024 * 1024) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size < limit) return;
    const next=file+'.'+process.pid+'.next.log';
    fs.copyFileSync(file, next, fs.constants.COPYFILE_EXCL);
    fs.renameSync(next, file+'.previous.log');
    if (fs.statSync(file).size === stat.size) fs.truncateSync(file);
  } catch {} // A locked file must never prevent startup.
}

module.exports = function errorLog(file, now = Date.now) {
  const groups = new Map();
  let last, nextCheck = 0;
  function check() {
    if (now() < nextCheck) return;
    nextCheck = now() + 60000;
    rotate(file);
  }
  function write(text) {
    check();
    try { fs.appendFileSync(file,text+'\n'); } catch {}
  }
  function flush(all = false) {
    for (const [key,item] of groups) {
      if (!all && now()-item.first < 60000) continue;
      if (item.count>1) write('['+new Date(item.at).toISOString()+'] [repeat] '+item.tag+
        ' id='+key+' count='+item.count+' first='+new Date(item.first).toISOString());
      groups.delete(key);
    }
    check();
  }
  function report(tag, error) {
    let raw;
    try { raw=String(error?.stack || error?.message || error); }
    catch { raw='[unprintable error]'; }
    const text = raw.slice(0,8192)
      .replace(/(\b(?:t|token|key|api_key|password|x-token)\s*[=:]\s*|Bearer\s+)\S+/gi,'$1[hidden]');
    const id = createHash('sha256').update(tag+'\n'+text).digest('hex').slice(0,16);
    const item = groups.get(id);
    if (item && now()-item.first<60000) {
      item.count++;
      item.at=now();
      last=item;
      return false;
    }
    if (item) flush();
    if (groups.size>=128) {
      flush();
      if(groups.size>=128) {
        const overflow=groups.get('other') || {tag:'other',first:now(),count:0};
        overflow.at=now();
        overflow.count++;
        groups.set('other',overflow);
        return false;
      }
    }
    const code=/^(?:EADDRINUSE|ENOBUFS|EMFILE|ENFILE|ENOSPC|ENOMEM|EACCES|EPERM|ERR_STREAM_WRITE_AFTER_END)$/.test(error?.code) ? error.code : undefined;
    last={tag,code,first:now(),at:now(),count:1};
    groups.set(id,last);
    write('['+new Date(last.first).toISOString()+'] ['+tag+'] id='+id+' '+text);
    return true;
  }
  return {report,flush,write,latest:()=>last && {...last}};
};
module.exports.rotate=rotate;
