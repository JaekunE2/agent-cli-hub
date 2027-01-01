const tabs=[...document.querySelectorAll('nav button:not(#screens)'),$('screens')]
let tab,limit
const entries=items.map((_,i)=>i)
const flags=entries.filter(i=>items[i].flags.length).map(i=>[i])
const byType=examples.map(([k])=>k.startsWith('fx-')?'이펙트':'컴포넌트')
const groups=[...new Set(items.map(i=>i.group))]
const has=(r,v)=>!v||r===v
function options(id,label,arr){
 const s=$(id)
 s.hidden=!arr.length
 s.replaceChildren(new Option(label,''))
 for(const x of new Set(arr))s.add(new Option(id==='mode'?format(x):x,x))
}
function jump(n,q=''){
 if(dlg.open)closeDetail()
 tab=n
 tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
 $('query').value=q
 $('query').hidden=n===4
 options('mode','모든 테마',n<2?modes:[])
 options('kind','전체 유형',n===4?[]:n===3?source.map(x=>x[0]).sort():n===2?['컴포넌트','이펙트']:groups)
 options('area','모든 화면',n<2?screens.map(r=>r.name):[])
 if(n===4)openScreens()
 $('lead').textContent=[
 '같은 선택자에서 모양이 달라진 사례와 크기·대비 확인 대상입니다. 항목을 눌러 원래 위치를 확인하세요.',
 '화면에서 수집한 요소를 유형별로 비교하세요. 중복 항목은 대표 화면으로 묶었습니다.',
 '컴포넌트 31개와 이펙트 51개입니다. 카드를 눌러 예제를 실행하세요.',
 'Hub와 AI Relay에서 찾은 태그와 요소 생성 위치입니다. 실행 화면에 나타나지 않는 코드도 포함합니다.',
 '테마와 화면을 선택해 데스크톱과 모바일을 비교하세요. 이미지를 누르면 원본 크기로 볼 수 있습니다.'
 ][n]
 render()
}
tabs.forEach((b,i)=>b.onclick=()=>jump(i))
$('clear').onclick=()=>jump(tab)
$('filters').oninput=()=>render()
$('more').onclick=()=>render(true)
$('results').onclick=e=>{
 const b=e.target.closest('button')
 if(b?.dataset.full)enlarge(+b.dataset.full)
 if(b?.dataset.browse)browse(+b.dataset.browse)
 if(b?.dataset.item)inspect(+b.dataset.item)
 if(b?.dataset.sample)demo(b.dataset.sample)
}
$('total').textContent=new Set(screens.map(s=>s.name)).size+'개 화면 · '+modes.length+'개 조합 · '+items.length.toLocaleString('ko-KR')+'개 표본'
jump(4)
