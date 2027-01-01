'use strict';
module.exports=async({p,key,focus,enter,q})=>{
  await p.evaluate(()=>{
    const button=document.createElement('button');
    button.id='launchWiki';
    button.textContent='Open';
    document.body.append(button);
    button.onclick=()=>{
      const d=openDrawer({title:'QA',focus:true,bodyHTML:
        '<input id="first"><div contenteditable="true" id="edit">text</div>'+
        '<button id="nest">Open image</button><div inert><button>Off</button></div>'+
        '<div contenteditable="true" tabindex="-1">skip</div><button disabled>Disabled</button>'});
      d.querySelector('#nest').onclick=()=>previewChatImage(document.createElement('canvas').toDataURL(),'Image');
    };
  });
  await enter('#launchWiki');
  await key('Shift+Tab');await focus('#nest');
  await key('Tab');await focus('[data-drw-close]');
  await key('Tab');await focus('#first');
  await key('Tab');await focus('#edit');
  await key('Shift+Tab');await focus('#first');
  await key('Tab');await key('Tab');await focus('#nest');
  await key('Enter');await q('[data-chat-preview]').waitFor();
  for(const direction of ['Tab','Shift+Tab']){
    await key(direction);
    await focus('.drw-panel:has([data-chat-preview]) [data-drw-close]');
  }
  await key('Escape');await focus('#nest');
  await key('Escape');await focus('#launchWiki');
};
