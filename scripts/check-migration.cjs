'use strict';
const path=require('node:path'),assert=require('node:assert/strict');
const m={exports:{}};
process.dlopen(m,path.resolve(process.argv[2]));
const core=m.exports;
if(!process.argv.includes('--rank-only'))require('./check-native-limits.cjs')(core);
const notes=['배포는 앞으로 로컬만 사용해','그래프 색상 변경','CPU and tests','review'].map((request,i)=>({
  preview:'사용자 요청 · '+request+'\n작업 응답 · 완료했습니다.',session:String(i),group:'A'
}));
notes.push({preview:'사용자 요청 · 배포는 항상 원격만 사용해\n작업 응답 · 완료'},
  {preview:'사용자 요청 · 답변은 짧게\n작업 응답 · 네'},
  {session:'other',preview:'사용자 요청 · CPU 현황 문의\n작업 응답 · 검토 중'},
  ...Array.from({length:12},(_,i)=>({preview:'테스트 '+i})));
const results=[];
const queries=[[["배포"],false],[["원격만"],false],[["이전"],true],[["cpu"],false],[["review"],false],[["없는","키워드"],false],[["continue"],true],[["테스트"],false]];
for(const [words,follow] of queries)for(const [sid,group] of [[],['1','A'],['other','B']]){
  const rows=notes.flatMap((n,i)=>{
    if(i===6&&sid!==n.session)return [];
    const [head,body='']=n.preview.split('\n작업 응답 · ');
    const request=head.replace('사용자 요청 · ','').toLowerCase();
    const kind=['결정','작업 결과','작업 결과','작업 결과','결정','사용자 선호','세션'][i]||'기록';
    const key=[0,4].includes(i)?'규칙:배포':i===5?'규칙:답변':request;
    return [{n,key,request,body,kind,same:!!sid&&sid===n.session,group:!!group&&group===n.group}];
  });
  results.push(core.memoryRank(words,rows,follow).map(({index,score})=>({n:rows[index].n,score,type:rows[index].kind})));
}
// Frozen digest covers ranking, types, ordering and scores from all 24 cases.
assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(results)).digest('hex'),'09a25c07e9189495e667af3c7372f354ab9bc65f835965c4309c4ebd03e54456');
for(const cores of [1,2,16,64])for(const t of [0,10,999999,10000000,1200000000]){
  assert.equal(core.cpuPercent(1,t+1,1.8,cores),Math.round(Math.min(100,t/1e7/1.8/cores*100)*10)/10);
}
assert.equal(core.cpuPercent(2,1,1,4),null);
console.log('Native CPU and memory score parity OK');
