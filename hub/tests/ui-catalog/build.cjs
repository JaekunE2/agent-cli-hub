const fs=require('node:fs'),path=require('node:path')
const dir=path.resolve(process.argv[2])
const read=file=>fs.readFileSync(path.resolve(__dirname,file),'utf8')
const modes=['light','dark','black','neural','matrix'].flatMap(t=>['1280-'+t,'390-'+t])
  .filter(m=>fs.existsSync(path.join(dir,m+'.json')))
if(!modes.length)throw Error('No captured modes')
const data=file=>JSON.parse(read(path.join(dir,file+'.json')))
const screens=modes.flatMap(data),examples=data('examples'),source=require('./source.cjs')()
const items=[],byKey=new Map()
for(const [idx,screen] of screens.entries()){
 for(const row of screen.rows){
   const {key,label,box:[,,w,h],font,weight,radius,border,bg,fg,state,group}=row
   const mode=screen.width+'-'+screen.theme
   const id=JSON.stringify([mode,key,label,state,group,w,h,font,weight,radius,border,bg,fg,row.flags,row.ratio])
   const old=byKey.get(id)
   if(old){
     if(old.pages.at(-1)!==idx){
       old.pages.push(idx)
       if(row.box[0]!==old.box[0]||row.box[1]!==old.box[1])(old.coords??={})[idx]=row.box
     }
     continue
   }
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
async function write(){
await require('./compact.cjs')(screens)
const preview=require('./static.cjs')(screens)
const payload=JSON.stringify({thumbs:data('thumbs'),items,screens,examples,source,demos,variants,modes}).replace(/</g,'\\u003c')
const js=['gallery','panel','results','overview','viewer'].map(name=>read(name+'.js')).join('\n')
const style=['catalog','details','static'].map(name=>read(name+'.css')).join('\n')
const html=read('index.html').replace('<header>',()=>preview+'<header>').replace('/*styles*/',()=>style).replace('/*payload*/',()=>payload).replace('/*code*/',()=>js)
fs.writeFileSync(path.join(dir,'Hub-Sakuga.html'),html)
console.log({screens:screens.length,examples:examples.length,source:source.length,items:items.length,variants:variants.length,issues:items.filter(r=>r.flags.length).length,bytes:Buffer.byteLength(html)})
}
write().catch(e=>{console.error(e);process.exitCode=1})
