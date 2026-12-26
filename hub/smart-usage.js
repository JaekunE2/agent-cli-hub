'use strict';
const {RATES_PER_M}=require('./session-cost');

function addUsage(doc,id,tokens,usd) {
  if(!id || !Number.isSafeInteger(tokens) || tokens<=0)return;
  const rows=doc._smartUsage ||= [];
  let item=rows.find(x=>x.id===id);
  if(!item){
    item={id,tokens:0,usd:0};
    rows.unshift(item);
    if(rows.length>20)rows.pop();
  }
  item.tokens+=tokens;
  item.usd=usd==null || item.usd==null ? null : item.usd+usd;
}

// A provider may repeat the same message or update its counters incrementally.
function observeUsage(doc,key,sample,id) {
  const prev=Object.hasOwn(doc._tokMap,key) ? doc._tokMap[key] : null;
  const next={}, totals={...doc.tokens};
  const rate=RATES_PER_M[doc.agent];
  let delta=0, cost=0;
  for(const k of ['input','output','cacheRead','cacheWrite']){
    const old=prev?.[k]||0, value=Number(sample[k]);
    next[k]=Number.isSafeInteger(value)?Math.max(old,value):old;
    const diff=next[k]-old;
    totals[k]=(totals[k]||0)+diff;
    delta+=diff;
    if(rate)cost+=diff*rate[k];
  }
  Object.defineProperty(doc._tokMap,key,{value:next,enumerable:true,writable:true,configurable:true});
  totals.total=totals.input+totals.output+totals.cacheRead+totals.cacheWrite;
  if(totals.total)delete totals.reported;
  addUsage(doc,id,delta,rate?cost/1e6:null);
  return totals;
}
module.exports={addUsage,observeUsage};
