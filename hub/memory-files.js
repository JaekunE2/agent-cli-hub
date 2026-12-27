'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const note=/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-f0-9-]{36}\.md$/;
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
function folder(cwd){
  const key=process.platform==='win32'?path.resolve(cwd).toLowerCase():path.resolve(cwd);
  return (path.basename(key).replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,48)||'root')+'-'+hash(key);
}
async function check(file,dir=false){
  const s=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e});
  if(!s)return false;
  if(dir?!s.isDirectory():!s.isFile()||s.nlink!==1)throw Error('Unsafe memory path');
  return true;
}
async function ensure(dir){
  if(!await check(dir,true))await fs.mkdir(dir,{mode:0o700});
}
async function atomic(file,content){
  const temp=file+'.'+randomUUID();
  await fs.writeFile(temp,content,{mode:0o600,flag:'wx'});
  await fs.rename(temp,file);
}
async function session(dir,b,enabled){
  if(!/^[\w-]{4,120}$/.test(b.sessionId))return {error:'세션 ID를 확인하세요.'};
  const file=path.join(dir,'.session-'+hash(b.sessionId));
  const exists=await check(file);
  if(b.mode==='inherit'&&exists)await fs.unlink(file);
  if(['on','off'].includes(b.mode))await atomic(file,b.mode);
  const mode=await check(file)?await fs.readFile(file,'utf8'):'inherit';
  return {mode,enabled:mode==='inherit'?enabled:mode==='on',projectEnabled:enabled};
}
async function trash(root,dir,id){
  const bin=path.join(root,'.trash');
  await ensure(bin);
  await fs.rename(path.join(dir,id),path.join(bin,path.basename(dir)+'-'+randomUUID()+'-'+id));
  return {removed:true};
}
module.exports={folder,note,check,ensure,atomic,session,trash};
