'use strict';
const {runCodex} = require('./structured-codex');

module.exports = async function streamCodex({hub,cwd,env,args,prompt,signal,write,check}, connect) {
  const launch = hub.codexLaunch(['app-server']);
  const i = args.indexOf('-m');
  const model = i<0 ? '' : args[i+1];
  const effort = /model_reasoning_effort="(\w+)"/.exec(args.join(' '))?.[1];
  let stop, submitted=false, part='', last='', separate=false;
  const abort = () => { if (stop) Promise.resolve(stop()).catch(()=>{}); };
  signal.throwIfAborted();
  signal.addEventListener('abort',abort,{once:true});
  try {
    const status = await runCodex({...launch,cwd,env},{cwd},prompt,{
      review:{model,effort}, submitting:()=>{submitted=true;},
      nativeId(){}, stopped:()=>signal.aborted, onStop(fn){stop=fn;if(signal.aborted)abort();},
      ask:async()=> 'cancel', check,
      delta(text){
        if (!text || signal.aborted) return;
        part+=text;
        write((separate?'\n\n':'')+text);
        separate=false;
      },
      boundary(){ if (part) {last=part;part='';separate=true;} },
      questions(item){
        if (item.text?.trim()) last=item.text;
      },
    },connect);
    if (status==='stopped') throw Error('요청이 중단되었습니다.');
    return part || last;
  } catch (e) {
    // Only a failed handshake can safely fall back to exec.
    if (submitted || signal.aborted) throw e;
    return null;
  } finally { signal.removeEventListener('abort',abort); }
};
