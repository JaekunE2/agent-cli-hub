function render(append=false){
 if(tab===4)return showScreens()
 const mode=$('mode').value,kind=$('kind').value,area=$('area').value
 const q=$('query').value.trim().toLowerCase()
 const match=s=>s.toLowerCase().includes(q)
 function filter(i){
   const r=items[i]
   return has(r.mode,mode)&&has(r.group,kind)&&(!area||r.pages.some(j=>screen(j)===area))&&
     match([r.group,r.state,r.label,r.key,...r.flags,...r.pages.map(screen)].join(' '))
 }
 const types=['높이','글자','반경','테두리']
 function group(ids){
   const r=items[ids[0]]
   const diff=types.filter((_,i)=>new Set(ids.map(id=>{
     const x=items[id]
     return [x.box[3],x.font,x.radius,x.border][i]
   })).size>1)
   const title=ids.length===1?r.flags.join(' · ')+' 확인':diff.join(' · ')+' 차이'
   return '<section class="set"><h3>'+title+'　<code>'+esc(r.key)+' · '+format(r.mode)+'</code></h3><div class="deck">'+ids.map(tile).join('')+'</div></section>'
 }
 const priority=ids=>ids.length===1?1:new Set(ids.map(i=>items[i].label)).size===1?0:2
 const arr=[
   ()=>[...variants,...flags].filter(row=>row.some(filter)).sort((a,b)=>priority(a)-priority(b)),
   ()=>entries.filter(filter).sort((a,b)=>items[a].group.localeCompare(items[b].group,'ko')),
   ()=>examples.filter((x,i)=>has(byType[i],kind)&&match(x.join(' '))).sort((a,b)=>Number(a[0].startsWith('fx-'))-Number(b[0].startsWith('fx-'))),
   ()=>source.filter(x=>has(x[0],kind)&&match(x.join(' ')))
 ][tab]()
 const n=[8,40,82,150][tab]
 limit=append?limit+n:n
 $('count').textContent=arr.length+' '+['그룹','개','개','곳'][tab]
 $('results').className=tab===0||tab===3?'list':''
 $('results').innerHTML=arr.slice(0,limit).map([group,tile,sample,locationRow][tab]).join('')||'<p>일치하는 항목이 없습니다. 필터를 초기화해 보세요.</p>'
 $('more').hidden=arr.length<=limit
}
