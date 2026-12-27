'use strict';
const {createHash}=require('node:crypto');
const routes=new Set(['/api/projects/start','/api/projects/plan','/api/projects/leader','/api/projects/subtasks']);

// Runs after auth and relay permissions. Status reads use the original protected POST route.
module.exports=function projectRequests(hub,projectRoutes,sessionRoutes){
  const jobs=new Map();
  let active=0;
  hub.pendingProjectRequests=()=>active;
  return async function handle(p,url,req,res,body,send,auth){
    if(req.method!=='POST'||!routes.has(p))return false;
    const id=url.searchParams.get('receipt');
    if(!id)return false;
    const answer=(status,data)=>{send(res,status,data);return true;};
    if(!/^[a-f0-9]{32}$/.test(id))return answer(400,{error:'잘못된 요청 번호입니다.'});
    const input=await body(req);
    const key=p+':'+id;
    for(const [k,v] of jobs)if(v.expires<Date.now())jobs.delete(k);
    const prior=jobs.get(key);
    if(url.searchParams.has('lookup')&&!prior)return answer(404,{error:'요청 기록이 없습니다. 프로젝트 상태를 확인하세요.'});
    const digest=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    if(prior && !url.searchParams.has('lookup') && prior.digest!==digest)
      return answer(409,{error:'다른 요청에 사용한 번호입니다.'});
    if(!prior){
      if(jobs.size>=128 || active>=16 || hub.stopping)return answer(503,{error:'처리 중인 요청이 많습니다. 잠시 후 다시 시도하세요.'});
      const run=p.endsWith('/start')?sessionRoutes.handleSessionRoutes:projectRoutes.handleProjectRoutes;
      const job={digest};
      jobs.set(key,job);
      active++;
      const finish=(_,status,result)=>{
        if(job.reply)return;
        job.reply={done:true,status,result};
        job.expires=Date.now()+300000;
        setTimeout(()=>{if(jobs.get(key)===job)jobs.delete(key);},300000).unref();
        active--;
      };
      Promise.resolve().then(()=>run(p,url,req,res,async()=>input,finish,auth))
        .catch(()=>finish(null,500,{error:'프로젝트 요청 처리 중 오류가 발생했습니다.'}))
        .finally(()=>finish(null,500,{error:'요청 결과를 확인할 수 없습니다.'}));
    }
    const reply=jobs.get(key).reply;
    return answer(reply?200:202,reply||{done:false});
  };
};
