'use strict'
// Resolve the same control after periodic redraws. A trial never activates the control.
module.exports=async function actionability(frame,mobile){
 await frame.evaluate(()=>{
  window.catalogTarget=e=>{
   if(!e.matches('button,input,select,textarea,a[href],summary,[contenteditable=true],[tabindex],[role=tab],[role=option],[role=button],[role=switch],[role=radio],[role=combobox]'))return ''
   const parts=[]
   for(let n=e;n;n=n.parentElement){
    if(n.id){
     const selector=n.localName+'#'+CSS.escape(n.id)
     if(document.querySelectorAll(selector).length===1){parts.unshift(selector);break}
    }
    if(n.matches('.drw-panel[role="dialog"][aria-label]')){
     // Drawers are siblings of short-lived notifications. Anchor to their titles.
     const drawer='.drw-panel[aria-label="'+CSS.escape(n.getAttribute('aria-label'))+'"]'
     if(document.querySelectorAll(drawer).length===1){parts.unshift(drawer);break}
    }
    if(n.matches('dialog[open]')&&document.querySelectorAll('dialog[open]').length===1){
     parts.unshift('dialog[open]')
     break
    }
    if(n.name&&n.getAttribute('name')){
     const field=n.localName+'[name='+CSS.escape(n.getAttribute('name'))+']'
     if(document.querySelectorAll(field).length===1){parts.unshift(field);break}
    }
    const key=n.getAttributeNames().find(k=>k.startsWith('data-'))
    if(key){
     const selector=n.localName+'['+CSS.escape(key)+']'
     if(document.querySelectorAll(selector).length===1){parts.unshift(selector);break}
    }
    const index=n.parentElement?[...n.parentElement.children].indexOf(n)+1:1
    parts.unshift(n.localName+':nth-child('+index+')')
   }
   const selector=parts.join('>')
   if(document.querySelector(selector)!==e)throw Error('Selector mismatch')
   return selector
  }
 })
 const rows=await frame.evaluate(require('./measure.cjs'),true)
 const stats={visible:rows.length,disabled:0,pass:0,failed:[],actions:[]}
 for(const {key,label,group,state,target} of rows){
  if(!target)continue
  if(state==='비활성'){stats.disabled++;continue}
  const el=frame.locator(target)
  try{
   const trial={trial:true}
   if(mobile)await el.tap(trial)
   else await el.click(trial)
   stats.pass++
   stats.actions.push([key,label,group,state])
  }catch(e){
   const reason=!(await el.count())?'removed':/intercepts pointer/.test(e.message)?'obscured':
     /not enabled/.test(e.message)?'disabled':/not visible/.test(e.message)?'not visible':e.name
   stats.failed.push({key,label,group,state,reason})
  }
 }
 return stats
}
