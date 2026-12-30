'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
if(require.main===module){
  a.match(path.basename(process.cwd()),/^hub-review-/);
  a.match(path.basename(process.env.USERPROFILE),/^hub-structured-/);
  const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1];
  a.equal(arg('--output-format'),'stream-json');
  a.equal(arg('--permission-mode'),'plan');
  a.equal(arg('--tools'),'');
  for(const k of ['--include-partial-messages','--no-session-persistence','--strict-mcp-config'])a.ok(args.includes(k));
  const input=fs.readFileSync(0,'utf8');
  a.ok(input.includes('Claude fixture'));
  a.ok(!args.join(' ').includes('Claude fixture'));
  const emit=o=>process.stdout.write(JSON.stringify(o)+'\n');
  const event=event=>emit({type:'stream_event',event});
  const delta=(text,type='text_delta')=>event({type:'content_block_delta',delta:{text,type}});
  const result=result=>emit({type:'result',subtype:'success',result});
  if(input.includes('assistant-only')){
    const follow=input.includes('next-user');
    if(follow)a.ok(input.includes('first-user')&&input.includes('saved reply'));
    emit({type:'assistant',message:{content:[{type:'thinking',text:'hidden'},
      {type:'text',text:follow?'continued':'saved reply'}]}});
    return result('');
  }
  if(input.includes('final-only'))return result('final only');
  if(input.includes('failure'))return emit({type:'result',is_error:true,subtype:'error_during_execution'});
  delta('hidden','thinking_delta');
  delta('첫 답');
  event({type:'content_block_stop'});
  setTimeout(()=>{delta('두 번째🚀');result('duplicate');},input.includes('hold')?600:50);
  return;
}
exports.setup=dir=>{
  fs.copyFileSync(__filename,path.join(dir,'claude.cjs'));
  fs.writeFileSync(path.join(dir,'claude.cmd'),'@echo off\r\n"'+process.execPath+'" "%~dp0claude.cjs" %*\r\n');
};
exports.check=async({ask,config,wait,api})=>{
  const run=(type,stream=false)=>ask({...config,agent:'claude',callId:'dc-claude-'+type,
    model:'demo',effort:'high',question:'Claude fixture '+type,stream,...(stream?{transport:'socket'}:{})},stream?202:200);
  const done=await run('normal');
  a.equal(done.reply,'첫 답\n\n두 번째🚀',done.error);
  a.equal((await run('final-only')).reply,'final only');
  a.equal((await run('failure')).status,'error');
  const {jobId}=await run('hold',true);
  await wait(jobId,v=>v.reply==='첫 답');
  await api({jobId},200,{},{},'transcript/sidechat/cancel');
  a.equal((await wait(jobId,v=>v.status==='error')).cancelled,true);
};
