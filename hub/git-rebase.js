'use strict';

module.exports=async function handle(git,input,state) {
  const {action,value,branch}=input;
  const {rebase,conflicts,local,dirty}=state;
  if (['ours','theirs','resolved'].includes(action)) {
    const file=conflicts.find(f=>f.name===value);
    if (!file?.version || file.version!==input.version)
      throw Error('파일이 바뀌었습니다. 다시 확인하세요.');
    if (action==='resolved' && file.markers) throw Error('파일에 충돌 표시가 남아 있습니다.');
    if (action!=='resolved')
      await git('--literal-pathspecs','checkout','--'+action,'--',file.name);
    await git('--literal-pathspecs','add','--',file.name);
    return;
  }
  if (rebase) {
    if (action==='abort') return git('rebase','--abort');
    if (action==='continue' && !conflicts.length) return git('rebase','--continue');
    throw Error('진행 중인 리베이스를 먼저 처리하세요.');
  }
  if (action==='rebase' && !dirty && branch && branch!==value && local.includes(value)) {
    await git('rebase','--no-autostash','--no-update-refs','--rebase-merges','refs/heads/'+value);
    return;
  }
  throw Error('충돌과 변경 파일, 대상 브랜치를 확인하세요.');
};
