'use strict';

// Use the same Korean day on both clients, even if the phone is abroad.
const day=86400000, kst=9*3600000;
const failed=new Set(['error','failed','interrupted','timed_out','timeout','uncertain','missing','unavailable']);
function daily(work,now){
  if(!work?.local||!Array.isArray(work.rows))return;
  const midnight=Math.floor((now+kst)/day)*day-kst;
  const rows=work.rows.filter(r=>Number.isFinite(r?.at)&&r.at<=now);
  const oldest=rows.reduce((n,r)=>Math.min(n,r.at),Infinity);
  function collect(start){
    const result={date:new Date(start+kst).toISOString().slice(0,10),
      partial:!!work.limited&&oldest>=start,total:0,ok:0,issue:0,outputs:0,skipped:0};
    for(const r of rows){
      if(r.at<start||r.at>=start+day)continue;
      result.total++;
      if(failed.has(r.state)||['fail','unknown'].includes(r.check))result.issue++;
      else if(['succeeded','ok','done'].includes(r.state))result.ok++;
      else if(r.state==='skipped')result.skipped++;
      if(r.result===true)result.outputs++;
    }
    return result;
  }
  return {today:collect(midnight),yesterday:collect(midnight-day)};
}
// Start history alongside the live snapshot. Only attach records for the
// day we actually requested, even when SMART finishes after midnight.
daily.start = api => {
  const date = t=>Math.floor((t+kst)/day);
  let start=Date.now();
  const onRetry=()=>{const now=Date.now();if(now>=start)start=now};
  const read = async()=>{try{return await api('/api/work-summary',onRetry)}catch{return null}};
  const pending=read();
  return async()=>{
    let result=await pending;
    const now=Date.now();
    if(now<start||result?.local!==true||!Array.isArray(result.rows))return;
    if(date(start)===date(now))return daily(result,now);
    // Leave room for a 3.6s history read inside the client's 8s deadline.
    if(now-start>3000)return;
    result=await read();
    const end=Date.now();
    if(end>=now&&date(end)===date(now)&&result?.local===true)return daily(result,end);
  };
};
module.exports=daily;
