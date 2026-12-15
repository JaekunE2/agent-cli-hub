import {resolve} from 'node:path'
export const hubDir=process.env.HUB_DIR||resolve(import.meta.dirname,'../../hub')
import {networkInterfaces} from 'node:os'
import {isIPv4} from 'node:net'
export const local='127.0.0.1'
export const hub=Number(process.env.CCD_PORT||7777)
export const defaults={continuousReviews:10,enabled:false,mode:'vpn',address:'',port:9443,muse:true,dots:true,account:1}
export function interfaces(){
  return Object.entries(networkInterfaces()).flatMap(([name,ips])=>ips
    .filter(i=>!i.internal&&isIPv4(i.address)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(i.address))
    .map(i=>({name,address:i.address})))
}
export function validate(data,ips=interfaces()){
  const {enabled,mode,port,muse,dots,account,continuousReviews=defaults.continuousReviews}=data
  if(!Number.isInteger(continuousReviews)||continuousReviews<1||continuousReviews>30)
    throw Error('계속 고도화 검토 횟수는 1~30 사이의 정수로 입력하세요.')
  if(![enabled,muse,dots].every(v=>typeof v==='boolean')||
    !['vpn','proxy'].includes(mode)||![1,2,3].includes(account))
    throw Error('설정 값을 확인하세요.')
  const address=mode==='proxy'?local:data.address
  if(typeof address!=='string'||(enabled&&mode==='vpn'&&!ips.some(i=>i.address===address)))
    throw Error('현재 연결된 VPN 인터페이스를 선택하세요.')
  if(enabled&&!muse&&!dots) throw Error('비서를 하나 이상 선택하세요.')
  if(!Number.isInteger(port)||port<1||port>65535||[hub,4791,4792,4789,7792,7794,7795].includes(port))
    throw Error('다른 서비스와 겹치지 않는 1~65535 포트를 선택하세요.')
  return {enabled,mode,address,port,muse,dots,account,continuousReviews}
}
