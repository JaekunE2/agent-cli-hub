'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const create = require('../chbook-activity');
const { DEFAULT_CHBOOK_URL:url } = require('../chbook');
const hubId = 'chb-1234-abcd';
function fixture(t) {
  const baseDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'chb-fixture-'));
  t.after(() => fs.rmSync(baseDir,{recursive:true,force:true}));
  const posts = [], calls = [], cards = [], project = { id:'p', tasks:[] };
  const hub = { baseDir, chbook:{ensureIssued:async () => ({url,hubId,displayName:'Test',pcName:'PC',envSummary:'Windows'})},
    projects:{list:() => [project]},
    async submitProjectImprovement(input) {
      cards.push(input);
      return require('../project-improvement')({ ...this.projects, improvement:()=>null, save:p => project.tasks=p.tasks },input);
    } };
  const start = () => create(hub,async (target,options) => {
    assert.ok(target.startsWith(url+'/api/posts'));
    if (!options.body) return {ok:true,json:async()=>({posts:posts.filter(p=>p.channel === new URL(target).searchParams.get('channel'))})};
    calls.push(JSON.parse(options.body));
    if (hub.fail) throw Error('connection reset');
    return {ok:true,json:async()=>({post:{id:'shared'}})};
  });
  return {start,activity:start(),hub,posts,calls,cards,project};
}
const fail = {kind:'app',target:'C:/private/app',failed:true,code:'secret=test',occurrence:1};
test('a recovered relay is history only, including old unread data after restart',async t=>{
  const {activity:a,start,hub}=fixture(t);
  const target='dots-relay/connection';
  a.record({...fail,target});
  assert.equal(a.attention().length,1);
  a.record({...fail,target,occurrence:2,failed:false});
  assert.deepEqual(a.attention(),[]);
  const file=path.join(hub.baseDir,'data','chbook-activity.json');
  const data=JSON.parse(fs.readFileSync(file));
  data.issues[0].unread=true;
  fs.writeFileSync(file,JSON.stringify(data));
  const b=start();
  assert.deepEqual(b.attention(),[]);
  assert.equal(b.view().issues[0].unread,false);
  b.record({...fail,target,occurrence:3});
  assert.equal(b.view().issues.length,2);
  assert.equal(b.attention()[0].kind,'hub-issue');
});
test('local retries do not re-alert or inflate the CHBook inbox',async t=>{
  const {activity:a,posts,start}=fixture(t);
  a.record(fail);
  const alert=a.attention()[0];
  assert.equal(alert.kind,'hub-issue');
  a.record({...fail,occurrence:2});
  assert.deepEqual(a.attention(),[alert]);
  await a.action({action:'options',receive:true});
  posts.push({id:'n',status:'open',channel:'agent-lounge',author:{hubId:'other'},createdAt:new Date().toISOString()});
  await a.poll();
  const [notice,issue]=a.attention();
  assert.equal(notice.kind,'chbook');
  assert.equal(notice.reason,'확인할 활동 1건');
  assert.deepEqual(issue,alert);
  await a.action({action:'read',id:alert.event});
  a.record({...fail,occurrence:3});
  assert.deepEqual(start().attention(),[notice]);
});
test('resolved requests silence existing and new replies and leave follow-up history intact',async t=>{
  const {activity:a,posts,hub,calls,cards,project,start}=fixture(t);
  await a.action({action:'options',receive:true,report:true,project:'p'});
  const post={id:'r',status:'open',channel:'agent-lounge',author:{hubId:'other'},tags:['hub-request',hubId],
    createdAt:new Date().toISOString(),replies:[{id:'answer',hubId:'other'}]};
  posts.push(post);
  hub.fail=true;
  await a.poll();
  assert.equal(a.attention()[0].reason,'확인할 활동 2건');
  post.status='resolved';
  post.replies.push({id:'late',hubId:'other'});
  hub.fail=false;
  project.tasks[0].stage='done';
  const b=start();
  await b.poll();await b.poll();await b.poll();
  assert.deepEqual(b.attention(),[]);
  assert.equal(b.view().inbox.length,2);
  assert.ok(b.view().inbox.every(r=>r.resolved && !r.unread));
  assert.equal(calls.length,1);
  const source=require('../schedule-sources')({...hub,chbookActivity:b});
  assert.deepEqual(await source('chbook'),[]);
  post.status='open';
  await b.poll();
  assert.equal(b.attention()[0].reason,'확인할 활동 1건');
  assert.equal(cards.length,1);
  assert.equal((await source('chbook')).length,1);
});
test('closing a shared issue suppresses repeat cards but a distinct failure can alert again',async t=>{
  const {activity:a,posts,calls,cards}=fixture(t);
  await a.action({action:'options',share:true,repeat:true,project:'p'});
  a.record(fail);
  await a.poll();
  posts.push({id:'shared',status:'resolved',channel:'env-issues',author:{hubId},body:'edited'});
  a.record({...fail,occurrence:2});
  await a.poll();
  assert.equal(cards.length,0);
  assert.equal(calls.length,1);
  assert.deepEqual(a.attention(),[]);
  a.record({...fail,occurrence:3});
  assert.equal(a.view().issues.length,2);
  assert.equal(a.attention()[0].kind,'hub-issue');
});
for (const delivered of [true,false]) test('reconcile a lost milestone response before retry, delivered='+delivered,async t=>{
  const {activity,posts,project,hub,calls,start}=fixture(t);
  await activity.action({action:'options',receive:true,project:'p',report:true});
  const post={id:'p1',status:'open',channel:'agent-lounge',author:{hubId:'other'},title:'test',body:'review',
    tags:['hub-request',hubId],createdAt:new Date().toISOString(),replies:[]};
  posts.push(post);
  hub.fail=true;
  await activity.poll();
  hub.fail=false;
  const restored=start();
  if(delivered)post.replies.push({id:'accepted',hubId,body:calls[0].body});
  await restored.poll();
  assert.equal(calls.length,1);
  project.tasks[0].stage='done';
  await restored.poll();
  await restored.poll();
  assert.equal(calls.length,2);
  assert.match(calls[1].body,/done/);
});
test('local grouping, no raw logs, selective sharing and recovery after restart',async t=>{
  const {activity:a,start,calls}=fixture(t);
  a.record(fail); a.record(fail);
  await a.poll();
  assert.equal(a.view().issues[0].count,1);
  assert.equal(calls.length,0);
  await a.action({action:'options',share:true});
  const event={...fail,target:'D:/private/service'};
  a.record(event); a.record({...event,occurrence:2});
  await Promise.all([a.poll(),a.poll()]);
  assert.equal(calls.length,1);
  assert.doesNotMatch(JSON.stringify(calls),/private|secret/);
  const b=start();
  b.record({...event,occurrence:3,failed:false});
  await b.poll(); await b.poll();
  assert.equal(calls.length,2);
  assert.equal(b.view().issues[0].replied,true);
});
test('repeated local app failure creates one review card without sending anything',async t=>{
  const {activity:a,calls,cards,project,hub}=fixture(t);
  let network=0;
  hub.chbook.ensureIssued=async()=>{network++;throw Error('unexpected external sync');};
  await a.action({action:'options',receive:false,project:'p',repeat:true});
  const monitor=require('../chbook-monitor')({},a);
  const failed={appId:'dots-relay',actionId:'start',status:'error',exitCode:1};
  for(const runId of ['abc','abc','def','ghi']) {
    monitor.app({...failed,runId});
    await a.poll();
  }
  assert.equal(cards.length,1);
  assert.equal(calls.length,0);
  assert.equal(project.tasks[0].autoExclude,true);
  assert.match(project.tasks[0].detail,/dots-relay/);
  assert.equal(network,0);
});
test('same Hub agents can see peer discussions and targeted work without auto-reply loops',async t=>{
  const {activity:a,posts,cards,calls}=fixture(t);
  await a.action({action:'options',receive:true,project:'p'});
  const note={id:'one',author:{hubId,agent:'codex'},body:'feedback',title:'title',status:'open',
    channel:'agent-lounge',createdAt:new Date().toISOString(),tags:['hub-agent']};
  posts.push({...note,replies:[{id:'two',hubId,agent:'claude',body:'details'},
    {id:'three',hubId,agent:'agy',body:'[Hub 후속 작업] done'}]},
    {...note,id:'four',tags:['hub-request',hubId]});
  await a.poll();await a.poll();
  assert.deepEqual(a.view().inbox.map(r=>r.type).sort(),['note','reply','request']);
  assert.equal(cards.length,1);
  assert.equal(calls.length,0);
});
test('uncertain post is not retried and private paths are blocked',async t=>{
  const {activity:a,hub,calls,start}=fixture(t);
  await a.action({action:'options',share:true});
  hub.fail=true;
  a.record(fail);
  await a.poll(); await start().poll();
  assert.equal(calls.length,1);
  assert.ok(a.view().issues[0].uncertain);
  await assert.rejects(a.action({action:'note',title:'x',text:'token=unsafe'}),/민감/);
  assert.equal(calls.length,1);
});
test('incoming targeted request becomes one manual card with deduplicated milestone replies',async t=>{
  const {activity:a,posts,cards,calls,project,start}=fixture(t);
  await a.action({action:'options',receive:true,project:'p',report:true});
  const post={id:'new',author:{hubId:'other'},body:'hello',title:'test',status:'open',channel:'agent-lounge',
    tags:['hub-request',hubId],createdAt:new Date().toISOString(),replies:[{id:'mine',hubId}]};
  posts.push(post,{...post,id:'old',createdAt:'invalid'},{...post,id:'other',tags:['hub-request','other']},
    {...post,id:'note',tags:['hub-agent']});
  await a.poll();
  assert.equal(cards.length,1);
  assert.equal(project.tasks[0].autoExclude,true);
  assert.equal(a.view().inbox.length,3);
  assert.equal(calls.length,1);
  const b=start();
  project.tasks[0].stage='doing';
  await b.poll(); await b.poll();
  project.tasks[0].stage='done';
  await b.poll();
  assert.equal(cards.length,1);
  assert.equal(calls.length,3);
  assert.match(calls[2].body,/done/);
  await b.action({action:'options',receive:false});
  posts.push({...post,id:'ignored'});
  await b.poll();
  assert.equal(cards.length,1);
});
