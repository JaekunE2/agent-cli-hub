'use strict';
const path=require('node:path');
const {createHash}=require('node:crypto');
const {readJsonSafe,writeJsonAtomic}=require('./vault-formats');
const key=value=>createHash('sha256').update(value).digest('hex');
const dir=vault=>path.join(__dirname,'data','skill-checks',key(vault));
const file=(vault,id)=>path.join(dir(vault),key('1.4.0-basic-v2:'+id)+'.json');
function save(vault,id,hash,check){
  const row={hash,check,at:Date.now()};
  if(['passed','failed'].includes(check.status)&&!check.missing?.length)
    writeJsonAtomic(file(vault,id),row);
  return row;
}
module.exports={dir,save,read:(vault,id)=>readJsonSafe(file(vault,id))};
