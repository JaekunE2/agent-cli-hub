'use strict';

// Only attempt another write when the original request has no receipt and no matching turn.
module.exports=async function submit(api,body,entry,deadline,recorded) {
  const remaining=ms=>Math.max(1,Math.min(ms,deadline-Date.now()));
  for(let attempt=0;attempt<2;attempt++){
    if(entry.cancelRequested)throw Object.assign(Error('Cancelled'),{code:'REPLACED'});
    if(Date.now()>=deadline)throw Object.assign(Error('Schedule run timed out'),{code:'TIMEOUT'});
    try {
      await api('/api/term/send',body,remaining(90000));
      return;
    } catch(error) {
      if(error.delivery==='not-sent'||(error.status<500 && error.code!=='DELIVERY_UNKNOWN'))throw error;
      if(recorded())return;
      try {
        const check=await api('/api/term/delivery',body,remaining(5000));
        if(check.ok)return;
        throw error;
      } catch(checkError) {
        if(recorded())return;
        if(attempt || checkError.code!=='DELIVERY_MISSING')throw error;
      }
    }
  }
};
