'use strict';
const {randomUUID}=require('node:crypto');
const {openPreview,chromiumEngine}=require('./preview-browser');
const {validate}=require('./preview-scenario');
const {check}=require('./preview-check');
const {cleanWorkspaceCommit}=require('./project-verification');

function steps({actions,selector,expected}) {
  return validate({expected,actions:actions ?? (selector?[{type:'click',selector}]:[])});
}

function instructions(screen) {
  const {entry,expected,selector,actions}=screen;
  return JSON.stringify({entry,expected,selector,actions:actions?.map(({type,selector})=>({type,selector}))});
}

function settings(input) {
  if(input===undefined)return;
  const {entry,selector='',expected}=input||{};
  if(typeof entry!=='string' || entry.length>260 || !/\.html$/i.test(entry)
    || entry.split('/').some(p=>!p || /^[. ]|[\\:\x00-\x1f?#]|[. ]$/.test(p))
    || typeof selector!=='string') throw Error('HTML 시작 파일을 선택하세요.');
  if(input.actions!==undefined && (!Array.isArray(input.actions) || selector || !input.actions.length))
    throw Error('클릭할 요소 또는 기록한 동작 중 하나를 선택하세요.');
  const actions=steps(input);
  chromiumEngine();
  return {entry,selector,expected:expected.trim(),...(input.actions && {
    actions:actions.map(a=>({...a,selector:a.selector.slice(4)}))
  })};
}

const historyKey=(history,run,row)=>history.key(row.dir,{
  ...run.chatScope || {project:run.project,task:run.task},candidate:row.id
});

async function verify(hub,run,row) {
  const {entry,expected}=run.screen;
  const history=require('./preview-history')(hub.baseDir);
  const key=historyKey(history,run,row);
  const actions=steps(run.screen);
  if(await cleanWorkspaceCommit(row.dir)!==row.commit) throw Error('검증 후 후보 폴더가 바뀌었습니다. 다시 비교하세요.');
  const preview=await openPreview(row.dir,entry);
  try {
    Object.assign(preview,{id:randomUUID(),key,actions});
    const results=await check(preview,expected);
    if(await cleanWorkspaceCommit(row.dir)!==row.commit)throw Error('검증 후 후보 폴더가 바뀌었습니다. 다시 비교하세요.');
    const {id,passed,devices}=history.save(preview,results);
    row.screen={id,passed,devices};
    row.check=passed && (!run.path || row.check==='pass')?'pass':'fail';
  } finally {await preview.close();}
}

module.exports={settings,verify,instructions};
