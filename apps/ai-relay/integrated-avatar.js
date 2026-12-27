export function avatar(name){
  const el=document.createElement('span')
  el.className='flow-avatar'
  el.setAttribute('aria-hidden','true')
  el.dataset.ai=name
  return el
}
