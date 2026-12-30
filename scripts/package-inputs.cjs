'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const extras=require('./package-extras.json');
const git=(...args)=>execFileSync('git',['ls-files','-z',...args],{encoding:'utf8'}).split('\0').filter(Boolean);
const scope=['hub','ai-usage','research-harness','LICENSE'];
const script=/^(hub\/(?:[^/]+|(?:public|office|plugins|adapters|convert-kit)\/.+)|ai-usage\/.+|research-harness\/.+)\.[cm]?js$/;
const browserFiles=new Set(extras);
const browserScript={test:file=>browserFiles.has(file)};
exports.script=script;
exports.browserScript=browserScript;
exports.nativeServer=['hub/terminal-receipts.js',
  'hub/delete-cli-record.js','hub/system-shells.js','hub/hud-days.js','hub/hud-brief.js',
  'hub/orphan-driver.js','hub/session-group-metrics.js',
  'hub/chbook-relay-client.js','hub/routes-relay.js',
  'hub/routes-schedules.js','hub/i18n.js','hub/lib-localjob.js','hub/hub-webhooks.js',
  'hub/external-triggers.js','hub/routes-automation.js','hub/notify.js','hub/instance.js',
  'hub/session-share.js','hub/session-relay.js','hub/routes-share.js','hub/crash-recovery.js',
  'hub/gdrive.js','hub/gflow-runner.js','hub/preview-workspace.js','hub/win-folder-picker.js',
  'hub/preview-diagnostics.js','hub/codex-accounts.js','hub/routes-git-review.js',
  'hub/structured-local-command.js','hub/app-update-switch.js','hub/calendar.js','hub/google-benefits.js','hub/hub-update.js',
  'hub/preview-install.js','hub/preview-node-worker.js','hub/preview-node.js','hub/preview-browser.js','hub/preview-routes.js','hub/remote-cli.js','hub/research.js',
  'hub/artifacts.js','hub/plugins.js','hub/conversation-branches.js','hub/schedule-worker.js','hub/schedule-term-runner.js','hub/schedules.js','hub/prompt-submission.js','hub/queued-chat.js',
  'hub/apps.js','hub/routes-projects.js','hub/routes-sessions.js','hub/routes-system.js',
  'hub/ccd.js','hub/plugins/web-apps/llm-web-bridge.js','hub/term-manager.js','hub/account-switch.js','hub/projects.js','hub/project-autopilot.js','hub/server.js','hub/plugins/delta-hub/server.js','hub/plugins/delta-hub/cli.js','hub/plugins/pickle/server.js',
  'hub/android-test-device.js','hub/android-test-routes.js','hub/hud-actions.js',
  'hub/chat-progress.js','hub/chat-progress-terminal.js','hub/immediate-send.js',
  'hub/chat-progress-agy.js',
  'hub/switch-recovery.js',
  'hub/ui-page.js','hub/ui-toggle-sheet.js','hub/ui-pack-cache.js','hub/ui-release.js',
  'hub/ui-bundle.js','hub/ui-bundle-assets.js',
  'hub/hub-supervisor.js','hub/hub-restart-watch.js',
  'hub/harness.js',
  'hub/hub-recovery.js','hub/hub-error-log.js','hub/hub-error-mail.js',
  'hub/hub-service-checks.js','hub/chbook-monitor.js',
  'hub/preview-keys.js','hub/preview-site.js','hub/preview-plan.js',
  'hub/hub-events.js','hub/hub-event-sampling.js',
  'hub/restart-guard.js',
  'hub/search-cache-save.js','hub/artifact-links.js',
  'hub/non-git-turn-snapshot.js','hub/git-checkpoints.js','hub/searchindex.js',
  'hub/office-bundle.js','hub/transcript-documents.js',
  'hub/console-folder-guard.js','hub/console-scope.js','hub/plugins/remote-gpu/cli.js','hub/tailnet-access.js',
  'hub/plugins/pickle/android.js','hub/plugins/pickle/phone-agent-models.js','hub/plugins/pickle/phone-agent.js',
  'hub/app-verification.js','hub/verification-runs.js',
  'hub/window-parent.js',
  'hub/service-adapters.js','hub/chbook-client.js','hub/chbook-share.js','hub/chbook-inbox.js','hub/chbook-followups.js',
  'hub/workspace-floorplan.js','hub/floorplan-diagram.js','hub/floorplan-diagram-store.js','hub/floorplan-diagram-matrix.js',
  'hub/plugins/pickle/phone-agent-guard.js','hub/plugins/pickle/cli.js',
  'hub/http-credentials.js','hub/http-json-body.js',
  'hub/plugins/llm/llm-agent.js','hub/plugins/llm/llm-agent-core.js',
  'hub/work-projects.js','hub/work-apps.js','hub/work-summary.js',
  'hub/plugins/pickle/handoff.js','hub/plugins/pickle/files.js','hub/plugins/pickle/sessions.js',
  'hub/task-subchat.js','hub/project-subchat-workspace.js','hub/artifact-pins.js',
  'hub/project-accounts.js',
  'hub/plugins/telegram/bridge.js',
  'hub/handoff-changes.js','hub/dots-sessions.js',
  'hub/plugins/drives/cli.js','hub/plugins/drives/server.js','hub/plugins/dooray/server.js','hub/plugins/gpt-rotation/cli.js','hub/plugins/web-apps/server.js',
  'hub/dots.js','hub/dots-artifacts.js','hub/dots-bridge.js','hub/dots-diagnostics.js','hub/dots-jobs.js','hub/dots-recovery.js','hub/dots-reply.js','hub/dots-session-scope.js',
  'hub/smart-health.js',
  'hub/project-integration.js',
  'hub/plugins/call-digest/server.js','hub/plugins/call-digest/cli.js','hub/plugins/telegram/server.js',
  'hub/preview-lease.js','hub/preview-scenario.js','hub/ccd-preview.js','hub/ccd-convert.js','hub/preview-history.js',
  'hub/project-candidate-git.js','hub/project-candidates.js','hub/dots-files.js','hub/dots-relay-proxy.js','hub/relay-app.js',
  'hub/preview-style.js','hub/preview-sheets.js','hub/preview-targets.js','hub/preview-control.js','hub/preview-check.js','hub/candidate-screen.js','hub/candidate-chat.js',
  'hub/relay-funnel.js','hub/candidate-recovery.js','hub/candidate-refine.js','hub/project-candidate-combine.js',
  'hub/plugins/pickle/assistant-mcp.js','hub/plugins/pickle/assistant-tools.js','hub/plugins/pickle/bird-store.js','hub/plugins/pickle/bird-web.js',
  'hub/plugins/hub-cleanup/server.js','hub/plugins/requests/github.js',
  'hub/preview-network.js','hub/preview-replay.js','hub/preview-takeover.js','hub/candidate-targets.js','hub/candidate-routes.js','hub/project-execution-events.js',
  'hub/project-history.js','hub/project-stop.js','hub/project-worktree.js',
  'hub/convert-kit/jelly-cli.js','hub/convert-kit/jelly-steps.js','hub/office/artifact-data.js','hub/office/artifact-pdf.js','hub/office/artifact-deps.js','hub/office/artifact-tools.js',
  'hub/plugins/requests/server.js','hub/plugins/requests/cli.js','hub/plugins/llm/cli.js',
  'hub/project-api-task.js','hub/quick-login.js','hub/quick-gate.js','hub/quick-check.js','hub/quick-tunnel.js','hub/vpn-listeners.js','hub/private-https.js',
  'hub/structured-local.js','hub/project-live-question.js','hub/project-merge-window.js','hub/convert-kit/catalog.js',
  'hub/convert-kit/jelly.js','hub/convert-kit/index.js','hub/convert-kit/filee.js','hub/plugins/remote-gpu/delta-stage.js','hub/gpu.js',
  'hub/structured-local-patch.js','hub/structured-local-delete.js',
  'hub/project-refs.js','hub/project-contract.js',
  'hub/session-hook-transport.js','hub/tool-hooks.js','hub/gpu-transfers.js','hub/project-model-quota.js',
  'hub/plugins/remote-gpu/ssh-process.js','hub/plugins/remote-gpu/transfer.js',
  'hub/project-check-env.js','hub/project-early-files.js','hub/project-early-snapshot.js','hub/project-early-batch.js','hub/project-early-review.js','hub/schedule-transport.js',
  'hub/structured-claude.js','hub/project-merge-preview.js','hub/project-test-times.js','hub/ssh-python.js',
  'hub/project-review-api.js','hub/gpu-server-store.js','hub/structured-acp.js','hub/structured-codex.js','hub/structured-providers.js',
  'hub/terminal-response.js','hub/stall-reason.js','hub/schedule-fields.js',
  'hub/project-api-merge.js','hub/project-conflict-files.js','hub/project-conflict-sections.js','hub/chat-queue-state.js','hub/sidechat-feed.js','hub/transcript-text.js','hub/session-wiki.js',
  'hub/recent-fallback.js','hub/recent-loader.js','hub/jsonl-lines.js',
  'hub/codex-goal.js','hub/project-batch-merge.js',
  'hub/structured-chat.js',
  'hub/term-events.js','hub/project-baseline.js','hub/project-scope-watch.js',
  'hub/hook-reporter.js','hub/tool-activity-hooks.js','hub/startup-choice.js','hub/structured-chat-routes.js',
  'hub/project-improvement.js','hub/project-board-input.js','hub/project-board-summary.js','hub/project-session-runs.js','hub/project-native-activity.js','hub/project-focus.js','hub/project-code-map.js',
  'hub/plugins/mobile-web/push-api.js','hub/plugins/mobile-web/push-service.js','hub/plugins/mobile-web/push-store.js','hub/plugins/mobile-web/push-wire.js','hub/plugins/mobile-web/push-terms.js','hub/plugins/mobile-web/push-title.js','hub/plugins/mobile-web/push-delivery.js','hub/plugins/mobile-web/server.js',
  'hub/vault-cli-ops.js','hub/unified-vault.js',
  'hub/project-api-evidence.js','hub/vault-formats.js','hub/ccd-collab.js','hub/ccd-collab-wait.js',
  'hub/project-team-exit.js','hub/project-team-recovery.js','hub/project-team-coordinate.js','hub/session-chains.js','hub/chat-progress-context.js','hub/chat-progress-transcript.js',
  'hub/project-requests.js','hub/relay-workflow.js','hub/ai-delegation.js','hub/codex-owner.js','hub/chat-progress-run.js',
  'hub/workspace-trust.js','hub/project-wake.js','hub/project-wake-target.js','hub/project-wake-deliver.js','hub/project-team-receipts.js','hub/routes-project-collab.js',
  'hub/routes-workspace-folders.js','hub/routes-workspace-prefs.js','hub/workspace-contexts.js','hub/workspace-execution.js','hub/workspace-launch.js','hub/workspace-paths.js','hub/workspace-rule-files.js','hub/workspace-sessions.js',
  'hub/check-metrics.js','hub/project-collab.js','hub/project-collab-request.js','hub/project-dialogue.js','hub/project-dialogue-turns.js',
  'hub/chat-work-patch.js','hub/chat-work-result.js',
  'hub/agy-background-tasks.js','hub/agy-subagents.js','hub/subagent-events.js','hub/subagent-state.js','hub/subagent-files.js','hub/subagent-monitor.js','hub/chat-cooperation.js','hub/chat-work-diff.js',
  'hub/review-return.js','hub/review-batch.js','hub/review-queue.js',
  'hub/project-verification.js','hub/project-review-gate.js','hub/agy-swap.js',
  'hub/chat-progress-store.js','hub/chat-progress-session.js',
  'hub/codex-account-config.js','hub/codex-resume.js','hub/project-review-target.js','hub/project-review-run.js','hub/project-check-batches.js','hub/project-check-review.js','hub/project-check-evidence.js','hub/vault-mcp-check.js',
  'hub/structured-stdio.js','hub/structured-local-codex-patch.js','hub/project-harness.js','hub/project-review-inputs.js','hub/project-review-settings.js',
  'hub/project-chat-storage.js','hub/chat-progress-state.js','hub/chat-progress-provider.js','hub/chat-progress-direct.js',
  'hub/adapters/agy.js','hub/adapters/claude.js','hub/adapters/codex.js','hub/adapters/cursor.js','hub/adapters/index.js',
  'hub/project-reply.js','hub/project-reply-changes.js','hub/project-terminal-reply-changes.js','hub/agy-delete.js',
  'hub/session-worktree.js','hub/session-isolation.js','hub/codex-started.js','hub/codex-queued-prompt.js',
  'hub/playbook-extractor.js','hub/session-worktree-rollback.js',
  'hub/project-capacity.js','hub/project-terminal-resume.js','hub/project-structured-reply.js','hub/project-api-resume.js',
  'hub/vault-skill-check.js','hub/skill-batch.js','hub/skill-snapshot.js',
  'hub/project-events.js','hub/chat-progress-prompt.js','hub/claude-composer.js',
  'hub/term-interruption.js','hub/slash-discovery.js','hub/vault-edit.js','hub/vault-target-review.js','hub/skill-cache.js','hub/skill-report.js',
  'hub/codex-token-ledger.js','hub/codex-token-recovery.js','hub/project-response.js',
  'hub/project-retry.js','hub/interactive-term-input.js','hub/codex-token-events.js','hub/codex-token-storage.js','hub/codex-token-watcher.js',
  'hub/forge.js','hub/forge-events.js','hub/gitlab-session.js','hub/smart-usage.js','hub/structured-local-folders.js',
  'hub/structured-local-vault.js','hub/chat-progress-routes.js',
  'hub/session-ci-watch.js','hub/forge-watch.js','hub/sandbox-routes.js','hub/structured-local-sandbox.js','hub/structured-local-sandbox-manager.js','hub/structured-local-sandbox-runtime.js','hub/structured-local-sandbox-probe.js','hub/sandbox-desktop-bridge.js',
  'hub/account-prefs.js','hub/codex-reset-credits.js','hub/codex-token-report.js','hub/codex-token-estimate.js','hub/codex-token-quota.js','hub/codex-token-quota-state.js','hub/codex-token-calibration.js','hub/project-ci-watch.js',
  'hub/forge-gh.js','hub/forge-review.js','hub/forge-pipeline.js','hub/forge-notes.js','hub/forge-action.js','hub/project-ci.js','hub/project-ci-rest.js','hub/chat-progress-limit.js',
  'hub/git-inspector.js','hub/project-start-recovery.js','hub/cli-failure.js','hub/chat-progress-parser.js',
  'hub/checkpoint-compat.js','hub/terminal-engine.js','hub/terminal-launch.js','hub/term-screen-cache.js','hub/pty-write-queue.js',
  'hub/project-validation.js','hub/project-dispatch.js','hub/pty-resync.js','hub/terminal-viewer.js','hub/terminal-viewer-acks.js','hub/terminal-output.js','hub/terminal-approval.js',
  'hub/git-internal-paths.js','hub/git-restore-guard.js','hub/structured-local-search.js','hub/agy-quota.js',
  'hub/project-file-runs.js','hub/project-writer.js','hub/project-dependencies.js','hub/project-start-guard.js',
  'hub/agy-session.js','hub/account-recommendation.js','hub/git-session.js','hub/git-session-action.js',
  'hub/project-wiki.js','hub/project-wiki-pages.js','hub/project-wiki-backup.js',
  'hub/project-git-meta.js','hub/project-cleanup-status.js','hub/project-leader-activity.js','hub/api-chat-handoff.js','hub/git-conflicts.js','hub/git-rebase.js',
  'hub/agy-workspaces.js',
  'hub/project-release.js','hub/project-result-files.js','hub/structured-local-direct.js','hub/structured-local-sessions.js',
  'hub/project-leader.js','hub/version-files.js','hub/project-version-status.js',
  'hub/git-range.js','hub/gemini-chat.js','hub/gemini-chat-routes.js','hub/chat-session-group.js',
  'hub/git-target.js','hub/git-session-files.js','hub/gemini-generate.js','hub/gemini-stream.js',
  'hub/project-providers.js',
  'hub/project-wiki-context.js','hub/project-leader-feed.js','hub/project-leader-outcome.js','hub/project-receipt.js','hub/project-plan-files.js','hub/project-plan-guard.js','hub/project-plan-review.js','hub/project-scope-digest.js',
  'hub/queue-edit.js','hub/project-prompt.js','hub/workspace-everything.js','hub/everything-discovery.js','hub/everything-download.js','hub/session-objective.js','hub/session-cost.js',
  'hub/project-auto-model.js','hub/project-execution-settings.js','hub/project-checks.js','hub/project-ownership.js','hub/project-task-selection.js','hub/project-plan.js',
  'hub/chat-progress-activity.js','hub/chat-progress-goal.js','hub/session-checks.js','hub/terminal-delivery-trace.js','hub/direct-codex-stream.js',
  'hub/app-store-github.js','hub/app-store-local.js','hub/app-store.js',
  'hub/markdown-signals.js','hub/project-memory-auto.js','hub/direct-call-history.js','hub/gemini-chat-images.js','hub/session-traces.js','hub/term-hibernation.js','hub/dormant-term-cleanup.js','hub/app-store-fetch.js',
  'hub/shared-library.js','hub/shared-history.js','hub/shared-write.js','hub/shared-index.js','hub/shared-recall.js','hub/memory-wiki.js','hub/memory-wiki-links.js','hub/memory-wiki-targets.js',
  'hub/app-runtime.js',
  'hub/settings-backup.js',
  'hub/structured-chat-updates.js','hub/structured-delivery.js','hub/structured-local-glob.js','hub/structured-local-read-tools.js','hub/structured-local-images.js','hub/artifact-reviews.js','hub/artifact-review-region.js',
  'hub/wiki-recovery.js','hub/wiki-query.js',
  'hub/routes-backup.js','hub/code-workspace.js','hub/code-workspace-file-search.js','hub/code-workspace-operations.js','hub/structured-message-quote.js','hub/structured-local-tool-args.js','hub/structured-local-tool-compat.js','hub/wiki-storage.js',
  'hub/memory-store.js','hub/memory-files.js','hub/memory-migrate.js','hub/project-memory.js','hub/project-memory-links.js','hub/project-memory-text.js','hub/local-llm-servers.js','hub/local-llm-compatibility.js','hub/local-llm-probes.js',
  'hub/git-review-stamp.js','hub/git-workspace.js','hub/git-reviewed-commit.js',
  'hub/git-history.js','hub/git-line-stats.js','hub/git-commit-files.js','hub/session-edit-overlaps.js','hub/project-context.js','hub/project-impact.js','hub/project-regression.js',
  'hub/chbook.js','hub/chbook-issues.js','hub/chbook-activity.js'];
// Source-only extensions have no installed wrapper to retire.
exports.nativeExtensions=[
  'hub/relay-page.js',
  'hub/external-wiki.js','hub/external-wiki-meta.js','hub/obsidian-vaults.js',
  
  'hub/term-cpu.js',
  'hub/wiki-sources.js','hub/wiki-project.js','hub/wiki-job-api.js','hub/wiki-jobs.js','hub/wiki-worker.js','hub/wiki-batch.js','hub/wiki-transaction.js','hub/wiki-entries.js','hub/wiki-limits.js','hub/wiki-web.js','hub/wiki-ocr.js','hub/wiki-original.js','hub/memory-catalog.js','hub/memory-select.js','hub/memory-evidence.js','hub/memory-rank.js',
  'hub/session-backup.js','hub/session-gzip.js','hub/session-preview.js','hub/session-preview-worker.js',
  'hub/memory-history.js','hub/memory-rebuild.js','hub/memory-turn.js'];
exports.nativeImport=['hub/import-existing.js','hub/import-commit.js','hub/import-portable.js'];
exports.nativePolicies=['session-policy','dispatch-policy','terminal-recovery','recovery-args'].map(n=>'hub/'+n+'.js');
const buildOnly=new Set(['hub/office/browser-tools.mjs','hub/office/browser-data.mjs','hub/office/browser-pdf.mjs','hub/convert-kit/embed.mjs','hub/office/build.cjs']);
const retired=new Set(require('./retired-scripts.json'));
exports.scriptStatus=()=>{
  const files=git('--',...scope).filter(f=>script.test(f));
  const pending=files.filter(f=>!browserFiles.has(f)&&!buildOnly.has(f));
  const ported=[...retired].filter(f=>!files.includes(f)).length;
  return {total:ported+pending.length,ported,pending,browser:files.filter(f=>browserFiles.has(f)).length,
    build:files.filter(f=>buildOnly.has(f)).length};
};
exports.pendingScripts=()=>exports.scriptStatus().pending;
function inputs(){
  const files=new Set(git('--',...scope));
  for(const f of browserFiles){
    if(!files.has(f)||retired.has(f)||!/^hub\/(public|office|plugins|convert-kit)\/[\w/-]+\.js$/.test(f))
      throw Error('Invalid browser asset '+f);
  }
  for(const f of buildOnly)files.delete(f);
  for(const f of files)if(script.test(f)&&!browserFiles.has(f))throw Error('Unexpected script '+f);
  const missing=git('--others','--exclude-standard','--',...scope).filter(f=>script.test(f));
  if(missing.length)throw Error('Review unlisted scripts: '+missing.join(', '));
  return files;
}
exports.inputs=inputs;
if(require.main===module){
  process.chdir(path.resolve(__dirname,'..'));
  const files=inputs();
  console.log('Package inputs checked:',files.size);
  const pending=git('--others','--exclude-standard','--','scripts/installer','scripts/native-core','scripts/bytecode',
    'scripts/*.cjs','scripts/*.ps1','scripts/*.nsi','scripts/*.json',...scope).filter(f=>files.has(f)||f.startsWith('scripts/'));
  if(pending.length)throw Error('Untracked build inputs: '+pending.length+'\n'+pending.slice(0,5).join('\n'));
}
