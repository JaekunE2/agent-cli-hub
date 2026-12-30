'use strict';
module.exports=(call,error)=>async function runScheduledChat(hub,entry,text,deadline){
  const {sessionId:id,runId}=entry;
  const chats=hub.structuredChat,chat=chats.load(id);
  const gemini=chat?null:hub.geminiChat.load(id);
  let expired=false;
  function step(fields){
    const result=call('chat',{structured:!!chat,runId,cancel:!!entry.cancelRequested,
      left:expired?0:deadline-Date.now(),...fields});
    if(result.error)throw error(...result.error);
    if(result.chatError)throw new Error(chat?.error||result.chatError);
    return result;
  }
  const {origin,revision,replyIndex,timeout}=step({gemini:!!gemini,
    revision:chat?chat.messages.length:gemini?.contents.length});
  const controller=new AbortController();
  let timer,done;
  const interrupted=new Promise((_,reject)=>{
    const abort=()=>{
      controller.abort();
      reject(new Error('Schedule interrupted'));
    };
    entry.abort=abort;
    timer=setTimeout(()=>{expired=true;abort()},timeout);
  });
  try{
    let pending;
    if(chat){
      chats.send(chat,{text,revision},origin);
      done=chats.wait(id);
      pending=done.then(()=>chat.messages[replyIndex]);
    }else{
      pending=hub.geminiChat.send(gemini,{text,revision},{signal:controller.signal,origin})
        .then(result=>result.messages.at(-1));
    }
    const reply=await Promise.race([pending,interrupted]);
    step({finished:true,status:chat?.status,scheduleOutcome:reply?.scheduleOutcome,
      role:reply?.role,hasText:typeof reply?.text==='string'&&!!reply.text.trim()});
    return reply.text;
  }catch(cause){
    if(done&&(expired||entry.cancelRequested)&&chats.wait(id)===done)chats.stop(chat);
    step({failed:true});
    throw cause;
  }finally{
    clearTimeout(timer);
    entry.abort=null;
  }
};
