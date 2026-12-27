'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {gitlabCi}=require('../forge-review');
const action=require('../forge-action');
const sha='a'.repeat(40),target='b'.repeat(40),merge='c'.repeat(40);
function fixture(){
  const mr={iid:5,sha,source_branch:'work',source_project_id:3,target_project_id:3,
    target_branch:'main',detailed_merge_status:'requested_changes',diff_refs:{head_sha:sha,start_sha:target},
    head_pipeline:{project_id:3,source:'merge_request_event',ref:'refs/merge-requests/5/merge',status:'success',sha:merge}};
  const commit={id:merge,parent_ids:[target,sha]};
  const site={lab:true,branch:'work',base:'https://gitlab.com/example/app',call:async(p,b)=>{
    assert.equal(b,undefined);
    if(p.startsWith('/merge_requests?'))return [mr];
    if(p==='/merge_requests/5')return mr;
    if(p==='/repository/commits/'+merge)return commit;
    if(p==='/repository/branches/main')return {commit:{id:target}};
    throw Object.assign(Error('permission'),{httpStatus:401});
  }};
  return {mr,site,commit};
}
test('GitLab merged result requires correct MR and both parents',async()=>{
  const {mr,site,commit}=fixture();
  const read=()=>gitlabCi(site,sha);
  const ci=await read();
  assert.equal(ci.state,'passed');
  assert.ok(ci.pull.mergedResult);
  assert.equal(ci.pull.review,'changes');
  mr.head_pipeline.status='failed';
  assert.equal((await read()).state,'failed');
  commit.parent_ids=['other',sha];
  assert.equal((await read()).state,'different-commit');
  commit.parent_ids=[target,'other'];
  assert.equal((await read()).state,'different-commit');
  commit.parent_ids=[target,sha];
  mr.head_pipeline.ref='refs/merge-requests/1/merge';
  assert.equal((await read()).state,'different-commit');
});
test('protected notes leave MR visible without enabling card registration',async()=>{
  const {site}=fixture();
  const result=await action({}, {},'.',{action:'inspect'},site,async()=>sha);
  assert.equal(result.ref.number,5);
  assert.deepEqual(result.notes,[]);
  assert.match(result.reviewError,/GITLAB_TOKEN/);
  await assert.rejects(action({}, {},'.',{...result,number:5,action:'register'},site,async()=>sha),/permission/);
});
