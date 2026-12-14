export function connect($,run,reset,lock){
  const input=$('form textarea'),file=$('input'),form=$('form')
  const threads=$('#threads'),state=$('#state'),target=$('#target')
  const dlg=$('dialog'),draft=$('dialog textarea')
  $('#login').onclick=()=>run('login')
  $('#list').onclick=()=>run('list')
  $('#history').onclick=()=>run('history')
  $('#fresh').onclick=()=>run('new')
  threads.onchange=async()=>{
    if(!threads.value)return
    const result=await run('open',{index:Number(threads.value),title:threads.selectedOptions[0].text})
    if(!result) threads.value=''
  }
  $('#account').onchange=()=>{
    input.value=file.value=''
    reset()
    run('restore')
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!input.value.trim()||$('#send').disabled)return
    const data={text:input.value}
    const f=file.files[0]
    if(f){
      if(!f.size||f.size>5242880){state.textContent='빈 파일 또는 5MB 초과 파일입니다.';return}
      lock(true)
      try{
        const reader=new FileReader()
        const url=await new Promise((resolve,reject)=>{
          reader.onload=()=>resolve(reader.result)
          reader.onerror=reject
          reader.readAsDataURL(f)
        })
        data.file={name:f.name,buffer:url.split(',')[1]}
      }catch{state.textContent='파일 읽기 실패';return}
      finally{lock(false)}
    }
    await run('chat',data)
    input.focus()
  }
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}
  }
  $('#sessions').onclick=async()=>{
    const r=await run('sessions')
    target.length=1
    for(const s of r?.sessions||[]) target.add(new Option('t:'+s.id+' '+s.title,s.id))
  }
  $('#read').onclick=async()=>{
    const r=await run('read',{id:Number(target.value)})
    if(r?.text){
      input.value=[input.value,r.text].filter(Boolean).join('\n')
      state.textContent='민감한 정보를 지운 뒤 전송하세요.'
      input.focus()
    }
  }
  $('#draft').onclick=()=>{
    const last=[...document.querySelectorAll('article:not(.mine) span')].at(-1)
    if(!last||!target.value){state.textContent='답변과 대상 세션이 필요합니다.';return}
    $('dialog p').textContent=target.selectedOptions[0].text
    draft.value=last.textContent
    dlg.showModal()
  }
  $('#cancel').onclick=()=>dlg.close()
  $('#confirm').onclick=async()=>{
    const r=await run('draft',{id:Number(target.value),text:draft.value.replace(/\s+/g,' ').trim()})
    if(r)dlg.close()
    else $('dialog p').textContent=state.textContent
  }
}
