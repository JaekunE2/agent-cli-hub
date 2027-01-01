'use strict';
const checks={
  remove:require('./native-structured-remove.cjs'),
  queue:require('./native-structured-queue.cjs'),
  reviewQueue:require('./native-structured-review-queue.cjs'),
  workflow:require('./native-structured-workflow.cjs'),
  auto:require('./native-structured-auto.cjs'),
  emptyHarness:require('./native-structured-empty-harness.cjs'),
  harness:require('./native-structured-harness.cjs'),
  reviews:require('./native-structured-reviews.cjs'),
  cooperation:require('./native-structured-cooperation.cjs'),
  rpc:require('./native-structured-rpc.cjs'),
  codeMode:require('./native-structured-code-mode.cjs'),
  task:require('./native-structured-task.cjs'),
  smartOnly:require('./native-structured-smart.cjs'),
  playbook:require('./native-structured-playbook.cjs'),
  wire:require('./native-structured-wire.cjs'),
  guards:require('./native-structured-guards.cjs'),
  events:require('./native-structured-events.cjs'),
  editBatch:require('./native-structured-edit-batch.cjs'),
  commands:require('./native-structured-commands.cjs'),
  edits:require('./native-structured-edits.cjs'),
  denials:require('./native-structured-denials.cjs'),
  sandbox:require('./native-structured-sandbox.cjs'),
  continuity:require('./native-structured-continuation.cjs'),
  only:require('./native-structured-provider-check.cjs'),
  vault:require('./native-structured-vault.cjs'),
  vaultUi:require('./native-structured-vault-ui.cjs'),
  vaultImport:require('./native-structured-vault-import.cjs'),
  vaultProbe:require('./native-structured-vault-probe.cjs'),
  stdio:require('./native-structured-stdio.cjs'),
  visibility:require('./native-structured-visibility.cjs'),
  profile:require('./native-structured-profile.cjs'),
  vaultBatch:require('./native-structured-vault-batch.cjs'),
  mcp:require('./native-structured-mcp.cjs'),
  servers:require('./native-structured-servers.cjs'),
  projectVault:require('./native-structured-project-vault.cjs')
};
module.exports=async(shared,cli)=>{
  const focus=process.env.HUB_NATIVE_DEV==='1'&&process.env.CCD_TEST_STRUCTURED_PROVIDERS;
  if(focus==='handoff'){
    await require('./native-structured-handoff.cjs')(shared);
    console.log('PASS delegation, cross-review and partial results');return;
  }
  if(focus==='watchdog')return require('./native-structured-watchdog.cjs')(shared);
  if(focus==='pluginRequests')return require('./native-plugins-requests.cjs')(shared);
  if(focus==='delivery')return require('./native-structured-delivery.cjs')(shared);
  if(focus==='tools'){
    await require('./native-structured-tools.cjs')(shared);
    console.log('PASS structured workspace tools');return;
  }
  if(focus==='direct'){
    await require('./native-structured-direct.cjs')(shared);
    console.log('PASS direct and bounded sidechat feed');return;
  }
  if(focus&&Object.hasOwn(checks,focus)){
    await checks[focus](shared);
    if(focus==='smartOnly')await require('./native-structured-questions.cjs')(shared);
    console.log('PASS structured subset',focus);return;
  }
  await require('./native-structured-delivery.cjs')(shared);
  await require('./native-structured-tools.cjs')(shared);
  await cli.check(shared);
  await require('./native-structured-questions.cjs')(shared);
  await require('./native-structured-images.cjs')(shared);
  await require('./native-structured-search.cjs')(shared);
  await checks.smartOnly(shared);
  await require('./native-structured-direct.cjs')(shared);
  await require('./native-structured-handoff.cjs')(shared);
  await require('./native-structured-gemini.cjs')(shared);
  for(const check of Object.values(checks))if(check!==checks.smartOnly)await check(shared);
  console.log('PASS direct calls, Gemini, isolated CLI, search, local structured chat, streaming, cancellation, queue, branches and read-only boundaries');
};
