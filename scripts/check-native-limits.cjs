'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=core=>{
  const scenarios=[{},{
    limits:[{kind:'session',percent:0},{kind:'weekly_all',percent:32},
      {kind:'weekly_model',scope:{model:{id:'claude-fable-5-2'}},percent:93}],
    five_hour:{utilization:78},seven_day_opus:{utilization:44,resets_at:'2030-01-01'}
  },{limits:[null,{kind:'weekly_custom',scope:{surface:'Editor'},percent:40},
    {kind:'weekly_custom',scope:{surface:'Terminal'},percent:0},
    {kind:'session',percent:null}],five_hour:{utilization:93}}];
  for(const kind of ['session','weekly_all','weekly_model','seven_day_sonnet','monthly']){
    for(const model of ['Fable','opus','',{id:'fable',display_name:'Custom'},{family:'Fable'}])
      scenarios.push({limits:[{kind,percent:0,scope:{model}}],seven_day:{utilization:31}});
  }
  for(const lang of ['ko','en']){
    const labels=['5시간 세션','주간 (전체 모델)','주간 (Fable)','주간 (Opus)','주간 (Sonnet)','주간 ('];
    const names=lang==='ko'?labels:labels.map(x=>require('./usage-translate.cjs').translateText(x));
    const limits=usage=>JSON.parse(core.claudeLimits(JSON.stringify(usage),names));
    // Digests of the complete pre-cutover scenarios in both locales.
    const digest=require('node:crypto').createHash('sha256').update(JSON.stringify(scenarios.map(limits))).digest('hex');
    assert.equal(digest,lang==='ko'?'9a6370f2dd3ad5229b1267338c7170e271bf411142ee563fe5120905ef6dad2f':'c4f011d3ec75d0423e89781c69c95a2be485b618d13ed4031ce6a37847e6ff92');
    assert.equal(limits(scenarios[1])[0].name,lang==='ko'?'5시간 세션':'5-hour session');
  }
  console.log('Native usage parity OK:',scenarios.length*2);
};
