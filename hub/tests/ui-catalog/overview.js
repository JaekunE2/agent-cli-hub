// Pair both widths from one screen. No Hub session or network connection is needed.
const names=[...new Set(screens.map(s=>s.name))]
const themes=[...new Set(screens.map(s=>s.theme))]
function openScreens(area='위키 · 문서',theme='light'){
 options('area','화면',names)
 options('mode','테마',themes)
 for(const o of Array.from($('mode').options).slice(1))o.text=format('-'+o.value).split(' · ')[1]
 for(const id of ['area','mode'])$(id).options[0].remove()
 $('area').value=names.includes(area)?area:names[0]
 $('mode').value=themes.includes(theme)?theme:themes[0]
}
function showScreens(){
 const area=$('area').value,theme=$('mode').value
 const group=screens.map((s,i)=>[s,i]).filter(([s])=>s.theme===theme&&s.name===area)
 $('count').textContent=area+' · '+group.length+'개 화면'
 $('more').hidden=true
 $('results').className='pair'
 $('results').innerHTML=group.map(([s,i])=>{
   const n=items.filter(r=>r.pages.includes(i)).length
   return '<section><div class="pair-title"><b>'+s.width+'px</b><button data-browse="'+i+'">'+n+'개 요소 보기</button></div>'+
     '<button class="expand" data-full="'+i+'" aria-label="'+esc(area)+' '+s.width+'px 크게 보기"><img alt="'+esc(area)+'" src="'+photo(i)+'"></button></section>'
 }).join('')||'<p>선택한 조합의 화면이 없습니다.</p>'
}
function enlarge(i){
 const s=screens[i]
 openDetail(s.name+' · '+format(s.width+'-'+s.theme),
    '<button id="actual" aria-pressed="false">원본 크기</button><div class="full-shot" tabindex="0"><img alt="'+esc(s.name)+'" src="'+photo(i)+'"></div>')
 $('actual').onclick=()=>{
   const big=dlg.querySelector('.full-shot').classList.toggle('actual')
   $('actual').textContent=big?'화면에 맞추기':'원본 크기'
   $('actual').setAttribute('aria-pressed',String(big))
 }
}
function browse(i){
 const s=screens[i]
 jump(1)
 $('area').value=s.name
 $('mode').value=s.width+'-'+s.theme
 render()
 tabs[1].focus()
}
