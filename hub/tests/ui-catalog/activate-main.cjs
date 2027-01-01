'use strict';
const views={
  '홈':'home','작업 세션':'terms','프로젝트':'projects','사용량':'usage','GPU':'gpu',
  '캘린더':'calendar','예약':'schedules','앱':'apps','리서치':'research','공통 자원':'vault','검색':'search'
};
const tabs={'터미널':'screen','산출물':'files','창':'floorplan','채팅':'chat','빠른 이동':'chat',Git:'chat'};
module.exports=async(p,row,act)=>{
  const kind=views[row.screen],tab=tabs[row.screen];
  if(!kind&&!tab)throw Error('Unknown main screen '+row.screen);
  await p.evaluate(({kind,tab,label})=>{
    // Capture time varied across themes. Only reproduce the fixture's displayed session age.
    const age=label.match(/^Codex test 대기 (?:(\d+)분 전|방금)$/);
    if(age)state.terms.find(t=>String(t.id)==='2').lastActivityAt=Date.now()-Number(age[1]||0)*60000;
    if(kind==='gpu')state.gpu={
      gpus:[{index:0,name:'Test GPU',key:'local:0',host:'local',util:73,usedMB:5120,totalMB:12000}],
      servers:[],waiting:[],running:[]
    };
    // screens.cjs visits the terminal before opening its two content tabs.
    if(tab==='files'||tab==='floorplan')window.ACH_DOCK?.saveDockOpen('term',['term']);
    return select(tab?{kind:'term',id:'2'}:{kind},tab,true);
  },{kind,tab,label:row.label});
  if(row.screen==='빠른 이동'||row.screen==='Git'){
    await p.locator('[data-chat-prompt]').waitFor();
    await p.evaluate(()=>openCommandPalette('git'));
    await p.locator('#cmdkOpt0').waitFor();
    if(row.screen==='Git'){
      await p.press('#cmdkIn','Enter');
      await p.locator('[data-gr-commit-msg]').waitFor();
    }
  }
  const result=await act(p);
  if(result.ok&&row.key==='button[data-chat-mic]'){
    await p.waitForFunction(()=>voice.instances.length===1&&
      document.querySelector('[data-chat-mic][aria-pressed=true]'));
    result.events.push('mock-listening');
  }
  return result;
};
