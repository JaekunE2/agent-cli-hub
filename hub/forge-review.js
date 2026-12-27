'use strict';
const {paged}=require('./forge');

async function lookup(site) {
  const {lab,repo,branch,call}=site;
  if (!branch) throw Error('작업 브랜치를 먼저 선택하세요.');
  const query=new URLSearchParams(lab?{state:'opened',source_branch:branch}:{state:'open',head:repo.split('/')[0]+':'+branch});
  const list=await paged(call,(lab?'/merge_requests?':'/pulls?')+query,lab?'iid':'number');
  const matches=list.filter(x=>lab ? x.source_branch===branch && Number.isSafeInteger(x.source_project_id)
    && x.source_project_id>0 && x.source_project_id===x.target_project_id :
    x.head?.ref===branch && x.head?.repo?.full_name?.toLowerCase()===repo.toLowerCase());
  if (matches.length>1) throw Error('여러 요청이 열려 있습니다. 대상 브랜치를 확인하세요.');
  return matches[0];
}

function pull(site,item) {
  const number=site.lab?item.iid:item.number;
  if (!Number.isSafeInteger(number) || number<1) throw Error('요청 번호를 확인하세요.');
  return {number,url:site.base+(site.lab?'/-/merge_requests/':'/pull/')+number,
    commit:site.lab?item.sha:item.head?.sha,state:'OPEN'};
}

const reviews=require('./forge-notes');

async function gitlabCi(site,head) {
  const match=await lookup(site);
  if (!match) return {state:'unavailable',reason:'현재 브랜치에 열린 MR이 없습니다.'};
  const ref=pull(site,match);
  const mr=await site.call('/merge_requests/'+ref.number);
  if(mr.state && mr.state!=='opened')return {pull:{...ref,state:mr.state==='merged'?'MERGED':'CLOSED'},state:'uncertain',checks:[]};
  const pipeline=mr.head_pipeline;
  const state=await require('./forge-pipeline')(site,mr,ref,head);
  const review=mr.draft?'draft':({not_approved:'required',requested_changes:'changes',conflict:'conflict',
    discussions_not_resolved:'discussion',draft_status:'draft',mergeable:'mergeable'})[mr.detailed_merge_status];
  if(review)ref.review=review;
  if(pipeline && pipeline.sha!==head && !['uncertain','different-commit'].includes(state))ref.mergedResult=true;
  return {pull:ref,state,checks:pipeline?[{name:'GitLab CI',status:state}]:[]};
}
module.exports={lookup,pull,reviews,gitlabCi};
