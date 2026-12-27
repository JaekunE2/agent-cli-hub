'use strict';
const fs=require('node:fs');
const path=require('node:path');
const start=Date.now()-process.uptime()*1000;
const version=()=>fs.readFileSync(path.join(__dirname,'..','VERSION'),'utf8').trim();
const running=version();

module.exports=function smartHealth(hub,url) {
  const disk=version(), root=__dirname+path.sep;
  const changed=Object.keys(require.cache).filter(f=>f.startsWith(root) && !f.includes(path.sep+'node_modules'+path.sep) &&
    f.endsWith('.js') && (fs.statSync(f,{throwIfNoEntry:false})?.mtimeMs ?? Infinity)>start);
  const t=hub.terms?.get(url.searchParams.get('term'));
  const relay=hub.chbookRelay;
  let external=null;
  const route=url.searchParams.get('route');
  if (route) {
    const expected=relay?.getFixedUrlSync?.();
    external=!!expected && route===expected;
  }
  return {ok:true,running,disk,startedAt:start,changed:changed.length,
    restart:running!==disk || changed.length>0,
    relay:relay?.isConnected?.() ?? null,external,
    terminal:t && t.startedAt===Number(url.searchParams.get('startedAt')) ?
      (t.exited==null?'alive':'exited') : null};
};
