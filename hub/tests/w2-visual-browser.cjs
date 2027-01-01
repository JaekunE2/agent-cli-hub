'use strict';
const a=require('node:assert/strict'),{fit,share,smart}=require('./w2-visual-common.cjs');
async function terminal({open,write,show,read}){
  const en=process.env.ACH_LANG==='en';
  write('\x1b[2J\x1b[H─ Worked for 3s ─\r\n• ready\r\n› Ask anything\r\n? for shortcuts');
  for(const width of en?[1280,390]:[1280,768,390]){
    const p=await open(width);
    await show(p,'chat');
    const prompt=p.locator('[data-chat-prompt]:visible').first();
    const text='초안 보존 '+width;
    await prompt.fill(text);
    const preserved=async()=>{
      a.equal(await prompt.inputValue(),text);
      a.equal(read('keys'),'');
      a.equal(await p.locator('[data-face-toggle],.bar-face-btn,#bar .bar-tab-seg,#btnMultiMonitor').count(),0);
      a.doesNotMatch(await p.locator('body').innerText(),/멀티\s*세션\s*관제/);
      await fit(prompt);
    };
    if(en){
      await require('./w2-visual-tools.cjs')(p,width,en);
      await preserved();
      console.log('PASS',width,'English tools, categories, descriptions, keyboard and draft');
      continue;
    }
    await require('./w2-visual-settings.cjs')(p,width);
    await preserved();
    if(width===768)continue;
    await require('./w2-visual-tools.cjs')(p,width);
    await preserved();
    await share(p,'#btnTermMore');
    await preserved();
    await smart(p);
    await preserved();
    const dock=name=>p.locator('#bar [data-dock-toggle="'+name+'"]');
    await dock('term').press('Enter');
    await p.locator('.xterm:visible').first().waitFor();
    await dock(width===390?'chat':'term').press('Enter');
    await p.locator('.xterm:visible').first().waitFor({state:'hidden'});
    await preserved();
    console.log('PASS',width,'tools, share, reporting, terminal/chat, draft, no PTY writes');
  }
}
(async()=>{
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;
    await require('./terminal-phase-fixture.cjs')('codex',terminal);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
