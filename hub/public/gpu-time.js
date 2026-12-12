'use strict';
// Durations are total lease time, measured from grant. Clock times follow Hub time.
const gpuTime=(()=>{
  function duration(value){
    const v=String(value??'').trim().toLowerCase();
    const match=/^(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+)m)?$/.exec(v);
    const n=Math.round(match ? Number(match[1]||0)*60+Number(match[2]||0) : /^\d+(\.\d+)?$/.test(v) ? Number(v) : 0);
    return n>0 && Number.isSafeInteger(n) && n<1e11 ? n : null;
  }
  function until(value,grantedAt,now=Date.now(),offset=new Date(now).getTimezoneOffset()){
    const m=/^(\d{1,2}):(\d{2})$/.exec(value);
    if(!m || +m[1]>23 || +m[2]>59) return null;
    const end=new Date(now-offset*60000);
    end.setUTCHours(+m[1],+m[2],0,0);
    let target=end.getTime()+offset*60000;
    if(target<now-60000) target+=86400000;
    return Math.max(1,Math.round((target-(grantedAt||now))/60000));
  }
  function finish(grantedAt,ms,now){
    return Math.max(grantedAt+ms, now+5*60000);
  }
  return {duration,until,finish};
})();
if(typeof module!=='undefined' && module.exports) module.exports=gpuTime;
