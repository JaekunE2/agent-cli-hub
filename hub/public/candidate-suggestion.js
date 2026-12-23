'use strict';

function suggestedCandidates(text) {
  const draft=text.trim();
  if(!draft || draft.length>5000 || /^[/@]/.test(draft))return;
  if(typeof refinementIntent==='function' && refinementIntent(draft))return {refine:true};
  const agents=[];
  for(const m of draft.matchAll(/\bcodex\b|코덱스|\bclaude\b|클로드|\bagy\b|\bantigravity\b|안티그래비티/gi)){
    const cli=/codex|코덱스/i.test(m[0])?'codex':/claude|클로드/i.test(m[0])?'claude':'agy';
    if(!agents.includes(cli))agents.push(cli);
  }
  const number=draft.match(/([23두세])\s*(?:가지|개|종|안)|(?:two|three)\s+(?:designs|versions|variants)/i);
  const variants=number && /디자인|시안|개선안|구현|버전|후보|designs|versions|variants/i.test(draft);
  if(!variants && !(agents.length>1 && /각각|비교|병렬|compare/i.test(draft)))return;
  if(!/해|줘|주세|보여|만들|비교|구현|compare|create|show|build/i.test(draft))return;
  return {agents,count:agents.length===3 || /^[3세]|^three/i.test(number?.[0]||'')?3:2};
}

function candidateSuggestion(row,scope,onAccepted) {
  if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))return;
  const button=document.createElement('button');
  button.type='button';
  button.hidden=true;
  button.className='ghost btn-sm';
  button.textContent='여러 에이전트로 비교';
  row.before(button);
  let draft='';
  button.onclick=()=>{
    const target=scope();
    if(target && suggestedCandidates(draft))openProjectCandidates(null,null,target,draft.trim(),onAccepted);
  };
  return text=>{
    if(draft===text)return;
    draft=text;
    const intent=suggestedCandidates(text);
    const hidden = !intent || !scope();
    if (button.hidden !== hidden) button.hidden = hidden;
    if (hidden) return;
    const label = intent.refine ? '원하는 부분만 조합' : '여러 에이전트로 비교';
    if (button.textContent !== label) button.textContent = label;
  };
}

function suggestCandidateOptions(form,options,draft) {
  const intent=suggestedCandidates(draft);
  if(!intent || intent.refine)return;
  const available=options.map(o=>o.id).filter(id=>['codex','claude','agy'].includes(id));
  const ids=[...new Set([...intent.agents,...available])].filter(id=>available.includes(id));
  for(const [i,name] of ['first','second','third'].entries()){
    if(i<intent.count && ids[i])form.elements[name].value=ids[i];
  }
}
