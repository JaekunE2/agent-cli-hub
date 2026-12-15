const types={
  jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',
  avif:'image/avif',heic:'image/heic',pdf:'application/pdf',csv:'text/csv',txt:'text/plain',
  md:'text/markdown',json:'application/json',zip:'application/zip',mp4:'video/mp4',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
}
export function attachments(list){
  if(!Array.isArray(list)||list.length>10)throw Error('count')
  const used=new Set()
  let total=0
  return list.map(({name,buffer,size,mimeType})=>{
    if(typeof name!=='string'||!name.trim()||name.length>180||/[\\/:\x00-\x1f]/.test(name)||
      typeof buffer!=='string'||!buffer||buffer.length>27962028)throw Error('file')
    const bytes=Buffer.from(buffer,'base64')
    total+=bytes.length
    if(total>20971520||bytes.toString('base64')!==buffer||
       size!==undefined&&size!==bytes.length)throw Error('bytes')
    const ext=name.split('.').pop().toLowerCase()
    const type=typeof mimeType==='string'&&/^[\w.+-]+\/[\w.+-]+$/.test(mimeType)&&mimeType!=='application/octet-stream'
      ?mimeType:Object.hasOwn(types,ext)?types[ext]:'application/octet-stream'
    const original=name
    for(let i=2;used.has(name.toLowerCase());i++)
      name=original.replace(/(\.[^.]*)?$/,suffix=>' ('+i+')'+suffix)
    used.add(name.toLowerCase())
    return {name,mimeType:type,buffer:bytes}
  })
}

// The upstream driver's short wait can finish while uploads are still in progress.
export async function waitFiles(page,files){
  if(!files.length)return
  await page.waitForFunction(names=>{
    const root=document.querySelector('[data-hatch-composer-root]')
    if(!root||root.matches('[aria-busy=true]')||root.querySelector('[role=progressbar],[aria-busy=true],[aria-invalid=true]'))return false
    const labels=[...root.querySelectorAll('[title],[aria-label],img[alt]')]
      .flatMap(el=>[el.title,el.getAttribute('aria-label'),el.alt]).filter(Boolean)
    return names.every(name=>root.textContent.includes(name)||labels.some(label=>label.includes(name)))
  },files.map(f=>f.name),{timeout:45000})
}
