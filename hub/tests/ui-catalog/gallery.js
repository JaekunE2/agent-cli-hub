const $=id=>document.getElementById(id)
const {screens,items,source,examples,modes,demos,variants}=data
const preview=$('catalog-preview')
for(const img of preview.querySelectorAll('img[data-picture]')){
 const source=img.getAttribute('src')
 screens[Number(img.dataset.picture)].pic=source.slice(source.indexOf(',')+1)
}
preview.remove()
const format=mode=>mode.replace('-light','px · 화이트').replace('-dark','px · 다크').replace('-black','px · 블랙').replace('-neural','px · 뉴럴').replace('-matrix','px · 매트릭스')
const screen=i=>screens[i].name
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const photos=new Map()
function photo(index){
 if(!photos.has(index)){
  const bytes=Uint8Array.from(atob(screens[index].pic),ch=>ch.charCodeAt(0))
  photos.set(index,URL.createObjectURL(new Blob([bytes],{type:screens[index].mime||'image/png'})))
 }
 return photos.get(index)
}
function inArea(r){
 const area=$('area').value
 if(!area||area===screen(r.pages[0]))return r
 const idx=r.pages.find(i=>screen(i)===area)
 return idx===undefined?r:{...r,pages:[idx],box:r.coords?.[idx]||r.box}
}
function crop(it){
 const [x,y,w,h]=it.box,idx=it.pages[0]
 const k=Math.min(1,215/w,74/h),m=4
 return '<div class="shot"><div class="crop" style="width:'+(w*k+m*2)+'px;height:'+(h*k+m*2)+'px"><img alt="" src="'+photo(idx)+'" style="left:'+(m-x*k)+'px;top:'+(m-y*k)+'px;width:'+screens[idx].width*k+'px"></div></div>'
}
function tile(i){
 const r=inArea(items[i])
 const parts=[screen(r.pages[0]),r.state,r.group]
 const meta=r.box.slice(2).join(' × ')+' · 글자 '+r.font+'px · 반경 '+r.radius
 const warn=r.flags.length?'<em>'+r.flags.join(' · ')+' 확인</em>':''
 return '<button class="tile" data-item="'+i+'">'+crop(r)+'<small>'+esc(parts.join(' / '))+'</small><b>'+esc(r.label)+'</b><code>'+esc(r.key)+'</code><small>'+meta+'</small>'+warn+'</button>'
}
function sample([id,title,desc]){
 return '<button class="tile" data-sample="'+id+'">'+(data.thumbs[id]?'<img alt="" style="width:100%;height:126px;object-fit:contain" src="data:image/png;base64,'+data.thumbs[id]+'">':'')+'<span class="tag">'+esc(id)+'</span><b>'+esc(title)+'</b><small>'+esc(desc)+'</small></button>'
}
function locationRow([tag,id,file,line]){
 return '<div class="item"><strong>'+esc(id)+'</strong><code>'+esc(file)+':'+line+'</code></div>'
}
const dlg=document.querySelector('dialog')
function openDetail(title,html){
 $('title').textContent=title
 $('detail').innerHTML=html
 dlg.showModal()
 dlg.scrollTop=0
}
function closeDetail(){dlg.close();$('detail').replaceChildren()}
$('close').onclick=closeDetail
dlg.oncancel=closeDetail
dlg.onclick=e=>{if(e.target===dlg&&e.clientX<dlg.getBoundingClientRect().left)closeDetail()}
