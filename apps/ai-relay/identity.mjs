import {randomBytes,scrypt,timingSafeEqual,X509Certificate} from 'node:crypto'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'

const derive=promisify(scrypt)
export async function password(value,previous){
  if(!value)return previous
  if(typeof value!=='string'||value.trim().length<16||value.length>128)
    throw Error('접속 암호는 16~128자로 입력하세요.')
  const salt=randomBytes(16).toString('hex')
  return {salt,hash:(await derive(value,salt,32)).toString('hex')}
}
export async function verify(value,secret){
  if(!secret||typeof value!=='string'||value.length>128)return false
  const actual=await derive(value,secret.salt,32)
  return timingSafeEqual(actual,Buffer.from(secret.hash,'hex'))
}

export async function identity(root,address){
  const pem=join(root,address+'.crt'),file=join(root,address+'.key')
  const git='C:/Program Files/Git/usr/bin/openssl.exe'
  const read=()=>new X509Certificate(readFileSync(pem))
  if(!existsSync(pem)||!existsSync(file)||Date.parse(read().validTo)<=Date.now()){
    try{
      await promisify(execFile)(existsSync(git)?git:'openssl',[
        'req','-x509','-newkey','rsa:2048','-nodes','-days','365','-subj','/CN=AI Relay',
        '-addext','subjectAltName=IP:'+address,'-keyout',file,'-out',pem
      ],{windowsHide:true,timeout:15000})
    }catch{throw Error('인증서 생성에 실패했습니다. Git for Windows 또는 OpenSSL을 확인하세요.')}
  }
  return {key:readFileSync(file),cert:readFileSync(pem),fingerprint:read().fingerprint256}
}
