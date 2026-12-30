#include "common.h"
#include "update.h"
#include "retire.h"
#include <cassert>
#include <string>
#include <fstream>
#include <filesystem>
int wmain(int argc,wchar_t** argv){
    namespace fs=std::filesystem;
    const auto root=fs::temp_directory_path()/("hub-retire-"+std::to_string(GetCurrentProcessId()));
    assert(fs::create_directory(root));
    auto dir=root/"hub"/"public";
    fs::create_directories(dir);
    auto asset=dir/"old.js";
    auto link=dir/"link.js";
    const auto key=L"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad|old.js";
    std::ofstream(asset)<<"modified";
    assert(!retireAsset(root.c_str(),key)&&fs::exists(asset));
    std::ofstream(asset)<<"abc";
    fs::create_hard_link(asset,link);
    assert(!retireAsset(root.c_str(),key)&&fs::exists(asset));
    fs::remove(link);
    assert(retireAsset(root.c_str(),key)&&!fs::exists(asset));
    assert(!retireAsset(root.c_str(),key));
    auto mobile=root/"hub"/"plugins"/"mobile-web";
    fs::create_directories(mobile);
    auto gpu=mobile.parent_path()/"remote-gpu";
    fs::create_directory(gpu);
    std::ofstream(mobile/"custom.js")<<"abc";
    assert(!retireAsset(root.c_str(),(std::wstring(key,65)+L"hub/plugins/mobile-web/custom.js").c_str(),true));
    assert(fs::remove(mobile/"custom.js"));
    fs::create_directories(root/"hub"/"adapters");
    fs::create_directories(root/"hub"/"office");
    fs::create_directories(root/"hub"/"convert-kit");
    auto unknown=root/"hub"/"adapters"/"custom.js";
    std::ofstream(unknown)<<"abc";
    assert(!retireAsset(root.c_str(),(std::wstring(key,65)+L"hub/adapters/custom.js").c_str(),true));
    assert(fs::remove(unknown));
    for(auto name:{L"console-folder-guard.js",L"console-scope.js",L"plugins/remote-gpu/cli.js",L"tailnet-access.js",
        L"plugins/pickle/android.js",L"plugins/pickle/phone-agent-models.js",L"plugins/pickle/phone-agent.js",
        L"office-bundle.js",L"transcript-documents.js",
        L"non-git-turn-snapshot.js",L"git-checkpoints.js",L"searchindex.js",
        L"search-cache-save.js",L"artifact-links.js",
        L"restart-guard.js",
        L"hub-events.js",L"hub-event-sampling.js",
        L"preview-keys.js",L"preview-site.js",L"preview-plan.js",
        L"hub-service-checks.js",L"chbook-monitor.js",
        L"hub-recovery.js",L"hub-error-log.js",L"hub-error-mail.js",
        L"harness.js",
        L"hub-supervisor.js",L"hub-restart-watch.js",
        L"ui-page.js",L"ui-toggle-sheet.js",L"ui-pack-cache.js",L"ui-release.js",
        L"ui-bundle.js",L"ui-bundle-assets.js",
        L"switch-recovery.js",
        L"chat-progress-agy.js",
        L"chat-progress.js",L"chat-progress-terminal.js",L"immediate-send.js",
        L"android-test-device.js",L"android-test-routes.js",L"hud-actions.js",
        L"app-verification.js",L"verification-runs.js",
        L"window-parent.js",
        L"service-adapters.js",L"chbook-client.js",L"chbook-share.js",L"chbook-inbox.js",L"chbook-followups.js",
        L"workspace-floorplan.js",L"floorplan-diagram.js",L"floorplan-diagram-store.js",L"floorplan-diagram-matrix.js",
        L"plugins/pickle/phone-agent-guard.js",L"plugins/pickle/cli.js",
        L"http-credentials.js",L"http-json-body.js",
        L"plugins/llm/llm-agent.js",L"plugins/llm/llm-agent-core.js",
        L"work-projects.js",L"work-apps.js",L"work-summary.js",
        L"plugins/pickle/handoff.js",L"plugins/pickle/files.js",L"plugins/pickle/sessions.js",
        L"task-subchat.js",L"project-subchat-workspace.js",L"artifact-pins.js",
        L"project-accounts.js",
        L"plugins/telegram/bridge.js",
        L"handoff-changes.js",L"dots-sessions.js",
        L"plugins/drives/cli.js",L"plugins/drives/server.js",L"plugins/dooray/server.js",L"plugins/gpt-rotation/cli.js",L"plugins/web-apps/server.js",
        L"dots.js",L"dots-artifacts.js",L"dots-bridge.js",L"dots-diagnostics.js",L"dots-jobs.js",L"dots-recovery.js",L"dots-reply.js",L"dots-session-scope.js",
        L"smart-health.js",
        L"project-integration.js",
        L"plugins/call-digest/server.js",L"plugins/call-digest/cli.js",L"plugins/telegram/server.js",
        L"preview-lease.js",L"preview-scenario.js",L"ccd-preview.js",L"ccd-convert.js",L"preview-history.js",
        L"project-candidate-git.js",L"project-candidates.js",L"dots-files.js",L"dots-relay-proxy.js",L"relay-app.js",
        L"preview-style.js",L"preview-sheets.js",L"preview-targets.js",L"preview-control.js",L"preview-check.js",L"candidate-screen.js",L"candidate-chat.js",
        L"relay-funnel.js",L"candidate-recovery.js",L"candidate-refine.js",L"project-candidate-combine.js",
        L"plugins/pickle/assistant-mcp.js",L"plugins/pickle/assistant-tools.js",L"plugins/pickle/bird-store.js",L"plugins/pickle/bird-web.js",
        L"plugins/hub-cleanup/server.js",L"plugins/requests/github.js",
        L"preview-network.js",L"preview-replay.js",L"preview-takeover.js",L"candidate-targets.js",L"candidate-routes.js",L"project-execution-events.js",
        L"project-history.js",L"project-stop.js",L"project-worktree.js",
        L"convert-kit/jelly-cli.js",L"convert-kit/jelly-steps.js",L"office/artifact-data.js",L"office/artifact-pdf.js",L"office/artifact-deps.js",L"office/artifact-tools.js",
        L"plugins/requests/server.js",L"plugins/requests/cli.js",L"plugins/llm/cli.js",
        L"project-api-task.js",L"quick-login.js",L"quick-gate.js",L"quick-check.js",L"quick-tunnel.js",L"vpn-listeners.js",L"private-https.js",
        L"structured-local.js",L"project-live-question.js",L"project-merge-window.js",L"convert-kit/catalog.js",
        L"convert-kit/jelly.js",L"convert-kit/index.js",L"convert-kit/filee.js",L"plugins/remote-gpu/delta-stage.js",L"gpu.js",
        L"structured-local-patch.js",L"structured-local-delete.js",
        L"project-refs.js",L"project-contract.js",
        L"session-hook-transport.js",L"tool-hooks.js",L"gpu-transfers.js",L"project-model-quota.js",
        L"plugins/remote-gpu/ssh-process.js",L"plugins/remote-gpu/transfer.js",
        L"project-check-env.js",L"project-early-files.js",L"project-early-snapshot.js",L"project-early-batch.js",L"project-early-review.js",L"schedule-transport.js",
        L"structured-claude.js",L"project-merge-preview.js",L"project-test-times.js",L"ssh-python.js",
        L"project-review-api.js",L"gpu-server-store.js",L"structured-acp.js",L"structured-codex.js",L"structured-providers.js",
        L"terminal-response.js",L"stall-reason.js",L"schedule-fields.js",
        L"project-api-merge.js",L"project-conflict-files.js",L"project-conflict-sections.js",L"chat-queue-state.js",L"sidechat-feed.js",L"transcript-text.js",L"session-wiki.js",
        L"recent-fallback.js",L"recent-loader.js",L"jsonl-lines.js",
        L"codex-goal.js",L"project-batch-merge.js",
        L"structured-chat.js",
        L"term-events.js",L"project-baseline.js",L"project-scope-watch.js",
        L"hook-reporter.js",L"tool-activity-hooks.js",L"startup-choice.js",L"structured-chat-routes.js",
        L"project-improvement.js",L"project-board-input.js",L"project-board-summary.js",L"project-session-runs.js",L"project-native-activity.js",L"project-focus.js",L"project-code-map.js",
        L"plugins/mobile-web/push-api.js",L"plugins/mobile-web/push-service.js",L"plugins/mobile-web/push-store.js",L"plugins/mobile-web/push-wire.js",L"plugins/mobile-web/push-terms.js",L"plugins/mobile-web/push-title.js",L"plugins/mobile-web/push-delivery.js",L"plugins/mobile-web/server.js",
        L"vault-cli-ops.js",L"unified-vault.js",
        L"project-api-evidence.js",L"vault-formats.js",L"ccd-collab.js",L"ccd-collab-wait.js",
        L"project-team-exit.js",L"project-team-recovery.js",L"project-team-coordinate.js",L"session-chains.js",L"chat-progress-context.js",L"chat-progress-transcript.js",
        L"project-requests.js",L"relay-workflow.js",L"ai-delegation.js",L"codex-owner.js",L"chat-progress-run.js",
        L"workspace-trust.js",L"project-wake.js",L"project-wake-target.js",L"project-wake-deliver.js",L"project-team-receipts.js",L"routes-project-collab.js",
        L"routes-workspace-folders.js",L"routes-workspace-prefs.js",L"workspace-contexts.js",L"workspace-execution.js",L"workspace-launch.js",L"workspace-paths.js",L"workspace-rule-files.js",L"workspace-sessions.js",
        L"check-metrics.js",L"project-collab.js",L"project-collab-request.js",L"project-dialogue.js",L"project-dialogue-turns.js",
        L"chat-work-patch.js",L"chat-work-result.js",
        L"agy-background-tasks.js",L"agy-subagents.js",L"subagent-events.js",L"subagent-state.js",L"subagent-files.js",L"subagent-monitor.js",L"chat-cooperation.js",L"chat-work-diff.js",
        L"review-return.js",L"review-batch.js",L"review-queue.js",
        L"project-verification.js",L"project-review-gate.js",L"agy-swap.js",
        L"chat-progress-store.js",L"chat-progress-session.js",
        L"codex-account-config.js",L"codex-resume.js",L"project-review-target.js",L"project-review-run.js",L"project-check-batches.js",L"project-check-review.js",L"project-check-evidence.js",L"vault-mcp-check.js",
        L"structured-stdio.js",L"structured-local-codex-patch.js",L"project-harness.js",L"project-review-inputs.js",L"project-review-settings.js",
        L"project-chat-storage.js",L"chat-progress-state.js",L"chat-progress-provider.js",L"chat-progress-direct.js",
        L"adapters/agy.js",L"adapters/claude.js",L"adapters/codex.js",L"adapters/cursor.js",L"adapters/index.js",
        L"project-reply.js",L"project-reply-changes.js",L"project-terminal-reply-changes.js",L"agy-delete.js",
        L"session-worktree.js",L"session-isolation.js",L"codex-started.js",L"codex-queued-prompt.js",
        L"playbook-extractor.js",L"session-worktree-rollback.js",
        L"project-capacity.js",L"project-terminal-resume.js",L"project-structured-reply.js",L"project-api-resume.js",
        L"vault-skill-check.js",L"skill-batch.js",L"skill-snapshot.js",
        L"project-events.js",L"chat-progress-prompt.js",L"claude-composer.js",
        L"term-interruption.js",L"slash-discovery.js",L"vault-edit.js",L"vault-target-review.js",L"skill-cache.js",L"skill-report.js",
        L"codex-token-ledger.js",L"codex-token-recovery.js",L"project-response.js",
        L"project-retry.js",L"interactive-term-input.js",L"codex-token-events.js",L"codex-token-storage.js",L"codex-token-watcher.js",
        L"forge.js",L"forge-events.js",L"gitlab-session.js",L"smart-usage.js",L"structured-local-folders.js",
        L"structured-local-vault.js",L"chat-progress-routes.js",
        L"session-ci-watch.js",L"forge-watch.js",L"sandbox-routes.js",L"structured-local-sandbox.js",L"structured-local-sandbox-manager.js",L"structured-local-sandbox-runtime.js",L"structured-local-sandbox-probe.js",L"sandbox-desktop-bridge.js",
        L"account-prefs.js",L"codex-reset-credits.js",L"codex-token-report.js",L"codex-token-estimate.js",L"codex-token-quota.js",L"codex-token-quota-state.js",L"codex-token-calibration.js",L"project-ci-watch.js",
        L"forge-gh.js",L"forge-review.js",L"forge-pipeline.js",L"forge-notes.js",L"forge-action.js",L"project-ci.js",L"project-ci-rest.js",L"chat-progress-limit.js",
        L"git-inspector.js",L"project-start-recovery.js",L"cli-failure.js",L"chat-progress-parser.js",
        L"checkpoint-compat.js",L"terminal-engine.js",L"terminal-launch.js",L"term-screen-cache.js",L"pty-write-queue.js",
        L"project-validation.js",L"project-dispatch.js",L"pty-resync.js",L"terminal-viewer.js",L"terminal-viewer-acks.js",L"terminal-output.js",L"terminal-approval.js",
        L"git-internal-paths.js",L"git-restore-guard.js",L"structured-local-search.js",L"agy-quota.js",
        L"project-file-runs.js",L"project-writer.js",L"project-dependencies.js",L"project-start-guard.js",
        L"agy-session.js",L"account-recommendation.js",L"git-session.js",L"git-session-action.js",
        L"project-wiki.js",L"project-wiki-pages.js",L"project-wiki-backup.js",
        L"project-git-meta.js",L"project-cleanup-status.js",L"project-leader-activity.js",L"api-chat-handoff.js",L"git-conflicts.js",L"git-rebase.js",
        L"agy-workspaces.js",
        L"project-release.js",L"project-result-files.js",L"structured-local-direct.js",L"structured-local-sessions.js",
        L"project-leader.js",L"version-files.js",L"project-version-status.js",
        L"git-range.js",L"gemini-chat.js",L"gemini-chat-routes.js",L"chat-session-group.js",
        L"git-target.js",L"git-session-files.js",L"gemini-generate.js",L"gemini-stream.js",
        L"project-providers.js",
        L"project-wiki-context.js",L"project-leader-feed.js",L"project-leader-outcome.js",L"project-receipt.js",L"project-plan-files.js",L"project-plan-guard.js",L"project-plan-review.js",L"project-scope-digest.js",
        L"queue-edit.js",L"project-prompt.js",L"workspace-everything.js",L"everything-discovery.js",L"everything-download.js",L"session-objective.js",L"session-cost.js",
        L"project-auto-model.js",L"project-execution-settings.js",L"project-checks.js",L"project-ownership.js",L"project-task-selection.js",L"project-plan.js",
        L"chat-progress-activity.js",L"chat-progress-goal.js",L"session-checks.js",L"terminal-delivery-trace.js",L"direct-codex-stream.js",
        L"app-store-github.js",L"app-store-local.js",L"app-store.js",
        L"markdown-signals.js",L"project-memory-auto.js",L"direct-call-history.js",L"gemini-chat-images.js",L"session-traces.js",L"term-hibernation.js",L"dormant-term-cleanup.js",L"app-store-fetch.js",
        L"shared-library.js",L"shared-history.js",L"shared-write.js",L"shared-index.js",L"shared-recall.js",L"memory-wiki.js",L"memory-wiki-links.js",L"memory-wiki-targets.js",
        L"app-runtime.js",
        L"settings-backup.js",
        L"structured-chat-updates.js",L"structured-delivery.js",L"structured-local-glob.js",L"structured-local-read-tools.js",L"structured-local-images.js",L"artifact-reviews.js",L"artifact-review-region.js",
        L"wiki-recovery.js",L"wiki-query.js",
        L"routes-backup.js",L"code-workspace.js",L"code-workspace-file-search.js",L"code-workspace-operations.js",L"structured-message-quote.js",L"structured-local-tool-args.js",L"structured-local-tool-compat.js",L"wiki-storage.js",
        L"memory-store.js",L"memory-files.js",L"memory-migrate.js",L"project-memory.js",L"project-memory-links.js",L"project-memory-text.js",L"local-llm-servers.js",L"local-llm-compatibility.js",L"local-llm-probes.js",
        L"git-review-stamp.js",L"git-workspace.js",L"git-reviewed-commit.js",
        L"git-history.js",L"git-line-stats.js",L"git-commit-files.js",L"session-edit-overlaps.js",L"project-context.js",L"project-impact.js",L"project-regression.js",
        L"chbook.js",L"chbook-issues.js",L"chbook-activity.js",
        L"terminal-receipts.js",L"terminal-stream-receipts.js",L"terminal-answer.js",L"terminal-preview.js",L"remote-rows.js",L"schedule-chat-runner.js",L"schedule-app-outputs.js"}){
        auto service=root/"hub"/name;
        const auto folder=service.parent_path();
        const bool created=fs::create_directories(folder);
        auto serviceKey=std::wstring(key,65)+L"hub/"+name;
        std::ofstream(service)<<"edited";
        assert(!retireAsset(root.c_str(),serviceKey.c_str(),true)&&fs::exists(service));
        std::ofstream(service)<<"abc";
        fs::create_hard_link(service,link);
        assert(!retireAsset(root.c_str(),serviceKey.c_str(),true)&&fs::exists(service));
        fs::remove(link);
        assert(retireAsset(root.c_str(),serviceKey.c_str(),true)&&!fs::exists(service));
        if(created)assert(fs::remove(folder));
    }
    auto host=root/"hub"/"ptyhost.js";
    std::ofstream(host)<<"abc";
    auto hostKey=std::wstring(key,65)+L"hub/ptyhost.js";
    assert(!retireAsset(root.c_str(),key,true));
    assert(retireAsset(root.c_str(),hostKey.c_str(),true)&&!fs::exists(host));
    auto usage=root/"ai-usage";
    fs::create_directory(usage);
    auto file=usage/"server.js";
    auto usageKey=std::wstring(key,65)+L"ai-usage/server.js";
    auto unsafeKey=std::wstring(key,65)+L"hub/../ai-usage/server.js";
    std::ofstream(file)<<"abc";
    assert(!retireAsset(root.c_str(),unsafeKey.c_str(),true));
    assert(!retireAsset(root.c_str(),usageKey.c_str()));
    assert(retireAsset(root.c_str(),usageKey.c_str(),true)&&!fs::exists(file));
    fs::remove(usage);
    if(argc==2){
        auto h=root/"research-harness",hooks=h/"hooks",entry=hooks/"stop.js";
        fs::create_directories(hooks);
        std::ofstream(entry)<<"abc";
        auto k=std::wstring(key,65)+L"research-harness/hooks/stop.js";
        auto clean=[&](){return retireAsset(root.c_str(),k.c_str(),true);};
        assert(!clean());
        std::ofstream(h/"config.json")<<"{}";
        assert(!clean());
        fs::copy_file(argv[1],h/"config.json",fs::copy_options::overwrite_existing);
        fs::create_directory(root/"research");
        assert(!clean());
        fs::remove(root/"research");
        SetEnvironmentVariableW(L"RH_PROJECTS_ROOT",L"custom");
        assert(!clean());
        SetEnvironmentVariableW(L"RH_PROJECTS_ROOT",nullptr);
        assert(clean()&&!fs::exists(entry));
        fs::remove(h/"config.json");
        fs::remove(hooks);
        fs::remove(h);
    }
    fs::remove(dir);
    assert(fs::remove(gpu));
    assert(fs::remove(mobile));
    assert(fs::remove(mobile.parent_path()));
    fs::remove(root/"hub"/"adapters");
    fs::remove(root/"hub"/"office");
    fs::remove(root/"hub"/"convert-kit");
    fs::remove(root/"hub");
    fs::remove(root);
}
