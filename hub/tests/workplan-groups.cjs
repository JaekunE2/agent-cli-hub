'use strict';
// Focused UI and API regressions. A shared scenario is assigned to one wave only.
module.exports={
  W1:`preview-many-browser relay-actions-browser relay-actions-entry relay-team-boundaries
  ascii-style-browser navigation-preferences-browser status-tabs-browser window-frame-browser
  chat-tool-groups-browser chat-tool-window-browser chat-plan-delivery-browser smart-snapshot-order-browser
  smart-goal-states-browser turn-state-browser
  chat-progress-browser chat-progress-agy-browser chat-progress-quick-browser chat-progress-race-browser
  chat-events-browser chat-quick-events-browser answer-stream-browser structured-stream-browser
  hud-actions-browser hud-days-browser hud-work-browser hud-parity-registered-browser
  remote-lazy-browser remote-toggle-browser
  sidebar-open-rows-browser terminal-hidden-stream-browser terminal-viewer-order-browser terminal-viewer-dock-browser
  terminal-viewer-stall-browser remote-feed-during-read-browser hud-draft-browser
  vault-runners-browser sidebar-latency-browser sidebar-history-delete-browser workspace-scope-browser
  w1-visual-badges w1-visual-relay w1-visual-smart terminal-agy-browser terminal-ime-browser
  terminal-grid-browser terminal-long-stream-browser terminal-prompts-browser terminal-question-history-browser
  quota-browser usage-identity-browser usage-gemini-browser usage-existing-browser usage-existing-fast
  sidebar-latency-sample astra-shell-browser astra-chat-browser astra-drawers-browser`.split(/\s+/),
  W2:`project-mobile-parity-browser schedule-legacy-browser schedule-legacy-edit schedule-legacy-state
  schedule-legacy-event schedule-legacy-timer scripts/check-native-schedule-timer
  project-api-native-browser project-model-native-browser project-execution-native-browser
  schedule-chain-browser project-leader-browser project-parallel-browser structured-candidates-browser
  project-parity-browser project-parity-requests project-parity-cli project-parity-reply
  project-history-parity-browser project-history-parity-api project-history-parity-targets project-history-parity-draft
  schedule-parity-browser schedule-parity-recovery schedule-parity-archive candidate-parity-browser
  session-hint-progress-browser chat-progress-eta-browser smart-goal-live-browser project-status-browser
  goal-actions-browser goal-theme-browser header-draft-browser shortcuts-browser theme-phase-browser
  w2-visual-browser w2-visual-recent-browser calendar-phase-browser home-phase-browser schedule-phase-browser
  schedule-existing-browser scripts/native-schedule-existing-check voice-phase-browser voice-phase-terminal-browser
  goal-local-browser astra-settings-browser astra-settings-extra-browser astra-boards-browser`.split(/\s+/),
  W3:`project-nongit-browser
  app-verification-browser code-concurrent-browser mobile-artifact-browser worktree-path-browser
  addons-browser backup-session-browser converted-history-browser converted-history-restart converter-phase-browser
  converter-roundtrip-browser converter-kit-native-browser converted-media-browser
  preview-parity-artifact-browser preview-parity-cards-browser preview-parity-lab-browser
  remote-session-browser phone-link-browser integrity-browser update-package-browser
  update-phase-browser update-branch-recovery update-protected-state
  update-installed-browser restart-pending-browser`.split(/\s+/),
  W4:`structured-failure-groups
  sandbox-flag-browser isolation-browser project-cas-browser project-evidence-browser storage-safety-browser`.split(/\s+/),
  W5:`project-handoff-parity-api project-handoff-parity-browser project-delivery-phases project-delivery-results
  queue-edit-tabs-browser chat-work-undo-browser
  artifact-element-browser workspace-parity-browser transport-parity-browser
  session-model-sync-browser session-account-label-browser account-choices-browser
  session-group-folders-api session-group-folders-browser group-folder-resume
  terminal-reattach-browser terminal-reconnect-browser terminal-existing-restart terminal-existing-answer
  terminal-existing-log terminal-receipt-http-browser terminal-receipt-poll-browser terminal-receipt-wire-browser
  terminal-stream-receipt-browser terminal-trace-browser console-delivery-browser structured-delivery-browser
  project-children-browser schedule-pending-browser version-evidence-browser version-evidence-relay`.split(/\s+/),
  W6:`project-memory-parity-browser wiki-catalog-actions
  wiki-mermaid-theme-browser wiki-focus-browser wiki-english-browser wiki-blocks-browser wiki-all-browser wiki-style-relay-browser
  session-group-note-browser session-wiki-shortcut-browser wiki-lazy-browser wiki-relay-browser wiki-recovery-browser
  wiki-recovery-boundaries
  memory-search-browser memory-share-browser memory-wiki-policy-browser memory-boundary memory-lookup memory-recall memory-budget
  memory-learning memory-skills memory-skills-browser memory-skill-preview
  memory-evidence memory-capabilities wiki-existing-browser wiki-existing-transcripts
  memory-slow-send memory-transcripts memory-transcripts-browser
  astra-wiki-browser astra-wiki-small astra-shared-browser wiki-components-browser wiki-insert-browser
  wiki-code-actions-browser astra-shared-mobile wiki-path-history wiki-shared-extra-browser
  wiki-fast-recovery search-rust-navigation-browser`.split(/\s+/),
  W7:`attention-sync-browser review-fallback review-fallback-guards review-fallback-verdict
  web-push-browser web-push-closed-browser web-push-online-browser web-push-order-browser
  web-push-permission-browser web-push-relay-browser web-push-tabs-browser web-push-worker-recovery-browser
  device-pairing-browser notification-reply-browser quick-approval-browser project-review-settings-browser provider-browser vault-update-browser`.split(/\s+/)
};
