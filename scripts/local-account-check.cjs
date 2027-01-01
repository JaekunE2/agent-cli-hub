'use strict';
// Keep only counts. No transcript, command submission or account switch.
module.exports=async page=>{
  const summary=await page.evaluate(async()=>{
    await api('/api/usage').catch(()=>null);
    const {candidates=[]}=await api('/api/switch/candidates');
    const terms=(await api('/api/overview')).terms.filter(t=>t.agent==='codex'&&t.exited==null&&
      !t.operator&&!t.remoteRun&&t.sessionId&&t.startedAt&&t.pid);
    const codex=candidates.filter(r=>r.agent==='codex');
    const labels=codex.map((r,i)=>accountDisplayLabel(r,'codex',i));
    const tally={codex:codex.length,pro:labels.filter(s=>/\bpro\b/i.test(s)).length,
      plus:labels.filter(s=>/\bplus\b/i.test(s)).length,opaque:labels.filter(s=>/@|[a-f\d-]{16,}/i.test(s)).length,
      api:candidates.filter(r=>r.geminiApi).length,google:candidates.filter(r=>r.googleLogin).length,
      standby:candidates.filter(r=>r.standby&&!r.selectable).length,
      terms:terms.length,screen:0,model:0,effort:0,matched:0};
    for(const t of terms){
      const q=new URLSearchParams({id:t.id,input:'1',lines:'5',expectedSessionId:t.sessionId,
        expectedStartedAt:t.startedAt,expectedConsolePid:t.pid});
      const r=await api('/api/term/read?'+q).catch(()=>null);
      if(!Array.isArray(r?.inputLines))continue;
      tally.screen++;
      const lines=r.inputLines.map(x=>x.trim()).filter(Boolean);
      const last=lines.slice(-3).reverse().find(x=>/[·|]/.test(x)&&/gpt-|o[1-9]/i.test(x))||'';
      const m=last.match(/^(?:\? for shortcuts\s*[·|]\s*)?(gpt-[\w.-]+|o\d[\w.-]*)\s+(minimal|low|medium|high|xhigh|max|ultra|persistent)\b/i);
      if(!m)continue;
      tally.model++;
      if(m[2]===t.effort)tally.effort++;
      if(m[1].toLowerCase()===t.model?.toLowerCase()&&m[2]===t.effort)tally.matched++;
    }
    return tally;
  });
  console.log('Selection',JSON.stringify(summary));
  await page.evaluate(()=>{openNewTermDrawer('',null,'codex')});
  await page.waitForFunction(()=>document.querySelector('#nAccount')?.options.length>1,null,{timeout:4000}).catch(()=>{});
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    const counts=await page.locator('#nAccount').evaluate(el=>{
      const shown=Array.from(el.options).filter(o=>!o.hidden);
      const result={rows:shown.length,pro:0,plus:0,opaque:0};
      for(const o of shown){
        if(/\bPro\b/i.test(o.text))result.pro++;
        if(/\bPlus\b/i.test(o.text))result.plus++;
        if(/@|[a-f\d-]{16,}/i.test(o.text))result.opaque++;
      }
      return result;
    });
    console.log('Account UI',width,JSON.stringify(counts));
  }
};
