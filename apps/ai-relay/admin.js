import {mentions,inputHistory} from './team.js'
const $=id=>document.getElementById(id)
const form=document.querySelector('form')
function mode(){
  const vpn=$('mode').value==='vpn'
  const agents=[$('dots').checked?'닷':'',$('muse').checked?'Muse 계정 '+$('account').value:''].filter(Boolean)
  $('scope').textContent='허용 대상 · '+(agents.join(' / ')||'없음')
  $('nic').hidden=!vpn
  $('account').disabled=!$('muse').checked
  $('note').textContent=vpn?'Tailscale, WireGuard, NetBird 등 설치된 VPN의 주소를 선택하세요. 일반 LAN을 선택하면 같은 LAN에서도 접근할 수 있습니다.':
    '127.0.0.1에만 수신합니다. 외부 주소와 공개 포트는 별도 프록시에서 설정하세요.'
}
function show(s){
  for(const [id,v] of Object.entries(s.config)){
    if(typeof v==='boolean')$(id).checked=v
    else $(id).value=v
  }
  const list=$('address')
  list.replaceChildren(new Option('인터페이스 선택',''))
  for(const i of s.interfaces)list.add(new Option(i.name+' · '+i.address,i.address))
  list.value=s.config.address
  if(!list.value&&!s.config.enabled){
    const vpn=s.interfaces.find(i=>/tailscale|wireguard|netbird|zerotier/i.test(i.name))
    list.value=vpn?.address||''
  }
  $('password').value=''
  $('password').placeholder=s.protected?'비워 두면 기존 암호 유지':'16자 이상'
  $('status').textContent=s.active?'허용 중':'꺼짐'
  $('off').hidden=!s.active
  if(s.warning||!key)$('remote').open=true
  $('live').textContent=s.active?'https://'+s.config.address+':'+s.config.port+'  ·  '+[s.config.muse?'Muse '+s.config.account:'',s.config.dots?'Dots':''].filter(Boolean).join(' · '):'외부 요청을 받지 않습니다.'
  $('cert').hidden=!s.active
  document.querySelector('code').textContent=s.fingerprint||''
  $('ports').textContent='기본값 9443 · 피클 공개 포트와 Hub 접속 포트는 별도로 관리합니다.'
  mode()
}
async function run(action){
  const settings={enabled:$('enabled').checked,port:+$('port').value,
    mode:$('mode').value,address:$('address').value,account:+$('account').value,
    muse:$('muse').checked,dots:$('dots').checked}
  const result=$('result')
  result.textContent='처리 중…'
  $('off').disabled=true
  const controls=[...form.elements].filter(el=>el.type!=='button'||el.id==='test'||el.id==='off')
  for(const el of controls)el.disabled=true
  try{
    const r=await fetch('./api',{method:'POST',headers:{'x-ai-relay':'1','content-type':'application/json'},
      body:JSON.stringify({action,settings,value:action==='apply'?$('password').value:undefined})})
    const s=await r.json()
    if(!r.ok)throw Error(s.error||'요청 실패')
    if(s.results){
      if(key&&s.results.muse==='준비됨'){
        try{
          const res=await fetch(location.origin+'/app-muse-dots/'+key+'/connection',{method:'POST',
            headers:{'Content-Type':'application/json','X-Muse-Dots':'1','X-Muse-Account':String(settings.account)},
            signal:AbortSignal.timeout(2500)})
          const link=await res.json()
          if(link.connected===false)s.results.muse='실시간 연결 불가 · '+link.reason
        }catch{}
      }
      $('ms').textContent=s.results.muse
      $('ds').textContent=s.results.dots
      result.textContent='포트 '+s.port+' · 닷 '+s.results.dots+' · Muse '+s.results.muse
    }else{
      show(s)
      result.textContent=s.warning||(action==='state'?'':'설정을 적용했습니다.')
    }
  }catch(e){result.textContent=e.message}
  finally{for(const el of controls)el.disabled=false;$('off').disabled=false;mode()}
}
form.onchange=()=>{
  mode()
  $('ms').textContent='선택한 계정의 현재 Chrome 대화를 사용합니다.'
  $('ds').textContent='기본 닷 대화만 사용하며 Hub 세션은 자동 첨부하지 않습니다.'
  $('result').textContent='변경 사항을 적용하려면 설정 적용을 누르세요.'
}
form.onsubmit=e=>{e.preventDefault();run('apply')}
$('defaultPort').onclick=()=>{$('port').value='9443';$('port').oninput();form.onchange();$('port').focus()}
$('port').oninput=()=>{const n=Number($('port').value);$('port').setCustomValidity([4791,4792,4789,7792,7794,7795].includes(n)?'내부 서비스에서 사용 중인 포트입니다.':'')}
$('test').onclick=()=>run('test')
$('off').onclick=()=>run('off')
const key=location.pathname.match(/^\/app-ai-relay\/([^/]+)\//)?.[1]
$('pickleTab').hidden=!key||window.top===window||!parent.pickleChat
const tabs=[...document.querySelectorAll('nav [role=tab]:not([hidden])')]
if(window.top===window&&!key&&!location.search.includes('settings')){
  location.replace($('direct').querySelector('a').href)
}
if(window.top!==window){
  document.querySelector('nav h1').hidden=true
  if(key){
    const host=window.top.document.documentElement
    const applyTheme=()=>{
      const styles=getComputedStyle(host)
      const root=document.documentElement
      for(const prop of ['bg','text','line','accent','panel','panel2','muted','accent-fill','on-accent','line-strong']){
        const value=styles.getPropertyValue('--'+prop)
        if(value)root.style.setProperty(prop==='panel'?'--surface':'--'+prop,value)
      }
      root.style.colorScheme=styles.colorScheme
    }
    applyTheme()
    const observer=new MutationObserver(applyTheme)
    observer.observe(host,{attributes:true,attributeFilter:['data-theme','style','class']})
    window.addEventListener('pagehide',()=>observer.disconnect(),{once:true})
  }
}
const sources=[key&&'/api/dots/app?t='+key,key?'/app-muse-dots/'+key+'/':'http://127.0.0.1:4791/']
const embedded=!!key&&parent!==window
const groups=Array.from($('settingsTabs').children)
const activeGroup=()=>groups.find(t=>t.getAttribute('aria-selected')==='true')
function selectGroup(tab){
  for(const button of groups){
    const active=button===tab
    button.setAttribute('aria-selected',String(active))
    button.tabIndex=active?0:-1
    $(button.getAttribute('aria-controls')).hidden=!active
  }
  $('applyRow').hidden=$('result').hidden=tab===$('prefPickle')
  $('configPanel').scrollTop=0
  localStatus()
}
groups.forEach((tab,i)=>{
  tab.onclick=()=>selectGroup(tab)
  tab.onkeydown=e=>{
    const n=groups.length
    const j={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key]
    if(j===undefined)return
    e.preventDefault()
    groups[j].focus()
    selectGroup(groups[j])
  }
})
form.addEventListener('invalid',e=>{
  const panel=e.target.closest('[role=tabpanel]')
  if(panel&&panel.hidden)selectGroup($(panel.getAttribute('aria-labelledby')))
  if($('remote').contains(e.target))$('remote').open=true
},true)
async function showGateway(p){
  $('pkGateway').hidden=false
  $('pkToggle').hidden=$('pkLink').hidden=true
  const msg=$('pkGatewayState')
  $('pkRoute').textContent=p.viaRelay?'등록 포트 '+p.publicPort+' /pickle → 게이트웨이 7795 → 피클 '+p.localPort:'피클 수신 '+p.localPort+' · '+(p.publicPort?'별도 공개 포트 '+p.publicPort:'공개 주소 없음')
  if(p.localPort!==7792){msg.textContent='릴레이 연결에는 피클 수신 포트 7792가 필요합니다.';return}
  msg.textContent='공개 상태 확인 중…'
  try{
    const s=await parent.hubPickleFunnel()
    msg.textContent=s.blocked?'443 사용 중 · 기존 경로 유지':s.active?(s.ready?'Tailscale Funnel 켜짐':'443 등록됨 · 게이트웨이 확인 필요'):'Tailscale Funnel 꺼짐'
    if(s.blocked||s.active&&!s.ready)return
    $('pkToggle').hidden=false
    $('pkToggle').textContent=s.active?'443 공개 끄기':'443 공개 켜기'
    $('pkToggle').onclick=()=>changeGateway(s.active?'off':'on')
    $('pkLink').hidden=!s.active||p.viaRelay&&p.publicPort===443
  }catch{msg.textContent='실시간 제어는 Hub 서버 재시작 후 Hub PC에서 사용할 수 있습니다.'}
}
async function changeGateway(action){
  $('pkToggle').disabled=$('pkLink').disabled=true
  try{await parent.hubPickleFunnel(action);await localStatus()}
  catch{$('pkGatewayState').textContent='변경을 확인하지 못했습니다. 상태를 갱신하세요.'}
  finally{$('pkToggle').disabled=$('pkLink').disabled=false}
}
$('pkLink').onclick=()=>changeGateway('link')
$('gatewayShortcut').onclick=()=>{selectGroup($('prefPickle'));$('prefPickle').focus()}
async function localStatus(){
  const id=activeGroup().id
  $('pair').textContent=embedded?'Muse 계정 '+(sessionStorage.getItem('relay.muse')||1)+' · 대화창에서 변경':'Hub에서 변경할 수 있습니다.'
  $('gatewayShortcut').hidden=$('dotSetup').hidden=$('manageRelay').hidden=$('museSetup').hidden=$('museLogin').hidden=!embedded
  if(id==='prefPickle'){
    const host=embedded&&parent.pickleChat
    $('pkSetup').disabled=$('pkPermissions').disabled=!host?.settings
    $('refreshLocal').hidden=!host?.preferences
    $('openPickle').disabled=!host
    if(!host?.preferences){
      $('pkLinkState').textContent='Hub에서 피클 플러그인을 확인하세요.'
      $('inbox').textContent=$('pkAccess').textContent='연결 필요'
      return
    }
    $('refreshLocal').disabled=true
    try{
      const p=await host.preferences()
      void showGateway(p)
      $('pkLinkState').textContent=p.listening?(p.external?'수신 중 · 외부 주소 등록됨':'수신 중 · 로컬 주소'):'수신 꺼짐'
      $('pkAccess').textContent='세션 생성 · '+p.mode+(p.share?' / 전체 공유 켜짐':' / 전체 공유 꺼짐')
      $('inbox').textContent='대기 '+p.waiting+' · 진행 '+p.doing+' · 승인 요청 '+p.asks
    }catch{
      $('pkLinkState').textContent='상태 조회 실패 · 다시 확인하세요.'
      $('pkAccess').textContent=$('inbox').textContent='확인 불가'
    }finally{$('refreshLocal').disabled=false}
    return
  }
  if(id!=='prefDot'||!embedded)return
  $('relaySummary').textContent='확인 중…'
  $('issues').hidden=true
  try{
    const s=await parent.hubPickleStatus()
    $('relaySummary').textContent=s.health+(s.limit?' · 최대 '+s.limit+'왕복':'')
    const messages=[]
    if(s.user)messages.push('직접 대화로 일시정지 '+s.user+'건')
    if(s.uncertain)messages.push('전달 확인 필요 '+s.uncertain+'건')
    const rest=s.paused-s.user-s.uncertain
    if(rest)messages.push('기타 일시정지 '+rest+'건')
    $('issues').textContent=messages.join(' · ')
    $('issues').hidden=!messages.length
  }catch{
    $('relaySummary').textContent='상태 확인 실패'
  }
}
$('pairHelp').onclick=()=>{
  $('pairNote').hidden=!$('pairNote').hidden
  $('pairHelp').setAttribute('aria-expanded',String(!$('pairNote').hidden))
}
$('refreshLocal').onclick=localStatus
$('openPickle').onclick=()=>{
  if(!$('pickleTab').hidden){
    if(query.has('compact'))parent.openRelayFloat('pickle')
    else switchTo($('pickleTab'))
    return
  }
  if(!query.has('compact'))parent.select({kind:'pickle'})
}
function openPicklePrefs(section){
  if(query.has('compact')){
    const source=section==='connection'?$('pkSetup'):$('pkPermissions')
    return parent.openPickleFloatPrefs(section,()=>{localStatus();source.focus()})
  }
  parent.pickleChat.settings(section)
}
$('pkSetup').onclick=()=>openPicklePrefs('connection')
$('pkPermissions').onclick=()=>openPicklePrefs('permissions')
const restartButton=$('museRestart')
restartButton.disabled=!embedded
if(!embedded)$('museState').textContent='Hub의 AI 대화 → 설정 → Muse에서 재시작하세요.'
restartButton.onclick=async()=>{
  const state=$('museState')
  restartButton.disabled=true
  state.textContent='Muse 재시작 중…'
  const request=async(path,options={})=>{
    const response=await fetch(location.origin+'/api/apps/muse-dots/'+path,{...options,
      headers:{'x-token':decodeURIComponent(key),'content-type':'application/json'},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)})
    if(!response.ok)throw Error()
    return response.json()
  }
  try{
    let {run}=await request('run',{method:'POST',body:JSON.stringify({actionId:'restart'})})
    for(let i=0;run?.status==='running'&&i<50;i++){
      await new Promise(resolve=>setTimeout(resolve,600))
      run=(await request('runs')).runs.find(row=>row.runId===run.runId)
    }
    if(run?.status==='ok')state.textContent='Muse 서버가 준비됐습니다.'
    else if(run?.stderr?.includes('구버전'))state.textContent='구버전입니다. 기존 Muse 서버를 한 번 직접 종료한 후 이 버튼을 다시 누르세요.'
    else if(run?.stderr?.includes('전용 Chrome 창'))state.textContent='Muse 전용 Chrome 창을 닫은 뒤 다시 시도하세요.'
    else if(run?.stderr?.includes('작업이 끝난'))state.textContent='Muse 작업이 끝난 뒤 다시 시도하세요.'
    else throw Error()
  }catch{state.textContent='재시작을 확인하지 못했습니다. Hub 앱에서 Muse 버전(0.2.3 이상)과 실행 기록을 확인하세요.'}
  finally{restartButton.disabled=false}
}
$('museSetup').onclick=()=>openMuse(false)
$('museLogin').onclick=()=>openMuse(true)
function openMuse(signIn){
  const compact=query.has('compact')
  if(compact)parent.openRelayFloat('muse')
  else switchTo($('museTab'))
  const frame=compact?parent.document.querySelector('#dotsFloat iframe[title="Muse"]'):$('musePanel').querySelector('iframe')
  if(!frame)return
  function open(){
    const doc=frame.contentDocument,login=doc?.getElementById('login')
    if(!login?.onclick)return false
    const account=doc.getElementById('account')
    if(!signIn){account.focus();return true}
    if(!login.disabled){login.click();return true}
    const state=doc.getElementById('state')
    if(state.textContent!=='불러오는 중'){
      state.scrollIntoView({block:'nearest'})
      return true
    }
    const observer=new MutationObserver(()=>{
      if(login.disabled)return
      observer.disconnect()
      if(frame.getClientRects().length)login.click()
    })
    observer.observe(login,{attributes:true,attributeFilter:['disabled']})
    return true
  }
  if(!open())frame.addEventListener('load',open,{once:true})
}
$('dotSetup').onclick=()=>openDotPrefs(true)
$('manageRelay').onclick=()=>openDotPrefs(false)
function openDotPrefs(setup){
  const compact=query.has('compact')
  if(compact)parent.openRelayFloat('dot')
  else switchTo($('dotTab'))
  const frame=compact?parent.document.querySelector('#dotsFloat [data-df-frame]'):$('dotPanel').querySelector('iframe')
  function open(){
    const doc=frame.contentDocument
    const toggle=doc.getElementById(setup?'btnToggleSettings':'btnToggleInsights')
    if(!toggle||!toggle.onclick)return false
    if(toggle.getAttribute('aria-expanded')!=='true')toggle.click()
    doc.getElementById(setup?'settingsPanel':'relayBox').scrollIntoView({block:'nearest'})
    doc.getElementById(setup?'btnAutoSetup':'btnCheckRelay').focus()
    return true
  }
  if(!open())frame.addEventListener('load',open,{once:true})
}
function switchTo(tab){
  if(tab.id==='configTab')localStatus()
  if(tab.id==='pickleTab')openPickleChat()
  tabs.forEach((button,i)=>{
    const active=tab===button
    const panel=$(button.getAttribute('aria-controls'))
    button.setAttribute('aria-selected',String(active))
    button.tabIndex=active?0:-1
    panel.hidden=!active
    if(active&&sources[i]&&!panel.querySelector('iframe')){
      const frame=document.createElement('iframe')
      frame.title=button.textContent
      const url=new URL(sources[i],location.origin)
      url.searchParams.set('theme',new URLSearchParams(location.search).get('theme')||'auto')
      frame.src=url.href
      panel.replaceChildren(frame)
    }
  })
}
tabs.forEach((tab,i)=>{
  tab.onclick=()=>switchTo(tab)
  tab.onkeydown=e=>{
    const n=tabs.length
    const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key]
    if(next===undefined)return
    e.preventDefault()
    tabs[next].focus()
    switchTo(tabs[next])
  }
})
const query=new URLSearchParams(location.search)
if(query.has('compact'))document.querySelector('nav').hidden=true
switchTo(query.has('settings')?$('configTab'):query.has('pickle')&&!$('pickleTab').hidden?$('pickleTab'):query.has('muse')?$('museTab'):$('dotTab'))
window.addEventListener('message',e=>{
  if(e.origin===location.origin&&e.source===parent&&e.data?.type==='relay:settings-visible'&&!$('configPanel').hidden)localStatus()
})
run('state')

window.showPickleTask=id=>{
  switchTo($('pickleTab'))
  window.pickExisting(id)
}
function openPickleChat(){
  if(window.pickExisting)return window.pickExisting()
  const host=parent.pickleChat,choice=$('pkChoice'),input=$('pkInput'),send=$('pkSend')
  const log=$('pkLog'),status=$('pkStatus'),drafts=new Map()
  window.top.bindAssistantLinks?.(log,'article>span')
  let items=[],selected='',signature,loaded=false,posting=false,revision=0
  const current=()=>items.find(x=>x.id===selected)
  const label=x=>host.status[x.status]||x.status
  function render(){
    const item=current()
    const active=item&&['open','doing'].includes(item.status)
    const missing=selected&&!item
    send.disabled=!loaded||posting||!!missing||item?.status==='dropped'
    $('pkFile').disabled=send.disabled
    $('pkNow').disabled=!active
    if(!loaded)return
    if(missing){status.textContent='선택한 작업이 없습니다. 새 작업을 선택하세요.';log.replaceChildren();return}
    const next=JSON.stringify([selected,...items.map(x=>[x.id,x.status,x.updatedAt,x.title,x.messages?.length])])
    if(signature===next)return
    signature=next
    choice.replaceChildren(new Option('＋ 새 작업',''),...items.map(x=>new Option(x.id+' · '+label(x)+' · '+x.title,x.id)))
    choice.value=selected
    $('pkCopy').hidden=true
    status.textContent=item?item.id+' · '+label(item)+(item.status==='open'?' · 피클 확인 대기':item.status==='done'?' · 메시지를 보내면 다시 열립니다':''):'새 작업 · 피클이 다음 확인 때 가져갑니다.'
    const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<50
    const y=log.scrollTop
    log.replaceChildren()
    if(!item){
      log.textContent='피클에게 맡길 일을 입력하거나 위에서 이전 작업을 선택하세요.'
      return
    }
    const rows=[{from:item.origin==='pickle'?'pickle':'me',text:item.text,at:item.createdAt},...(item.messages||[])]
    for(const m of rows){
      const row=document.createElement('article'),title=document.createElement('small'),body=document.createElement('span')
      if(m.from==='me')row.className='mine'
      if(m.from==='pickle'||m.from==='pickle-act')title.dataset.assistant='pickle'
      title.textContent=(m.from==='me'?'나':m.from==='pickle'?'피클':m.from==='pickle-act'?'피클 → 세션':'Hub')+
        (m.at?' · '+new Date(m.at).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}):'')
      body.innerHTML=host.files(m.text||label(m)||'')
      row.append(title,body)
      log.append(row)
    }
    log.scrollTop=bottom?log.scrollHeight:y
    if(log.getClientRects().length&&window.frameElement?.getClientRects().length&&!document.hidden)host.seen(item)
  }
  function choose(id){
    if(posting)return
    drafts.set(selected,input.value)
    selected=id
    input.value=drafts.get(id)||''
    input.style.height=''
    signature=null
    render()
    log.scrollTop=log.scrollHeight
  }
  function receive(rows,item){
    if(posting)return
    revision++
    if(rows)items=rows
    else items=[item,...items.filter(x=>x.id!==item.id)]
    loaded=true
    render()
  }
  async function read(){
    const seq=++revision
    $('pkReload').disabled=true
    try{
      const list=await host.read()
      if(seq===revision&&!posting){signature=null;receive(list)}
    }catch{status.textContent='작업함을 불러오지 못했습니다. 새로고침하세요.'}
    finally{$('pkReload').disabled=false}
  }
  async function submit(){
    if(send.disabled||posting||!input.value.trim())return
    posting=true
    input.readOnly=choice.disabled=$('pkFile').disabled=$('pkMention').disabled=true
    status.textContent='작업함에 등록 중…'
    try{
      const result=await host.send(input,send,selected)
      if(!result)throw Error()
      drafts.delete(selected)
      selected=result.id
      items=[result,...items.filter(x=>x.id!==result.id)]
      input.style.height=''
      signature=null
      status.textContent='등록 완료 · 피클 확인 대기'
    }catch{status.textContent='등록을 확인하지 못했습니다. 다시 보내기 전에 작업함을 확인하세요.'}
    finally{
      posting=false
      choice.disabled=input.readOnly=$('pkMention').disabled=false
      render()
      log.scrollTop=log.scrollHeight
      input.focus()
    }
  }
  host.attach(input,$('pkFile'))
  send.onclick=submit
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit()}
  }
  input.oninput=()=>{input.style.height='auto';input.style.height=input.scrollHeight+2+'px'}
  choice.onchange=()=>choose(choice.value)
  $('pkReload').onclick=read
  mentions(input,$('pkMention'),['Dots'])
  inputHistory(input,()=>{
    const item=current()
    return item?[item.origin==='pickle'?'':item.text,...(item.messages||[]).filter(m=>m.from==='me').map(m=>m.text)]:[]
  })
  $('pkTools').onclick=()=>{
    $('pkActions').hidden=!$('pkActions').hidden
    $('pkTools').setAttribute('aria-expanded',String(!$('pkActions').hidden))
  }
  $('pkFull').onclick=()=>{
    if(query.has('compact'))parent.document.querySelector('#dotsFloat [data-df-close]')?.click()
    host.open(selected)
  }
  $('pkNow').onclick=async()=>{
    if(!current()||$('pkNow').disabled)return
    const id=selected
    const text='지금 연결된 Hub 피클 작업함에서 '+id+'의 최신 요청을 확인하고 같은 작업에 답해 줘. 이미 처리했다면 중복 실행하지 마.'
    const output=$('pkCopy')
    output.value=text
    output.hidden=false
    try{
      await navigator.clipboard.writeText(text)
      if(id===selected)status.textContent='복사 완료 · 피클 앱 채팅에 붙여 넣고 보내세요.'
    }catch{output.select();status.textContent='요청문을 직접 복사해 피클 앱에서 보내세요.'}
  }
  const off=host.subscribe((rows,item)=>{if(document.defaultView)receive(rows,item)})
  window.addEventListener('pagehide',off,{once:true})
  window.pickExisting=id=>{
    if(id!==undefined)choose(id)
    else if(current()&&!document.hidden)host.seen(current())
  }
  window.addEventListener('message',e=>{
    if(e.origin===location.origin&&e.source===parent&&e.data?.type==='relay:pickle-visible')window.pickExisting()
  })
  read()
}
