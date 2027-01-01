'use strict';
const assert=require('node:assert/strict');

module.exports=async({p,key,focus,enter,q,heading})=>{
  const confirm='.hub-confirm [value=ok]';
  async function remove(){
    await enter('[data-delete]');
    await enter(confirm);
    await focus('[data-undo-delete]');
  }
  async function trash(){
    await key('Control+k');
    await focus('.wiki-find input');
    await key('Tab');await focus('[data-bin]');
    await key('Enter');
    await q('.wiki-archive').waitFor();
  }
  async function failOnce(action){
    await p.evaluate(action=>{
      const call=window.api;
      window.api=(url,opts)=>{
        if(opts?.method!=='POST'||opts.body?.action!==action)return call(url,opts);
        window.api=call;
        return Promise.reject(Error('fixture failure'));
      };
    },action);
  }
  await remove();
  await key('Enter');await focus(heading);
  await enter('[data-note-mode]');
  await q('.wiki-rich').fill('changed');
  await failOnce('save');
  await enter('[data-note-save]');
  await p.locator('.group-note-status').filter({hasText:'fixture failure'}).waitFor();
  await focus('[data-note-save]');
  await key('Enter');await focus(heading);
  await enter('[data-history]');
  await key('Escape');await focus('[data-history]');
  await key('Enter');
  await enter('[data-version]');
  await focus('[data-title]');
  await enter('[data-note-mode]');
  await enter(confirm);
  await focus(heading);
  await remove();
  await trash();
  await key('Escape');await focus('[data-bin]');
  await key('Enter');
  await failOnce('restore');
  await enter('[data-restore]');
  await p.locator('.wiki-archive + [role=status]').filter({hasText:'fixture failure'}).waitFor();
  await focus('[data-restore]');
  await key('Enter');await focus(heading);
  assert.equal(await q('.group-note-preview').innerText(),'changed');
  await remove();
  await trash();
  await enter('[data-purge]');
  await key('Escape');await focus('[data-purge]');
  await key('Enter');await enter(confirm);
  await focus(heading);
  assert.equal(await p.locator('[data-bin]').count(),0);
};
