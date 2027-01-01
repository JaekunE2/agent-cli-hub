'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
function seed(cwd){
  const dir=path.join(cwd,'.codex/sessions/2026/12/01');
  fs.mkdirSync(dir,{recursive:true});
  const sid=require('node:crypto').randomUUID();
  const msg={type:'response_item',timestamp:new Date().toISOString(),payload:{
    type:'message',role:'user',content:[{type:'input_text',text:'Voice fixture'}]
  }};
  const meta={type:'session_meta',payload:{source:'cli',cwd}};
  fs.writeFileSync(path.join(dir,'rollout-'+sid+'.jsonl'),JSON.stringify(meta)+'\n'+JSON.stringify(msg)+'\n');
  return sid;
}
const mockSR=require('./voice-phase-mock.cjs');
async function test({open,data:sid}){
  for(const width of [1280,390]){
    const p=await open(width,p=>p.addInitScript(mockSR),width===390);
    await p.waitForFunction(sid=>state.recent?.some(r=>r.sessionId===sid),sid);
    await p.evaluate(sid=>{
      const mount=window.mountChatVoiceMode;
      window.mountChatVoiceMode=opts=>{
        const real=opts.isWorkBusy;
        opts.isWorkBusy=()=>voice.work||real();
        opts.sendReply=()=>{
          voice.sent.push(opts.repIn.value);
          opts.repIn.value='';
          return !voice.fail;
        };
        voice.target=opts.getTargetKey();
        return voice.mode=mount(opts);
      };
      select({kind:'recent',id:sid},'chat');
    },sid);
    const mic=p.locator('[data-chat-mic]');
    await mic.waitFor({state:'attached'});
    const listen=async()=>{
      if(await mic.isVisible())await mic.click();
      else{
        await p.locator('[data-chat-tools]').click();
        await p.getByText('음성 입력 시작',{exact:true}).click();
      }
      await p.locator('[data-chat-mic][aria-pressed=true]').waitFor();
    };
    await require('./voice-phase-events.cjs')({p,sid,mic,listen});
    console.log('PASS',width,'mock speech, send once, queue drain, interruption, Escape and navigation');
  }
}
require('./phase-fixture.cjs')(seed,test).catch(e=>{console.error(e);process.exitCode=1});
