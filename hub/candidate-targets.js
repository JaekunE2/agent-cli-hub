'use strict';

function accounts(hub,cli) {
  if (!['claude','codex','agy'].includes(cli))return [];
  return (hub.projectAccounts?.list(cli)||[]).filter(x=>!x.id.startsWith('agyswap:'));
}

function choose(hub,target,account) {
  if (!target)throw Error('실행할 후보를 확인하세요.');
  if(!account || account==='default')return target;
  if(!accounts(hub,target.cli).some(x=>x.id===account))throw Error('선택한 CLI 계정을 찾을 수 없습니다.');
  return {...target,accountId:account};
}

function targets(hub,options,input) {
  const ids=input.candidates;
  if(!Array.isArray(ids) || ![2,3].includes(ids.length))throw Error('후보 2~3개를 선택하세요.');
  const rows=ids.map((id,i)=>{
    const extra=input.variants?.[i];
    const target=choose(hub,options.find(t=>t.id===id),extra?.account);
    const direction=extra?.direction ?? '';
    if(typeof direction!=='string'||direction.length>500)throw Error('후보별 지시는 500자까지 입력하세요.');
    return {...target,direction:direction.trim()};
  });
  for(const row of rows){
    const same=rows.filter(r=>r.id===row.id && r.accountId===row.accountId);
    if(same.length>1 && (!row.direction || same.some(r=>r!==row && row.direction===r.direction)))
      throw Error('같은 모델과 계정으로 비교할 때는 후보마다 다른 지시를 입력하세요.');
  }
  return rows;
}
module.exports={accounts,choose,targets};
