'use strict';

// Keep the routing keys for the sidebar and session history, never the conversation bodies.
function summary(project) {
  const {id,name,cwd,agent,autopilot,revision,updatedAt,termIds,currentVersion,pausedAt,archivedAt}=project;
  const versions=project.versions?.map(({number})=>({number}));
  const tasks=project.tasks.map(({id,title,version,stage,lastRun,lastSessionId,termId})=>({
    id,title,version,stage,lastSessionId,termId,
    ...(lastRun && {lastRun:{termId:lastRun.termId,apiChatId:lastRun.apiChatId}})
  }));
  return {summaryOnly:true,id,name,cwd,agent,autopilot,revision,updatedAt,termIds,currentVersion,pausedAt,archivedAt,versions,tasks};
}

function headers(chats) {
  return Object.fromEntries(Object.entries(chats||{}).map(([task,list])=>[task,
    list.map(({id,title,agent,sessionId})=>({id,title,agent,sessionId,unloaded:true}))]));
}

// remember() mutates only the live ledger. Avoid copying historical messages on each poll.
function ledger(data,pairs) {
  if(!pairs.length)return data;
  const links={...data.links};
  for(const id of new Set(pairs.map(p=>p.projectId))) {
    if(!Object.hasOwn(links,id))continue;
    const row=links[id]={...links[id]};
    for(const key of ['attempts','ids','agents','roles','accounts','tasks','versions','tokenLedger']){
      if(row[key])row[key]=Array.isArray(row[key])?[...row[key]]:{...row[key]};
    }
  }
  return {...data,links,hidden:[...data.hidden]};
}
module.exports={summary,headers,ledger};
