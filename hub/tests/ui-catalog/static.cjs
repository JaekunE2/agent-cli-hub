'use strict'
const assert=require('node:assert/strict')
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const labels={light:'화이트',dark:'다크',black:'블랙',neural:'뉴럴',matrix:'매트릭스'}

// The Hub review frame blocks page scripts. Keep one copy of each image for both views.
module.exports=screens=>{
 const themes=[...new Set(screens.map(s=>s.theme))]
 const pages=new Map()
 for(const [index,s] of screens.entries()){
   assert.ok(Object.hasOwn(labels,s.theme))
   assert.ok(!s.mime||['image/webp','image/png'].includes(s.mime))
   assert.ok(/^[A-Za-z0-9+/]+={0,2}$/.test(s.pic))
   assert.ok([1280,390].includes(s.width))
   const name=esc(s.name)
   const caption=name+' · '+labels[s.theme]+' · '+s.width+'px'
   const tag='<figure data-palette="'+s.theme+'"><figcaption>'+s.width+'px</figcaption>'+
     '<img data-picture="'+index+'" loading="lazy" decoding="async" alt="'+caption+'" width="'+s.width+
     '" height="'+(s.width>500?900:844)+'" src="data:'+(s.mime||'image/png')+';base64,'+s.pic+'"></figure>'
   if(!pages.has(name))pages.set(name,[])
   pages.get(name).push(tag)
   delete s.pic
 }
 const choices=themes.map((t,i)=>'<label><input type="radio" name="color" value="'+t+'"'+
   (i?'':' checked')+'>'+labels[t]+'</label>').join('')
 const ordered=[...pages].sort(([a],[b])=>Number(b.startsWith('위키 ·'))-Number(a.startsWith('위키 ·')))
 const rows=ordered.map(([name,tags])=>'<details'+(name==='위키 · 문서'?' open':'')+
   '><summary>'+name+'</summary><div>'+tags.join('')+'</div></details>').join('')
 const css=themes.map(t=>'#catalog-preview:has([value="'+t+'"]:checked) [data-palette="'+t+'"]{display:block}').join('')
 return '<div id="catalog-preview"><style>'+css+'</style><header><strong><i></i> AGENT CLI HUB</strong> SAKUGA</header>'+
  '<main><h1>UI 비교</h1><p>'+pages.size+'개 화면 · '+screens.length+'장. 테마를 선택하고 화면 이름을 눌러 펼치세요. '+
  '요소 검색과 확대는 HTML 파일을 내려받아 브라우저에서 사용할 수 있습니다.</p>'+
  '<div role="radiogroup" aria-label="테마">'+choices+'</div>'+rows+'</main></div>'
}
