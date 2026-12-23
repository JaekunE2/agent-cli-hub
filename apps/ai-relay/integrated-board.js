import {$,choices,names,syncFollow} from './integrated-form.js'
export function record(j){
  return ['# 통합 AI 사용 · '+j.status,j.team||'',j.goal,...j.steps.map(r=>
    (r.question&&r.question!==j.goal?'## 후속 질문\n\n'+r.question+'\n\n':'')+'## '+r.title+' · '+names[r.by]+' · '+(r.state||'대기')+'\n\n'+(r.result||r.feedback||''))].join('\n\n')
}
export function paint(j,request){
  const rows=j.steps||j.preview||['자료 조사','초안 작성','G1 중간 검수','최종본 작성','G2 최종 검수'].map(title=>({title}))
  const count=rows.filter(r=>r.result).length
  $('flowStatus').textContent=j.status||'준비'
  $('flowProgress').hidden=j.mode==='discussion'||j.preview?.at(-1)?.title==='토의 정리'
  $('flowProgress').max=rows.length
  $('flowProgress').value=count
  $('flowGoal').textContent=[j.team,j.goal].filter(Boolean).join(' · ')||'목표와 담당 AI를 정해 시작하세요.'
  $('flowCount').textContent=$('flowProgress').hidden?(j.running?'토의 진행 중':j.status==='토의 완료'?'토의 결과':'토의 기록'):'단계 완료 '+count+' / '+rows.length
  const steps=$('flowSteps'),controls=$('flowControls')
  const toggle=$('flowTranscript')
  toggle.hidden=j.mode!=='discussion'
  if(!j.id||steps.dataset.job!==j.id){
    steps.replaceChildren()
    delete toggle.dataset.collapsed
    steps.dataset.job=j.id||''
    toggle.setAttribute('aria-expanded','false')
  }
  function display(open){
    toggle.setAttribute('aria-expanded',String(open))
    toggle.textContent=open?'토의 내용 접기':'토의 내용 보기'
  }
  const expanded=toggle.getAttribute('aria-expanded')==='true'
  display(expanded)
  toggle.onclick=()=>{
    const open=toggle.getAttribute('aria-expanded')!=='true'
    if(open)delete toggle.dataset.collapsed
    else toggle.dataset.collapsed='yes'
    display(open)
    for(const box of steps.children)box.open=open
  }
  rows.forEach((r,i)=>{
    const previous=steps.children[i]
    const box=previous||document.createElement('details')
    const title=box.querySelector('summary')||document.createElement('summary')
    title.textContent=(i+1)+' · '+r.title+(r.by?' · '+names[r.by]:'')
    const badge=document.createElement('span')
    badge.textContent=r.state||'대기'
    title.append(badge)
    const body=box.querySelector('pre')||document.createElement('pre')
    const text=r.result||r.feedback||(!toggle.hidden&&r.state&&!r.failed&&j.running?'답변이 도착하면 여기에 표시됩니다.':r.state||'대기 중')
    if(body.textContent!==text)body.textContent=text
    box.dataset.stage=r.failed?'fail':r.result?'ok':r.state?'live':'wait'
    const arrived=box.dataset.answered!=='yes'&&r.result
    box.dataset.answered=r.result?'yes':'no'
    if(r.question&&i>0)title.prepend(r.question+' · ')
    if(!previous){
      box.append(title,body)
      box.open=expanded
      steps.append(box)
    }
    if(arrived&&r.title==='토의 정리'&&i===rows.length-1&&!toggle.dataset.collapsed)box.open=true
  })
  controls.replaceChildren()
  function action(label,op,pick){
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=()=>{
      if(op==='resume'&&j.status==='확인 필요'&&!confirm('기존 전송을 확인하세요. 미완료 단계를 다시 보낼까요?'))return
      request({op,by:pick?.value})
    }
    controls.append(button)
  }
  if(j.status==='토의 완료'){
    const input=document.createElement('textarea'),send=document.createElement('button')
    input.placeholder='예: 합의한 기능 중 모바일에서 먼저 바꿀 것은?'
    input.setAttribute('aria-label','후속 질문')
    input.id='flowQuestion'
    input.oninput=syncFollow
    input.maxLength=500
    const recipients=document.createElement('small')
    recipients.id='flowRecipients'
    send.id='flowFollow'
    send.onclick=()=>$('flowMembers').hidden?$('flowTalk').click():input.value.trim()?request({op:'follow',after:rows.length,question:input.value.trim()}):input.focus()
    const more=document.createElement('button')
    more.textContent='계속 토의'
    more.onclick=()=>request({op:'follow',after:rows.length,question:'직전 정리에서 남은 쟁점과 반례를 중심으로 더 깊게 토의하세요.',members:j.members,account:j.account,adaptive:document.querySelector('[name=adaptive]').checked})
    controls.append(recipients,input,send,more)
    syncFollow()
  }else if(j.running){
    if(j.mode==='discussion'&&j.adaptive&&!j.finish&&!j.stop&&!j.pause)action('이번 의견 후 정리','finish')
    if(!j.pause&&!j.stop)action('단계 후 일시정지','pause')
    if(!j.stop)action('추가 전달 중지','stop')
  }else if(j.status==='승인 대기')action('최종본 승인 · 완료','approve')
  else if(['일시정지','확인 필요'].includes(j.status)){
    const row=rows.find(r=>!r.result)
    const pick=choices(row.by)
    const label=document.createElement('label')
    label.textContent=row.title+' 담당'
    label.append(pick)
    controls.append(label)
    action('이어서 실행','resume',pick)
  }
  $('flowOutput').hidden=!count
}
