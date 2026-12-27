import {createHash} from 'node:crypto'

// A stable name lets recovery recognize the same turn without resending.
export function markdown(text){
  if(typeof text!=='string'||text.length<=5000)return {text}
  const data=Buffer.from(text)
  const id=createHash('sha256').update(data).digest('hex').slice(0,16)
  const name='message-'+id+'.md'
  return {text:'첨부된 '+name+' 전체를 이번 메시지로 읽고 답해 주세요.',
    files:[{name,size:data.length,mimeType:'text/markdown',buffer:data.toString('base64')}]}
}
