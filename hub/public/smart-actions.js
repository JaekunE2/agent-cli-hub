'use strict';
window.smartActions=async function(row,turn,section) {
  const files=turn?.files||[],checks=turn?.checks||[],runs=turn?.runs||[];
  const group=(name,body)=>'<details '+(section===name?'open':'')+'>'+body+'</details>';
  const text=s=>esc(String(s||''));
  const host=openDrawer({title:'SMART · 작업 상세',width:640,focus:true,bodyHTML:
    '<section data-smart-report style="overflow-wrap:anywhere;line-height:1.65">'+
    '<div role="status" data-health>연결 상태 확인 중…</div>'+
    group('details','<summary>요청과 진행 기록</summary><div data-scope></div>'+
      (row.history||[]).map(h=>'<div>'+text(new Date(h.at).toLocaleTimeString())+' · '+text(h.message)+'</div>').join(''))+
    group('files','<summary>변경 비교 · '+files.length+'</summary>'+files.map((f,i)=>
      '<button type="button" class="ghost btn-sm" style="white-space:normal;text-align:start" data-diff="'+i+'" '+(f.hasDiff?'':'disabled')+'>'+text(f.path)+' '+(f.hasDiff?'':'비교 기록 없음')+'</button>').join(''))+
    group('checks','<summary>검증 결과 · '+(checks.length+runs.length)+'</summary>'+
      checks.map(c=>'<div><b>'+text(c.failed?'실패':c.count?'테스트 '+c.count+'개 통과':'종료 코드 0')+'</b> <code>'+text(c.command)+'</code></div>').join('')+
      runs.map(r=>'<div>'+text(r.kind)+' · '+text(r.status)+' '+text(r.path)+'</div>').join(''))+
    '<div class="row" style="flex-wrap:wrap;margin-top:var(--sp-2)" data-tools></div></section>'});
  const view=host.querySelector('[data-smart-report]');
  view.querySelectorAll('[data-diff]').forEach(b=>b.onclick=()=>{
    const f=files[b.dataset.diff]; openChatWorkDiff(turn.sid,f.id,f.path);
  });
  window.smartTools?.(view,row,turn);
};
