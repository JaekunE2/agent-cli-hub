import {markdown} from '../markdown.mjs'

export async function pack(route,body,upload){
  const dots=route==='/api/dots/send'
  if(!dots&&!['/api/plugins/pickle/add','/api/plugins/pickle/say'].includes(route))return {route,body}
  const original=dots?body.message:body.text
  const {text,files}=markdown(original)
  if(!files)return {route,body}
  const source=original.match(/^\[(?:Pickle 수집 데이터|Dots 지시) · [^\n]{1,250}\]\n/)?.[0]||''
  if(dots)return {route:route+'-files',body:{...body,message:source+text,files}}
  const file=files[0]
  const saved=await upload('/api/plugins/pickle/upload?name='+file.name,{
    method:'POST',body:Buffer.from(file.buffer,'base64')
  })
  if(!/^F\d+$/.test(saved?.id)||saved.size!==file.size)throw Error('피클 원문 첨부 실패')
  const refs=[...new Set(original.match(/@F\d+\b/g)||[])]
  return {route,body:{...body,text:source+['@'+saved.id,text,...refs].join(' ')}}
}
