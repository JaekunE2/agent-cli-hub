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
  let files=[]
  const tray=document.createElement('div')
  tray.id='museFiles'
  tray.className='chat-file'
  form.prepend(tray)
  function draw(){
    tray.hidden=!files.length
    tray.replaceChildren(...files.map((f,i)=>{
      const remove=document.createElement('button')
      remove.type='button'
      remove.textContent=f.name+' ×'
      remove.setAttribute('aria-label',f.name+' 제거')
      input.previewAttachment?.(remove,f)
      remove.onclick=()=>{files.splice(i,1);draw()}
      return remove
    }))
  }
  function clear(){files=[];draw()}
  file.addEventListener('reset-files',clear)
  for(const id of ['account','threads'])$('#'+id).addEventListener('change',clear)
  $('#fresh').addEventListener('click',clear)
  function add(list){
    if(file.disabled||input.readOnly)return
    const next=[...files,...list]
    if(next.length>10||next.some(f=>!f.size)||next.reduce((s,f)=>s+f.size,0)>20971520){
      state.textContent='빈 파일 없이 최대 10개, 합계 20MB까지 첨부하세요.'
      return
    }
    files=next
    draw()
  }
  draw()
  file.onchange=()=>{add([...file.files]);file.value=''}
  for(const event of ['paste','drop','dragover'])form.addEventListener(event,e=>{
    const data=e.clipboardData||e.dataTransfer
    if(!data?.types.includes('Files'))return
    e.preventDefault()
    if(event!=='dragover')add([...data.files])
  })
  function encode(f){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve({name:f.name,size:f.size,mimeType:f.type,buffer:reader.result.split(',')[1]})
      reader.onerror=reader.onabort=reject
      reader.readAsDataURL(f)
    })
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if((!input.value.trim()&&!files.length)||$('#send').disabled)return
    const data={text:input.value.trim()?input.value:'첨부 파일을 확인해 주세요.'}
    if(files.length){
      lock(true)
      try{data.files=await Promise.all(files.map(encode))}
      catch{state.textContent='파일을 읽지 못했습니다. 다시 선택하세요.';return}
      finally{lock(false)}
    }
    await run('chat',data,files)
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
