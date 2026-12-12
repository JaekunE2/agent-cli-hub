'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {forge}=require('../forge');
const {gitlabCi}=require('../forge-review');
const action=require('../forge-action');
const {recent}=require('../forge-events');
const commit='a'.repeat(40),branch='feature';
for (const lab of [true,false]) test((lab?'GitLab':'GitHub')+' draft, remote SHA, review and trigger isolation',async()=>{
  const writes=[],items=[];
  const mr=lab?{iid:17,source_branch:branch,source_project_id:1,target_project_id:1,sha:commit}
    :{number:17,head:{ref:branch,repo:{full_name:'org/repo'},sha:commit}};
  const site=forge(lab?'git@gitlab.test:g/x/repo.git':'https://github.com/org/repo.git',async(url,opts)=>{
    assert.equal(opts.redirect,'error');
    assert.equal(new URL(url).hostname,lab?'gitlab.test':'api.github.com');
    if(opts.body) writes.push(JSON.parse(opts.body));
    const p=new URL(url).pathname;
    const data=opts.body?mr:p.endsWith('/issues')?[{iid:1,number:1},{pull_request:{},number:2}]:
      p.endsWith('/feature')?{commit:{id:commit,sha:commit}}:p.endsWith('/17')?{sha:commit,head_pipeline:{sha:commit,status:'failed'}}:
      p.includes('/issues/')||p.endsWith('/reviews')?[]:/notes|comments/.test(p)?[{id:19,body:'hello'}]:items;
    return {ok:true,json:async()=>data};
  },{GITLAB_HOST:'gitlab.test',GITLAB_TOKEN:'fixture',GH_TOKEN:'fixture'});
  site.branch=branch;
  const cards=[];
  const run=(input,sha=commit)=>action({submitProjectImprovement:async b=>{cards.push(b);return {status:200,result:{taskId:1}};}},{id:'project'},'.',
    {base:site.base,branch,commit,...input},site,async()=>sha);
  const create={action:'create',title:'test',target:'main'};
  await assert.rejects(run(create,'b'.repeat(40)));
  assert.equal((await run(create)).ref.number,17);
  items.push(mr);
  await run(create);
  assert.equal(writes.length,1);
  assert.ok(lab?writes[0].title.startsWith('Draft:'):writes[0].draft);
  await run({action:'register',number:17,noteId:19,text:'hello'});
  assert.equal(cards[0].action,'register');
  assert.equal((await recent(site,'issues')).length,1);
  if(lab)assert.equal((await gitlabCi(site,commit)).state,'failed');
});
test('unexpected host gets no request',()=>assert.throws(()=>forge('git@other.test:g/repo.git',fetch,{})));
