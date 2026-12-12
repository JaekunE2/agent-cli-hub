'use strict';

// A merged-results pipeline tests a temporary commit. A matching ref alone
// cannot identify the source revision after a force push.
module.exports=async function pipelineState(site,mr,ref,head) {
  if(ref.commit!==head || mr.sha!==head)return 'different-commit';
  const p=mr.head_pipeline;
  if(!p)return 'no-checks';
  if(p.sha!==head){
    if(!/^[a-f0-9]{40,64}$/.test(p.sha) || mr.diff_refs?.head_sha!==head ||
      p.source!=='merge_request_event' || p.ref!=='refs/merge-requests/'+ref.number+'/merge' ||
      !Number.isSafeInteger(mr.target_project_id) || p.project_id!==mr.target_project_id ||
      mr.source_project_id!==mr.target_project_id)return 'different-commit';
    try{
      const commit=await site.call('/repository/commits/'+p.sha);
      const parents=commit.parent_ids;
      if(commit.id!==p.sha || !Array.isArray(parents) || parents.length!==2 ||
        parents[1]!==head || parents[0]===head)return 'different-commit';
      if(parents[0]!==mr.diff_refs.start_sha){
        if(!mr.target_branch)return 'uncertain';
        const target=await site.call('/repository/branches/'+encodeURIComponent(mr.target_branch));
        if(target.commit?.id!==parents[0])return 'different-commit';
      }
    }catch{return 'uncertain';}
  }
  return ({success:'passed',failed:'failed',running:'pending',pending:'pending',created:'pending',
    preparing:'pending',scheduled:'pending',waiting_for_resource:'pending'})[p.status] || 'uncertain';
};
