function inspect(i){
 const r=inArea(items[i]),idx=r.pages[0],{width}=screens[idx],height=width>500?900:844
 const [x,y,w,h]=r.box
 const note='글자 '+r.font+'px / '+r.weight+' · 높이 '+h+'px · 반경 '+r.radius+' · 테두리 '+r.border
 openDetail(r.label,crop(r)+'<b>'+esc(screen(idx))+' · '+format(r.mode)+' · '+r.state+'</b><p>'+note+'<br>글자색 '+esc(r.fg)+'<br>배경색 '+esc(r.bg)+'<br>명암비 '+(r.ratio?r.ratio+' 대 1':'자동 판정 제외')+'</p><code>'+esc(r.key)+'</code><button id="find" class="jump">같은 선택자 비교</button><button id="code" class="jump">코드에서 찾기</button><div class="context"><img alt="원래 화면" src="'+photo(idx)+'"><mark style="left:'+x/width*100+'%;top:'+y/height*100+'%;width:'+w/width*100+'%;height:'+h/height*100+'%"></mark></div>')
 $('find').onclick=()=>jump(1,r.key)
 $('code').onclick=()=>jump(3,r.key.match(/\[(.*?)\]/)?.[1]||r.key.split('.').slice(0,2).join('.'))
}
window.addEventListener('message',e=>{
 if(e.data==='close-sample'&&e.source===$('detail').querySelector('iframe')?.contentWindow)closeDetail()
})
function demo(id){
 const [,title,desc]=examples.find(x=>x[0]===id)
 openDetail(title,'<p>'+esc(desc)+'</p><code>'+esc(id)+'</code><iframe title="예제 미리보기" sandbox="allow-scripts"></iframe>')
 const frame=$('detail').querySelector('iframe')
 frame.srcdoc='<meta charset="utf-8"><style>body,main{display:grid;place-items:center}body{margin:0;min-height:100vh;overflow-x:hidden}</style><main></main>'+'<script>addEventListener("keydown",e=>{if(e.key==="Escape")parent.postMessage("close-sample","*")})<'+'/script>'+demos.map(s=>'<script data-sample="'+id+'" src="data:text/javascript;base64,'+s+'"><'+'/script>').join('')
}
$('guide').onclick=()=>openDetail('판정 기준','<p>실제 Hub 코드를 테스트 데이터로 실행해 수집했습니다. 개인 대화와 실제 계정 정보는 사용하지 않았습니다. AI Relay는 Hub 안에서 공통 테마를 적용한 상태입니다.</p><p>같은 화면 폭과 테마에서 선택자와 상태가 같은 컨트롤의 높이·글자 크기·모서리·테두리가 다르면 나란히 표시합니다. 의도한 차이일 수 있습니다.</p><p>단색 배경에 직접 표시되는 일반 텍스트는 명암비 4.5, 큰 글씨는 3 미만을 표시합니다. 투명도·이미지·사선 등 판독이 불확실한 항목은 수동으로 확인하세요.</p><p>버튼 등의 너비나 높이가 24px 미만이거나 내용이 가로로 넘치면 표시합니다. 클릭 영역의 간격과 예외는 별도 검토가 필요합니다.</p><p>전체 요소에는 수집 시 화면에 보인 표본이 들어갑니다. 동일 표본은 한 번만 표시합니다. 코드 위치는 HTML과 JS의 정적 태그 및 생성 구문 후보로, 동적 조건과 숨긴 상태를 모두 재현하지는 않습니다.</p>')
