'use strict';
// Group selections that share a server, and omit checks covered by a requested suite.
module.exports=names=>{
  const pending=new Set(names);
  const focused={
    'http-input':['relay-ui','--input-only'],
    'work-summary':['relay-ui','--work-only'],
    'history-search':['history','--search-only'],
    'smart-health':['relay-ui','--smart-only'],
    goal:['history','--goal-only'],
    'session-groups':['sessions','--group-only'],
    'store-export':['store','--export-only'],
    'store-app':['store','--app-only'],
    'store-catalog':['store','--catalog-only'],
    'store-action':['store','--action-only'],
    'store-settings':['store-ui','--settings-only']
  };
  const actions=['command','account','model','terminal'].filter(n=>pending.delete('store-'+n));
  if(actions.length&&!pending.has('store-action')){
    pending.add('store-action');
    focused['store-action'].push(...actions);
  }
  for(const [name,[suite]] of Object.entries(focused))if(pending.has(suite))pending.delete(name);
  // These are independent of the default store UI scenarios.
  focused.converter=['relay-ui','--kit-only'];
  focused['git-branch']=['relay-ui','--git-only','--target-only','--branch-only'];
  focused['git-sync']=['relay-ui','--git-only','--target-only','--branch-only','--sync-only'];
  focused['git-trees']=['relay-ui','--git-write-only','--trees-only'];
  focused['git-ui']=['relay-ui','--git-only','--target-only','--git-ui-only'];
  focused['git-backup']=['relay-ui','--git-write-only','--checkpoint-only'];
  focused['smart-agents']=['history','--smart-agents'];
  focused['history-work']=['history','--work-only'];
  focused['git-range']=['relay-ui','--git-write-only','--range-only'];
  focused['git-target']=['relay-ui','--git-only','--target-only'];
  focused['code-ui']=['relay-ui','--code-only','--code-ui'];
  focused['session-checks']=['lifecycle','--checks'];
  focused['session-agy']=['lifecycle','--agy'];
  focused['session-usage']=['lifecycle','--usage'];
  focused['send-trace']=['lifecycle','--trace'];
  focused['lifecycle-recovery']=['lifecycle','--recovery'];
  focused['memory-relay']=['relay-ui','--memory-only'];
  focused['backup-parallel']=['backup','--parallel'];
  focused['session-reference']=['backup','--reference'];
  focused['artifact-reviews']=['relay-ui','--artifacts-only'];
  focused.code=['relay-ui','--code-only'];
  focused['git-view']=['relay-ui','--git-only'];
  focused.window=['relay-ui','--surfaces-only','--window-only'];
  focused.surfaces=['relay-ui','--surfaces-only'];
  focused['project-behavior']=['projects','--behavior-only'];
  focused['project-options']=['projects','--options-only'];
  focused['project-edit']=['projects','--edit-only'];
  focused['binding-restart']=['launch','--binding-restart'];
  focused['project-auto']=['launch','--project-only','--auto-only'];
  focused['project-start']=['launch','--project-only'];
  focused['project-retry']=['launch','--project-only','--retry-only'];
  focused['project-fresh']=['launch','--project-only','--fresh-check'];
  focused['project-tier']=['launch','--project-only','--tier-check'];
  focused['project-folders']=['projects','--folders-only'];
  focused.binding=['launch','--binding-only'];
  focused['schedule-folder']=['launch','--schedule-only'];
  focused.approval=['chat-send','--approval-only'];
  focused['chat-relay']=['relay','--chat-only'];
  focused['session-relay']=['relay','--session-only'];
  focused['approval-relay']=['relay','--approval-only'];
  if(pending.has('chat-relay'))pending.delete('approval-relay');
  focused['store-action-ui']=['store-ui','--action-only'];
  focused['store-poll']=['store-ui','--poll-only'];
  const imports=new Set(['import','resume-import','import-projects','installed','import-guards']);
  if(pending.has('import'))for(const test of imports)pending.add(test);
  if(pending.delete('import-data'))pending.add('import');
  return {pending,focused,imports};
};
