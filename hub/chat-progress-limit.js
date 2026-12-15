'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {readJsonSafe}=require('./vault-formats');
const {settled}=require('./chat-progress-state');
const busy=book=>book.recent.some(row=>row&&!settled(row));
const limit=3;

function progressLimit(dir,file,memory,save){
  // Old versions enabled any number of sessions. Do not delete their transcripts.
  function restore(){
    if(!fs.existsSync(dir))return;
    const keep=[];
    for(const name of fs.readdirSync(dir)){
      if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
      const book=readJsonSafe(path.join(dir,name));
      if(!book?.enabled||typeof book.key!=='string'||!Array.isArray(book.recent)||
        book.recent.some(row=>!row||typeof row!=='object')||path.basename(file(book.key))!==name)continue;
      keep.push(book);
      keep.sort((a,b)=>Number(busy(b))-Number(busy(a))||b.updatedAt-a.updatedAt);
      if(keep.length>limit)disable(keep.pop());
    }
    return keep;
  }
  function disable(book){
    book.enabled=false;
    const rule=book.rule;
    delete book.rule;
    try{save(book,true);}
    catch(error){book.enabled=true;book.rule=rule;throw error;}
  }
  function reserve(key){
    const enabled=[...memory.values()].filter(b=>b.enabled&&b.key!==key);
    if(enabled.length<limit)return;
    const idle=enabled.filter(b=>!busy(b)).sort((a,b)=>a.updatedAt-b.updatedAt);
    if(!idle.length)throw Object.assign(Error('SMART 3개가 모두 진행 중입니다. 하나를 끄거나 완료 후 다시 시도하세요.'),{code:'SMART_LIMIT'});
    const previous=idle[0], rule=previous.rule;
    disable(previous);
    return ()=>{previous.enabled=true;previous.rule=rule;save(previous);};
  }
  return {restore,reserve};
}
module.exports={progressLimit};
