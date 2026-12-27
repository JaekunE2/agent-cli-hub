'use strict';

// Aggregate before identical consecutive tool messages are collapsed for chat.
function countTool(state,at){
  if(!state || !Number.isFinite(at) || at<state.startedAt)return;
  const minute=Math.floor((at-state.startedAt)/60000);
  const activityAt=Math.max(at,state.activityAt||0);
  const last=Math.floor((activityAt-state.startedAt)/60000);
  const bins=(state.bins||[]).filter(b=>b.minute>last-24);
  if(minute>last-24){
    const i=bins.findIndex(b=>b.minute===minute);
    if(i>=0)bins[i]={minute,count:bins[i].count+1,at:Math.max(at,bins[i].at||0)};
    else {
      bins.push({minute,count:1,at});
      if(minute!==last)bins.sort((a,b)=>a.minute-b.minute);
    }
  }
  return {tools:(state.tools||0)+1,activityAt,bins};
}

function start(doc,msg){
  const cursor=doc._smart;
  if(!cursor)return;
  const startedAt=Date.parse(msg.ts);
  cursor.toolStats=cursor.id===msg.smartRequestId && Number.isFinite(startedAt)?{startedAt}:null;
}

// Older indexes only have display rows. Recover a lower bound once, in memory.
function stats(doc){
  const cursor=doc._smart;
  if(!cursor || cursor.turn!==doc._codexTurn)return;
  if(cursor.toolStats!==undefined)return cursor.toolStats;
  const user=doc.msgs?.findLastIndex(m=>m.role==='user')??-1;
  if(user<0)return;
  start(doc,doc.msgs[user]);
  const state=cursor.toolStats;
  if(!state)return;
  state.partialTools=true;
  for(let i=user+1;i<doc.msgs.length;i++){
    const m=doc.msgs[i];
    if(m.role==='assistant' && /^⚙ (?!\[)/.test(m.text))
      Object.assign(state,countTool(state,Date.parse(m.ts)));
  }
  return state;
}

function record(doc,ts){
  const state=stats(doc);
  const next=countTool(state,Date.parse(ts));
  if(!next)return false;
  Object.assign(state,next);
  if(state.publishedAt && next.activityAt-state.publishedAt<10000)return false;
  state.publishedAt=next.activityAt;
  return true;
}

function attach(doc,row){
  if(row.agent!=='codex'||row.channel!=='terminal'||row.status!=='running'||doc?._smart?.id!==row.requestId)return;
  const state=stats(doc);
  if(!state?.tools)return;
  const {tools,activityAt,bins,partialTools}=state;
  row.pageActivity={tools,activityAt,bins,partialTools};
  row.toolCountsVersion=2;
}
module.exports={start,record,attach,countTool};
