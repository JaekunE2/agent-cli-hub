'use strict';
const crypto=require('node:crypto');
const hash=value=>crypto.createHash('sha256').update(value).digest('base64url').slice(0,22);

// Keep fingerprints only. Compute after filtering for this caller. A cold cache sends full rows.
module.exports=function remoteRows() {
  const snapshots=new Map();
  return function pack(data,scope,fields,previous) {
    if(!previous || fields.some(k=>!Array.isArray(data[k]))) return data;
    const keys={};
    for(const k of fields) {
      if(data[k].length>2000) return data;
      keys[k]=data[k].map(row=>hash(JSON.stringify(row)));
    }
    const rowRevision=hash(JSON.stringify([scope,keys]));
    const base=snapshots.get(previous);
    snapshots.delete(rowRevision);
    snapshots.set(rowRevision,{scope,keys});
    if(snapshots.size>48) snapshots.delete(snapshots.keys().next().value);
    const result={...data,rowRevision};
    if(base?.scope!==scope) return result;
    result.rowBase=previous;
    for(const k of fields) {
      const indices=new Map(base.keys[k].map((fingerprint,i)=>[fingerprint,i]));
      result[k]=data[k].map((row,i)=>indices.get(keys[k][i]) ?? row);
    }
    return result;
  };
};
