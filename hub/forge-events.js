'use strict';
async function recent(site,event) {
  const issues=event==='issues';
  if (!issues && !site.lab) throw Error('GitLab 프로젝트를 선택하세요.');
  const endpoint=issues?'/issues':'/merge_requests';
  const query=site.lab?'scope=all&order_by=created_at&sort=desc':'state=all&sort=created&direction=desc';
  const items=await site.call(endpoint+'?per_page=100&'+query);
  return items.filter(i=>!i.pull_request).map(i=>site.lab?i.iid:i.number).filter(Number.isSafeInteger)
    .map(id=>site.base+(issues?(site.lab?'/-/issues/':'/issues/'):'/-/merge_requests/')+id);
}

// Periodic remote reads must not hold the scheduler's serial queue.
function remoteEvents(hub) {
  const feeds=new Map();
  return async (event,target,initial)=>{
    const project=hub.projects.list().find(p=>p.id===target);
    if(!project?.cwd) throw Error('감시할 프로젝트를 확인하세요.');
    const key=JSON.stringify([event,target,project.cwd]);
    let feed=feeds.get(key);
    if(!feed) {feed={}; feeds.set(key,feed);}
    if (!feed.pending && (initial || !feed.at || Date.now()-feed.at>=60000)) {
      feed.at=Date.now();
      feed.pending=require('./forge').repository(project.cwd).then(site=>recent(site,event))
        .then(items=>{feed.items=items;feed.error=false;},()=>{feed.error=true;})
        .finally(()=>{feed.pending=null;});
    }
    if (initial) await feed.pending;
    if (feed.error) throw Error('저장소 이벤트를 읽지 못했습니다.');
    return feed.items;
  };
}
module.exports={recent,remoteEvents};
