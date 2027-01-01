'use strict';
const measure=require('./wiki-components-measure.cjs'),contrast=require('./wiki-components-contrast.cjs');
const themes=['light','dark','black','matrix','neural'];
module.exports=({p,width,kind,root,id,rows,shot,check})=>async(stage,select)=>{
  for(const theme of themes){
    const actual=await p.evaluate(async t=>{
      if(document.documentElement.dataset.theme!==t)applyTheme(t,{remote:true});
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return document.documentElement.dataset.theme;
    },theme);
    check(actual===theme,'theme '+theme);
    if(kind==='group'||theme==='light')await shot(stage+'-'+theme);
    if(width===1280&&stage==='tools'){
      for(let i=0;i<7;i++){
        if(i)await p.keyboard.press('Tab');
        const issue=await p.evaluate(measure.focus,i);
        check(!issue,theme+' tool '+i+' '+issue);
      }
      for(let i=6;i>0;i--)await p.keyboard.press('Shift+Tab');
      check(!await p.evaluate(measure.focus,0),theme+' reverse tab');
    }
    const scope=id+'-'+stage+'-'+theme;
    const row=await p.evaluate(measure,{select,root,scope});
    row.contrast=await p.evaluate(contrast,['.wk-menu small','.wk-on','.wk-items button:not(.wk-on)',
      '.wk-menu form label','.wk-menu form select','.wk-menu form input','.wk-menu form button',
      '[data-insert]','[data-more]','[data-note-mode]','.wiki-page .md:not([hidden]) blockquote',
      '.wiki-page .md:not([hidden]) a','.wk-tray a','.wiki-tools button','.wk-options select',
      '.wk-widget[data-kind=안내]','.group-note-status','[data-note-save]:enabled']);
    rows.push({...row,stage,id,theme});
    if(!row.count||row.outer>1||row.clipped.length||row.over.length||row.blocked.length||row.unnamed.length||
      row.small.some(label=>!label.startsWith('A:'))){
      check(false,stage+'-'+theme+' geometry');
    }
  }
};
