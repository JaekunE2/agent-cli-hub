const fs=require('node:fs'),path=require('node:path')
const dir=path.resolve(process.argv[2])
const read=file=>fs.readFileSync(path.resolve(__dirname,file),'utf8')
const modes=['1280-light','390-light','1280-dark','390-black']
const data=file=>JSON.parse(read(path.join(dir,file+'.json')))
const screens=modes.flatMap(data),examples=data('examples'),source=require('./source.cjs')()
const items=[],byKey=new Map()
for(const [idx,screen] of screens.entries()){
 for(const row of screen.rows){
   const {key,label,box:[,,w,h],font,weight,radius,border,bg,fg,state,group}=row
   const mode=screen.width+'-'+screen.theme
   const id=[mode,key,label,state,w,h,font,weight,radius,border,bg,fg].join('|')
   const old=byKey.get(id)
   if(old){old.pages.push(idx);continue}
   const item={...row,mode,pages:[idx]}
   items.push(item)
   byKey.set(id,item)
 }
 delete screen.rows
}
const pairs=new Map()
for(const item of items){
 const {mode,key,state,group,box:[,,,h],font,radius,border}=item
 if(!['버튼','아이콘','탭','선택 메뉴','입력','라디오','스위치','체크박스'].includes(group)||h>60)continue
 const k=[mode,key,state].join('/')
 if(!pairs.has(k))pairs.set(k,new Map())
 pairs.get(k).set([h,font,radius,border].join('/'),item)
}
const variants=[...pairs.values()].filter(v=>v.size>1).map(v=>[...v.values()].map(e=>items.indexOf(e)))
const demos=['core','controls','preview'].map(f=>Buffer.from(read('../../public/sakuga-'+f+'.js')).toString('base64'))
const payload=JSON.stringify({thumbs:data('thumbs'),items,screens,examples,source,demos,variants,modes}).replace(/</g,'\\u003c')
const js=['gallery','panel','results','viewer'].map(name=>read(name+'.js')).join('\n')
const style=['catalog','details'].map(name=>read(name+'.css')).join('\n')
const cover=path.join(dir,'preview.png')
const preview=fs.existsSync(cover)?'<noscript><style>header,main{display:none}</style><p>전체 보기에서 열어 검색하고 비교하세요.</p><img style="width:100%" alt="Hub UI 비교 화면" src="data:image/png;base64,'+fs.readFileSync(cover).toString('base64')+'"></noscript>':''
const html=read('index.html').replace('<header>',()=>preview+'<header>').replace('/*styles*/',()=>style).replace('/*payload*/',()=>payload).replace('/*code*/',()=>js)
fs.writeFileSync(path.join(dir,'Hub-Sakuga.html'),html)
console.log({screens:screens.length,examples:examples.length,source:source.length,items:items.length,variants:variants.length,issues:items.filter(r=>r.flags.length).length,bytes:Buffer.byteLength(html)})
