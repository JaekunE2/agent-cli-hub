'use strict';
const fs = require('node:fs');
const { createHash } = require('node:crypto');

function pinId(session,pin) {
  return createHash('sha256').update(JSON.stringify([session,pin.path,pin.addedAt])).digest('hex').slice(0,32);
}
function visible(entry,pin) {
  return !!pin.path && !/[\\/]\.(?:claude|codex)[\\/]|[\\/]data[\\/]project-prompts[\\/]/i.test(pin.path)
    && !entry.hidden?.some(h=>h.toLowerCase()===pin.path.toLowerCase());
}
async function status(file) {
  if(!file || /^[\\/]{2}/.test(file))return 'unavailable';
  try {return (await fs.promises.stat(file)).isFile()?'pinned':'unavailable';}
  catch(e){return ['ENOENT','ENOTDIR'].includes(e.code)?'missing':'unavailable';}
}

// Only check visible pins in the current summary. No folder traversal or paths in the response.
async function inspect(store,rows) {
  const queue=rows.filter(r=>r.kind==='recent' && r.pinId);
  const paths=new Map();
  for(const sid of new Set(queue.map(r=>r.id))){
    const entry=store[sid];
    for(const pin of entry?.pinned||[])if(visible(entry,pin))paths.set(pinId(sid,pin),pin.path);
  }
  async function worker(){
    while(queue.length){
      const row=queue.pop();
      row.state=await status(paths.get(row.pinId));
      row.result=row.state==='pinned';
    }
  }
  await Promise.all(Array.from({length:Math.min(queue.length,6)},worker));
}
module.exports={pinId,visible,status,inspect};
