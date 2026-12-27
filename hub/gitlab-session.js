'use strict';
const {redactSecrets}=require('./ai-delegation');
const valid=id=>Number.isSafeInteger(id) && id>0;
const clean=text=>redactSecrets(String(text).replace(/\x1b\[[0-9;]*[A-Za-z]/g,''))
  .replace(/glpat-[\w-]+|https?:\/\/[^/\s]+@/gi,'[가림]')
  .replace(/^.*(?:token|secret|passwd|password|authorization|private[-_ ]?key|api[-_ ]?key)\s*[:=].*$/gim,'[민감 정보 가림]');

module.exports=async function gitlab(site,input,head) {
  if (!site.lab || site.base!==input.base || input.head!==head)
    throw Error('저장소와 커밋을 다시 확인하세요.');
  if (input.action==='issues') {
    const q=String(input.query||'').trim().slice(0,120);
    const exact=/^#?(\d+)$/.exec(q);
    const search=new URLSearchParams({per_page:20,order_by:'updated_at',
      ...exact?{'iids[]':exact[1],state:'all'}:{state:'opened',search:q,in:'title'}});
    const issues=await site.call('/issues?'+search);
    return {items:issues.filter(x=>valid(x.iid)).map(x=>({
      text:('#'+x.iid+' '+clean(x.title)).slice(0,240),
      url:site.base+'/-/issues/'+x.iid,done:false
    }))};
  }
  const pipelines=await site.call('/pipelines?'+new URLSearchParams({sha:head,per_page:20}));
  const pipeline=pipelines.find(p=>valid(p.id)&&p.sha===head&&p.ref===site.branch);
  if (!pipeline) return {items:[]};
  const jobs=await site.call('/pipelines/'+pipeline.id+'/jobs?scope[]=failed&per_page=100');
  const items=jobs.filter(j=>valid(j.id)&&j.status==='failed'&&j.commit?.id===head).map(j=>({
    id:j.id,text:('CI 실패 · '+head.slice(0,8)+' · '+clean(j.name)).slice(0,240),
    url:site.base+'/-/jobs/'+j.id,done:false
  }));
  if (input.action==='jobs') return {items};
  if (!items.some(i=>i.id===input.job)) throw Error('현재 실패한 작업을 다시 선택하세요.');
  const trace=await site.call('/jobs/'+input.job+'/trace',undefined,{trace:true});
  return {trace:clean(trace).split(/\r?\n/).slice(-60).join('\n').slice(-6000)};
};
