'use strict';
const assert=require('node:assert/strict');
const day=86400000,offset=9*3600000;
const floor=t=>Math.floor((t+offset)/day)*day-offset;
const date=t=>new Date(t+offset).toISOString().slice(0,10);

module.exports=({summary})=>async(work,now)=>{
  // ccd reads the host clock. Shift the synthetic year-end dates as a pair, never the host clock.
  const real=Date.now(),shift=floor(real)-floor(now);
  const rows=work.rows.map(r=>({...r,at:Math.min(real,r.at+shift)}));
  const {days}=await summary(undefined,{...work,rows});
  for(const [name,n] of [['today',0],['yesterday',1]]){
    const row=days[name];
    assert.equal(row.date,date(floor(real)-n*day));
    row.date=date(floor(real)-n*day-shift);
  }
  return days;
};
