'use strict';
const {check}=require('./preview-check');
function validate(b) {
  if (!Array.isArray(b.actions) || b.actions.length>30 || typeof b.expected!=='string' ||
      !b.expected.trim() || b.expected.length>200) throw Error('확인할 문구와 최대 30개 동작을 입력하세요.');
  return b.actions.map((a,i)=>{
    if (!a || !['click','fill'].includes(a.type) || typeof a.selector!=='string' ||
        !a.selector.trim() || a.selector.length>300 ||
        a.type==='fill' && (typeof a.text!=='string' || a.text.length>500)) throw Error((i+1)+'번째 동작을 확인하세요.');
    return {type:a.type,selector:'css='+a.selector,...(a.type==='fill' && {text:a.text})};
  });
}

async function scenario(run,history,videos) {
  let report;
  try {
    run.recipe={actions:run.actions,expected:run.scope.expected};
    report=history.save(run,await check(run,run.scope.expected));
  } finally {
    await run.close(require('node:path').join(videos,run.id+'.webm'));
    history.video(run);
  }
  return {...report,video:!!run.video};
}
module.exports={validate,scenario};
