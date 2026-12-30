'use strict';
const assert=require('node:assert/strict');
module.exports=pkg=>{
  const core=pkg('../runtime/hub-native.node');
  const original=require('../research-harness/lib/reviewgate');
  for(const goal of ['','P9_review','P10_submission','P1_ideation'])
    assert.equal(core.reviewApplies(goal),original.applies({config:{goal}}));
  for(const text of [...original.REC_ORDER,'weak-REJECT','verdict: strong accept','unknown','']){
    assert.equal(core.reviewRank(text),original.recIndex(text));
  }
  require('./check-native-limits.cjs')(core);
  assert.deepEqual(core.catalogHits(['ABC','한글 ABC','한글'],'abc'),[0,1]);
  assert.equal(core.disconnectedOwner(true,1,0,15000),false);
  assert.equal(core.disconnectedOwner(true,1,0,15001),true);
  assert.equal(core.disconnectedOwner(true,1,14999,15001),false);
  assert.equal(core.disconnectedOwner(false,1,0,15001),false);
  assert.match(core.uiScript('chat-ui.js'),/ach\.chatLiveScreen/);
  assert.equal(core.uiScript('../server.js'),null);
  console.log('Native rules and embedded UI passed');
};
