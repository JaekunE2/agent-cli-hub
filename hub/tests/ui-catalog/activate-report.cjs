'use strict';
// Pass original runs first, then retries in chronological order.
const fs=require('node:fs'),check=require('node:assert/strict');
const [src,dst,...logs]=process.argv.slice(2);
const cases=JSON.parse(fs.readFileSync(src,'utf8'));
const runs=new Map(cases.map(r=>[r.id,[]]));
check.equal(runs.size,cases.length);
check.equal(new Set(logs).size,logs.length);
for(const log of logs){
 const seen=new Set();
 for(const line of fs.readFileSync(log,'utf8').trim().split(/\r?\n/)){
  const row=JSON.parse(line);
  check(runs.has(row.id)&&!seen.has(row.id));
  seen.add(row.id);
  runs.get(row.id).push(row);
 }
}
const csv=[['번호','화면','테마','너비(px)','유형','요소 식별자','표시 문구','상태','화면 내 순서',
 '조작','관측 이벤트','관측한 변화와 상태','입력 검사 결과','시도 수','이전 오류','소요(ms)']];
const effects=new Set(['replaced','content','changed','request','filepicker','copy','open','dialog',
 'print','download','navigate','media-request','speech','formatted','focus-moved','scrolled','bottom-reached','key-received','replayed','path-detected','mock-listening','file-found','path-filled','path-picked','memory-read']);
const labelFor={
 disabled:'비활성 유지·포커스·이벤트·변경 요청 없음',
 'aria-disabled':'키보드 포커스 허용·Enter와 포인터 입력 후 값과 비활성 상태 유지·변경 요청 없음',
 replaced:'요소 교체',content:'화면 문구 변경',changed:'값·상태 변경',request:'요청',filepicker:'파일 선택',
 copy:'복사',open:'새 창',dialog:'확인 창',print:'인쇄',download:'다운로드',navigate:'화면 이동',
 'media-request':'미디어 요청',speech:'음성',formatted:'서식 변경','focus-moved':'포커스 이동',scrolled:'스크롤',
 'bottom-reached':'맨 아래 도달','key-received':'서버에서 키 1회 수신',replayed:'효과 재생',
 'path-detected':'예시 경로 확인','mock-listening':'모의 음성 입력 시작',
 'path-filled':'한글 경로 입력 확인','path-picked':'선택한 한글 경로 반영',
 'memory-read':'기억 용량·경로·문서 수 갱신','file-found':'파일 검색 결과 표시','selected-kept':'선택 유지','no-choice':'다른 선택지 없음','header-focus':'제목 포커스'
};
const fail=t=>t.error||t.errors?.join('+')||(!t.ok?'event-missing':'');
let passed=0,signals=0,retries=0;
for(const item of cases){
 const {id,screen,theme,width,kind,key,label,state,nth}=item;
 const all=runs.get(id),last=all.at(-1);
 check(last,'No result for '+id);
 const events=last.events||[];
 const extra=events.filter(k=>effects.has(k));
 const error=fail(last);
 if(!error)passed++;
 if(!error&&extra.length)signals++;
 if(all.length>1)retries++;
 csv.push([id,screen,theme,width,kind,key,label,state,nth,last.action||'',events.join(' '),
  events.filter(k=>Object.hasOwn(labelFor,k)).map(k=>labelFor[k]).join(' · ')||'입력 이벤트만 관측',error||'통과',all.length,all.slice(0,-1).map(fail).filter(Boolean).join(' '),last.ms]);
}
function cell(value){
 const text=String(value).replace(/[\r\n]+/g,' ').replace(/"/g,'""');
 return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text+'"';
}
fs.writeFileSync(dst,'\uFEFF'+csv.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n',{flag:'wx'});
console.log({cases:cases.length,passed,signals,onlyEvent:passed-signals,retries});
if(passed!==cases.length)process.exitCode=1;
