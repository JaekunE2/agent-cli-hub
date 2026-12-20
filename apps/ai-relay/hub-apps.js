import {hubWindow} from './team.js'
import {showResult,runAction} from './app-output.js'

const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
export async function showApps(input,text,explicit){
  const host=hubWindow()
  const {apps}=await host.api('/api/apps',{requireOk:true})
  const query=norm(text.replace(/^@(?:app|앱)\s*/i,'').replace(/[.!?]$/,''))
  const all=apps.filter(a=>!a.aiRelay&&a.id!=='ai-relay')
  const exact=all.filter(a=>[a.name,a.id].some(key=>{
    const name=norm(key)
    return query.startsWith(name)&&/^(?:앱)?(?:을|를)?(?:최근|최신)?(?:결과)?(?:열어줘|보여줘|실행해줘|열기|실행)?$/.test(query.slice(name.length))
  }))
  const listing=/^(?:허브)?앱(?:목록)?(?:보여줘|열어줘|열기)$/.test(query)
  if(!explicit&&!exact.length&&!listing)return false
  const choices=listing?all:exact.length?exact:all.filter(a=>[a.name,a.id].some(key=>norm(key).includes(query)))
  const anchor=input.closest('.composer,form,.pk-compose')
  document.querySelector('.app-reply')?.remove()
  const panel=document.createElement('section')
  panel.className='app-reply'
  panel.setAttribute('aria-label','허브 앱')
  const heading=document.createElement('strong'),out=document.createElement('div')
  out.role='status'
  anchor.before(panel)
  const close=()=>{panel.remove();input.focus()}
  panel.onkeydown=e=>{if(e.key==='Escape')close()}
  function button(label,fn){
    const b=document.createElement('button')
    b.type='button'
    b.textContent=label
    b.onclick=async()=>{
      b.disabled=true
      try{await fn()}catch{out.textContent='앱 작업을 확인할 수 없습니다. 허브에서 실행 기록을 확인하세요.'}
      finally{b.disabled=false}
    }
    panel.insertBefore(b,out)
  }
  function render(title){
    heading.textContent=title
    out.replaceChildren()
    panel.replaceChildren(heading,out)
    button('닫기 ×',close)
  }
  function pick(app){
    render(app.name)
    const src=app.type==='url'&&host.appStoreHelpers?.proxiedAppUrl?.(app)
    const open=()=>{
      out.ticket=Symbol()
      const frame=document.createElement('iframe')
      frame.title=app.name
      frame.referrerPolicy='no-referrer'
      frame.src=src
      out.replaceChildren(frame)
    }
    if(src)button('여기서 열기',open)
    button('허브에서 열기',()=>host.select({kind:'apps',id:app.id}))
    for(const act of app.actions||[]){
      if(act.kind==='command'&&!act.params?.length)
        button(act.label+' 실행',()=>runAction(app,act,out))
    }
    button('최근 결과',()=>showResult(app,out))
    if(src&&!query.includes('결과'))return open()
    return showResult(app,out,app.latestRun)
  }
  if(text===input.value.trim()){
    input.value=''
    input.dispatchEvent(new Event('input'))
  }
  if(choices.length===1&&!listing&&query){await pick(choices[0]);return true}
  render(choices.length?'앱 선택':'일치하는 앱이 없습니다')
  for(const app of choices.length?choices:all)button(app.name,()=>pick(app))
  return true
}
