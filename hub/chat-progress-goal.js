'use strict';
const {createHash}=require('node:crypto');

// Native /goal must reach Codex unchanged. Only expose a running goal after
// Codex starts its own goal turn. Never store the objective or invent a percent.
function goalEvent(doc,e) {
  const p=e.payload;
  const row=doc._goalProgress;
  if(p.type==='thread_goal_updated'||p.type==='thread_goal_cleared'){
    const state=p.type==='thread_goal_cleared'?'cleared':p.goal?.status;
    const at=Date.parse(e.timestamp);
    if(!state || !Number.isFinite(at) || at<Math.max(doc._goalUpdatedAt||0,row?.startedAt||0,
      row?.activityAt||0,row?.endedAt||0))return;
    doc._goalUpdatedAt=at;
    if(!doc._goalActive && state==='active'){
      if(row?.reason==='paused' || row?.reason==='blocked'){
        doc._goalProgress={...row,status:'unverified',reason:'report',changedAt:at};
      }else{
        doc._goalIteration=0;
        delete doc._goalProgress;
      }
    }
    doc._goalActive=state==='active';
    if(!row || doc._goalActive || row.status==='done')return;
    const reason=state==='paused'||state==='blocked'?state:undefined;
    return finish(doc,e,state==='complete'?'done':'stopped',reason);
  }
  if(!row || row.endedAt || (p.turn_id && p.turn_id!==row.turn))return;
  if(p.type==='turn_aborted')finish(doc,e,'stopped');
  if(p.type==='error'&&!p.will_retry)finish(doc,e,'failed');
  if(['task_complete','turn_complete'].includes(p.type))finish(doc,e,'unverified');
}
function finish(doc,e,status,reason){
  const row=doc._goalProgress;
  const at=Date.parse(e.timestamp);
  if(!Number.isFinite(at)||at<row.startedAt || (row.status===status && row.reason===reason))return;
  doc._goalProgress={...row,status,endedAt:row.endedAt||at,changedAt:at,message:'',
    reason:status==='unverified'?'report':reason};
}
function goalTurn(doc,msg){
  const turn=doc._codexTurn;
  if(!doc._goalActive || !turn || doc._goalProgress?.turn===turn ||
     !/^<codex_internal_context source="goal">/.test(msg.text))return;
  const startedAt=Date.parse(msg.ts);
  if(!Number.isFinite(startedAt))return;
  const requestId=createHash('sha256').update(doc.id+':goal:'+turn).digest('hex').slice(0,24);
  // Count actual native continuations, never tool calls or repeated goal updates.
  const previous=doc._goalIteration ?? doc._goalProgress?.iteration ?? (doc._goalProgress?1:0);
  const iteration=doc._goalIteration=previous+1;
  doc._goalProgress={requestId,turn,startedAt,iteration,agent:'codex',channel:'goal',toolCountsVersion:2,
    status:'running',percent:null,message:'Codex 목표 작업 진행 중',history:[]};
}
// Count actual calls in the native turn. Do not retain tool names, input or output.
function goalActivity(doc,e) {
  const row=doc._goalProgress;
  if(!row || row.endedAt || row.turn!==doc._codexTurn || doc._smart?.turn===row.turn)return;
  const at=Date.parse(e.timestamp);
  const counts=require('./chat-progress-activity').countTool(row,at);
  if(!counts)return;
  const plan=doc._work?.plan;
  const changed=plan && (row.steps?.done!==plan.done || row.steps?.total!==plan.total);
  const next={...row,...counts};
  if(changed){
    next.steps={...plan,at};
    next.history=[...row.history,{at,percent:null,message:'계획 '+plan.done+'/'+plan.total+' 완료'}].slice(-32);
  }
  // Coalesce notifications during rapid tool calls. Polls can still read the latest count.
  if(changed || !row.publishedAt || at-row.publishedAt>=10000)doc._goalProgress={...next,publishedAt:at};
  else Object.assign(row,next);
}
// An old index counted function_call only. Recover the active turn once from
// timestamped tool rows already in memory, without reopening the rollout.
function restoreGoalTools(doc,goal){
  if(goal.toolCountsVersion || goal.endedAt || !Array.isArray(doc.msgs))return;
  const {turn,startedAt}=goal;
  const replay={_codexTurn:turn,_goalProgress:{turn,startedAt}};
  const times=[];
  for(let i=doc.msgs.length-1;i>=0;i--){
    const m=doc.msgs[i];
    if(Date.parse(m.ts)<startedAt)break;
    if(m.role==='assistant' && /^⚙ (?!\[)/.test(m.text))times.push(m.ts);
  }
  for(const timestamp of times.reverse())goalActivity(replay,{timestamp});
  const {tools,bins,activityAt}=replay._goalProgress;
  if(tools>(goal.tools||0))Object.assign(goal,{tools,bins,activityAt});
  goal.toolCountsVersion=2;
}
function goalRow(doc,latest){
  const goal=doc?._goalProgress;
  if(!goal || goal.startedAt<=(latest?.startedAt||0) ||
    (!goal.endedAt && goal.turn!==doc._codexTurn)) return;
  if(doc._smart?.turn===goal.turn && doc._smart.id===latest?.requestId)return;
  restoreGoalTools(doc,goal);
  const {turn,...row}=goal;
  if(doc._goalActive && row.status==='unverified' && row.reason==='report')row.continuing=true;
  return row;
}
module.exports={goalEvent,goalTurn,goalRow,goalActivity};
