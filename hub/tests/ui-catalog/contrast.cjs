module.exports = function install(){
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
  function luminance(color){
    ctx.clearRect(0,0,1,1)
    ctx.fillStyle=color
    ctx.fillRect(0,0,1,1)
    const [r,g,b,a]=ctx.getImageData(0,0,1,1).data
    if(a!==255)return
    const linear=x=>x<11?x/3294.6:((x/255+.055)/1.055)**2.4
    return linear(r)*.2126+linear(g)*.7152+linear(b)*.0722
  }
  window.catalogStyle=(e,c,state)=>{
    const font=parseFloat(c.fontSize),weight=parseInt(c.fontWeight)
    const radius=c.borderTopLeftRadius,border=c.borderTopWidth
    let bg=c.backgroundColor,fg=c.color,ratio
    let flat=state!=='비활성'&&Array.from(e.childNodes).some(n=>n.nodeType===3&&n.textContent.trim())
    for(let n=e;n&&flat;n=n.parentElement){
      const s=getComputedStyle(n)
      if(s.backgroundImage!=='none'||s.opacity!=='1'||s.filter!=='none'||s.mixBlendMode!=='normal'||['::before','::after'].some(k=>{
        const p=getComputedStyle(n,k)
        return !['none','normal'].includes(p.content)&&p.position==='absolute'&&(p.backgroundImage!=='none'||p.backgroundColor!=='rgba(0, 0, 0, 0)')
      }))break
      if(s.backgroundColor==='rgba(0, 0, 0, 0)')continue
      const a=luminance(fg),b=luminance(s.backgroundColor)
      if(a!=null&&b!=null)ratio=+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)
      break
    }
    const flags=[]
    if(ratio<(font>=24||font>=18.66&&weight>=700?3:4.5))flags.push('대비')
    if(e.matches('button,[role=tab],[role=radio],select,input:not([type=checkbox],[type=radio])')&&state!=='비활성'){
      if(Math.min(e.offsetWidth,e.offsetHeight)<24)flags.push('크기')
      if(e.scrollWidth>e.clientWidth+2&&!e.matches('input,select')&&c.textOverflow!=='ellipsis')flags.push('넘침')
    }
    return {font,weight,fg,bg,border,radius,ratio,flags}
  }
}
