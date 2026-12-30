'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {translateJs}=require('./usage-translate.cjs');
module.exports=core=>{
  const read=file=>fs.readFileSync(file,'utf8');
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
    const translate=text=>lang==='ko'?text:translateJs(text);
    const mod={exports:{}};
    new Function('module',translate(read('ai-usage/claude-limits.js')))(mod);
    const labels=['5시간 세션','주간 (전체 모델)','주간 (Fable)','주간 (Opus)','주간 (Sonnet)','주간 ('];
    const names=lang==='ko'?labels:labels.map(x=>require('./usage-translate.cjs').translateText(x));
    const limits=usage=>JSON.parse(core.claudeLimits(JSON.stringify(usage),names));
    for(const usage of scenarios){
      const expected=JSON.parse(JSON.stringify(mod.exports.claudeLimits(usage)));
      assert.deepEqual(limits(usage),expected);
    }
    assert.equal(limits(scenarios[1])[0].name,lang==='ko'?'5시간 세션':'5-hour session');
  }
  console.log('Native usage parity OK:',scenarios.length*2);
};
