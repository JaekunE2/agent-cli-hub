'use strict';

module.exports = async function sessionAction(git, {action, value, branch,term}, {local,remote,saves,shared,dirty}) {
  if (action === 'fetch') return git('fetch','origin');
  if (shared) throw Error('다른 세션이 같은 작업 폴더를 사용합니다. 독립 브랜치에서 새 작업을 시작하세요.');
  if (action === 'stash' && dirty) return git('stash','push','-u','-m','Hub t:'+term);
  if (dirty) throw Error('현재 변경을 먼저 커밋하거나 임시 보관하세요.');
  if (action === 'apply' && saves.some(s=>s.id===value)) return git('stash','apply',value);
  if (action === 'pull' && branch) return git('pull','--ff-only','--no-rebase','--no-autostash');
  if (typeof value !== 'string' || !value || value.startsWith('-') || value === 'HEAD' || value.length>240)
    throw Error('대상 브랜치를 확인하세요.');
  if (action === 'create') {
    await git('check-ref-format','refs/heads/'+value);
    return git('switch','-c',value);
  }
  if (action === 'track' && remote.includes(value)) return git('switch','--track','origin/'+value);
  if (local.includes(value) && branch !== value) {
    if (action === 'switch') return git('switch','--no-guess','--',value);
    if (action === 'merge' && branch) return git('merge','--ff-only','--no-autostash','refs/heads/'+value);
  }
  throw Error('대상 브랜치와 작업을 다시 확인하세요.');
};
