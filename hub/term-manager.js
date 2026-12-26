'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { uuidTime } = require('./transcript-documents');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { Terminal: HeadlessTerminal } = require('@xterm/headless');
const { broadcast: broadcastTerm } = require('./terminal-output');
const { ACTIVE_SCROLLBACK, useTermScreen } = require('./term-screen-cache');
const { createTermScreenMonitor } = require('./term-events');
const { agyQueuedPromptAdded, codexHistorySearchActive, flushNewAgyQueue } = require('./immediate-send');
const { composerText, staleCodexMessage, hasCodexPasteDraft, isPlaceholder, submitPrompt } = require('./prompt-submission');
const { prepareAgyPrompt, unwrapChatPrompt } = require('./project-prompt');
const { startupChoice } = require('./startup-choice');
const { withoutClaudeSuggestion } = require('./claude-composer');
const { agyStatusFromScreen: explicitAgyStatus } = require('./agy-session');
const { requiredMcpMessage } = require('./vault-cli-ops');
const { resolveLaunchFolders } = require('./workspace-launch');
const { nativeFolderKey } = require('./workspace-execution');
const { WorkspaceError } = require('./workspace-paths');
const cliAdapters = require('./adapters');
const { MISSING_SOURCE, MISSING_SOURCE_MESSAGE, missingCodexSourceOnScreen } = require('./codex-resume');
const { chatQueueState } = require('./chat-queue-state');
const codexQueuedPromptAdded = require('./codex-queued-prompt');
const codexStarted = require('./codex-started');
const { isCodexGoalCommand, codexGoalContext } = require('./codex-goal');
const { canDeferTerminalRecovery } = require('./term-hibernation');

const SESSION_ENV = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(CHILD_SESSION|SESSION_ID|SESSION_ATTENDED|MESSAGING_SOCKET|MESSAGING_TOKEN|ENTRYPOINT|EXECPATH))$/;
const CODEX_BUSY = /esc to interrupt|esc to cancel|\(\s*(?:\d+[hms]\s*)+•\s*esc\b|^\s*◦\s+\S[^\n]*\(\s*(?:\d+[hm]\s*)?\d+[hms]?(?:\s*[•.]|\s*…|$)/im;
const SUBMIT_DELAY = 350;
const TERM_OUTPUT_LIMIT = 400_000;
const HEADLESS_CODEX_COLS = 200;
const RESTART_NOTE = '[대시보드 재시작으로 세션이 자동 재개됨] 재시작 직전에 진행 중이던 작업(백그라운드 대기·셸 포함)이 중단됐을 수 있습니다. 상태를 확인하고 필요한 것은 다시 실행해 이어서 진행하세요.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const consoleSubmitDelay = (text) => SUBMIT_DELAY + Math.min(6000, String(text || '').length * 6);
const safeUploadName = (n) => (String(n || 'file').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(-120) || 'file');

const { matchesLaunch } = require('./interactive-term-input');
const { quickApprovalId } = require('./terminal-approval');
const { terminalResponse } = require('./terminal-response');
const { readAgySubagents } = require('./agy-subagents');
const { agyBackgroundTasks } = require('./agy-background-tasks');
const { transcriptFile: subagentTranscriptFile } = require('./subagent-files');

function isFolderTrustPrompt(lines) {
  const rows = lines.map(line => line.trim().replace(/^[│┃║╎]\s*|\s*[│┃║╎]$/g, '')).filter(Boolean);
  // A ready composer below a trust dialog means the dialog is an earlier screen, not an input blocker.
  const composer = rows.findLastIndex(row => {
    const marker = /^[›❯>](?:\s+|$)(.*)$/.exec(row);
    return marker && (!marker[1] || isPlaceholder(marker[1]));
  });
  const active = rows.slice(composer + 1);
  const header = /^(?:\?\s*)?(?:Do you (?:want to )?trust\b|Trust (?:this|the) (?:folder|workspace|directory)\b|Quick safety check\b|Is this a project you created or one you trust\b|이 (?:폴더|디렉터리|작업 공간).{0,35}신뢰)/i;
  const choices = active.map(row => row.replace(/^(?:[›❯>▶]\s*)?(?:\d+[.)]\s*)?/, ''));
  const trust = choices.some(row => /^(?:Yes,\s*I trust\b|Trust (?:this|the) (?:folder|workspace|directory)\b|Trust and continue\b|예[,，]?\s*신뢰)/i.test(row));
  const decline = choices.some(row => /^(?:No,\s*(?:exit|go back|continue without these permissions)\b|No,?\s*(?:do not|don't) trust\b|Back to Agent Command Center\b|Open restricted\b|아니요(?:[,，\s.]|$))/i.test(row));
  const stated = active.some(row => header.test(row));
  const proceed = choices.some(row => /^Yes,\s*(?:proceed|continue)\b/i.test(row));
  if (decline && (trust || stated && proceed)) return true;
  if (stated && trust && active.some(row => /^[›❯>▶]\s*(?:\d+[.)]\s*)?(?:Yes, I trust this folder|Trust and continue)\b/i.test(row))) return true;
  return header.test(active.at(-1) || '') && /[?？]$/.test(active.at(-1));
}

function codexHookConfirmation(screen) {
  const rows = screen.trimEnd().split('\n').slice(-24).map(line => line.trim().replace(/^[│┃║╎]\s*|\s*[│┃║╎]$/g, ''));
  const header = rows.findLastIndex(line => /^\s*(?:Hooks? need(?:s)? review|\d+ hooks? (?:are|is) new or changed\.?)[ \t]*$/i.test(line));
  if (header < 0) return null;
  const options = [];
  for (const line of rows.slice(header + 1)) {
    const choice = /^\s*([›❯>]\s+)?(?:\d+[.)]\s+)?(Review hooks?|Trust all(?: hooks)?(?: and continue)?|Continue without trusting(?:\s*\([^)]*\))?)\s*$/i.exec(line);
    if (choice) options.push({ selected: Boolean(choice[1]), label: choice[2] });
    else if (/^\s*[›❯>](?:\s|$)/.test(line)) return null;
  }
  const review = options.findIndex(option => /^Review hooks?$/i.test(option.label));
  const skip = options.findIndex(option => /^Continue without trusting\b/i.test(option.label));
  if (review < 0 || skip < 0) return null;
  return { review, skip, selected: options.findIndex(option => option.selected),
    trustAll: options.findIndex(option => /^Trust all\b/i.test(option.label)) };
}

function codexHookStartupInput(screen, { trust = false } = {}) {
  const lines = screen.trimEnd().split('\n');
  const footer = lines.at(-1);
  if (/^\s*SessionStart hooks\s*$/im.test(screen) && /space\s*\/\s*enter\s+toggle[^\n]*esc\s+back/i.test(footer)) return '\x1b';
  if (/^\s*Hooks\s*$/im.test(screen) && /Lifecycle hooks from config and enabled plugins/i.test(screen)
      && /trust all.*enter\s+review.*esc\s+close/i.test(footer)) return trust && /\bt\s+trust all\b/i.test(footer) ? 't' : '\x1b';
  const menu = codexHookConfirmation(screen);
  if (!menu || menu.selected < 0) return '';
  const target = trust ? (menu.trustAll < 0 ? menu.review : menu.trustAll) : menu.skip;
  const delta = target - menu.selected;
  return (delta < 0 ? '\x1b[A' : '\x1b[B').repeat(Math.abs(delta)) + '\r';
}

function sessionStartupBlock(screen) {
  const lines = screen.trimEnd().split('\n');
  if (codexHookStartupInput(screen) === '\x1b') return 'hooks-menu';
  if (/(?:^|\n)[ \t]*ctrl\+c\s+copy\s*·\s*enter\s+copy\s*&\s*follow\s*·\s*esc\s+clear$/i.test(lines.slice(-3).join('\n'))) {
    return 'copy-mode';
  }
  const bottom = lines.slice(-14).join('\n');
  if (/Choose the text style.*terminal/i.test(bottom) && /^[ \t]*[›❯>]\s*(?:\d+[.)]\s*)?(?:Dark|Light) mode\b/im.test(bottom)) return 'confirmation';
  if (codexHookConfirmation(screen)) return 'confirmation';
  if (/Bypass Permissions mode/i.test(bottom) && /Yes, I accept/i.test(bottom) && /No, exit/i.test(bottom)) return 'confirmation';
  if (/Run without daemon this time/i.test(bottom) && /Restart with these settings/i.test(bottom)) return 'confirmation';
  if (/^\s*(?:🔒\s*)?This\s+conversation\s+is\s+open\s+in\s+another\s+app\b/im.test(bottom)
    && /Close\s+it\s+there\s+and\s+press\s+R\s+to\s+continue\s+here/i.test(bottom)) return 'conversation-lock';
  if (/TERM is set to ["']dumb["']/i.test(bottom) && /Continue anyway\?\s*\[y\/N\]/i.test(lines.at(-1))) return 'term-dumb';
  if (isFolderTrustPrompt(lines.slice(-24))) return 'folder-trust';
  if (/(?:Sign in with (?:ChatGPT|Google)|Login with Google|Select an authentication method)/i.test(bottom)) return 'login';
  if (/^[\s│┃?❯›>─-]*(?:Do you want to (?:proceed|make this edit|create|allow|run)|Allow Codex to|Allow (?:once|always)\b)\b/im.test(bottom)) return 'permission';
  if (/(?:\[(?:y\/N|Y\/n)\]|\(y\/n\))\s*$/i.test(lines.at(-1))) return 'confirmation';
  if (/^[\s│┃?❯›>─-]*Press Enter to continue[.!…]*\s*$/i.test(lines.at(-1))) return 'confirmation';
  if (/enter select · esc back/i.test(lines.at(-1)) && /\bKeep current model\b/i.test(bottom)) return 'confirmation';
  const selected = lines.findLastIndex(line => /^\s*[›❯>](?:\s|$)/.test(line));
  if (selected >= Math.max(0, lines.length - 14) && /^\s*[›❯>]\s+\S/.test(lines[selected])
      && /(?:enter to (?:confirm|select)|enter\s+select|esc to (?:deny|reject|skip)|esc\s+skip|arrow keys to select|\/\s*navigate\b|\benter\b[^\n]*\besc to (?:cancel|skip)\b|\besc to (?:cancel|skip)\b[^\n]*\benter\b)/i.test(lines.slice(Math.max(selected + 1, lines.length - 3)).join('\n'))) return 'confirmation';
  if (/\brunning\b[^\n]*\bSessionStart\b|\bSessionStart hooks?\b[^\n]*\b(?:running|pending)\b/i.test(bottom)) return 'hooks-running';
  return '';
}

const HOOK_MENU_MESSAGE = 'SessionStart 훅 설정 메뉴가 열려 있습니다. 터미널에서 Esc로 메뉴를 닫은 뒤 작업을 다시 실행하세요.';
const FOLDER_TRUST_MESSAGE = '터미널에 작업 폴더 신뢰 확인이 필요합니다. 경로를 확인한 뒤 터미널에서 선택하세요.';
const DUMB_TERMINAL_MESSAGE = '이 터미널은 TERM=dumb으로 시작했습니다. 작업 다시 진행을 눌러 새 터미널에서 시작하세요.';
function terminalConfirmationMessage(block) {
  if (block === 'conversation-lock') return '다른 앱에서 이 Codex 대화를 사용 중입니다. 그 앱에서 해당 대화만 닫은 뒤 터미널에서 R을 눌러 다시 연결하세요.';
  if (block === 'folder-trust') return FOLDER_TRUST_MESSAGE;
  if (block === 'copy-mode') return 'Codex 터미널이 복사 모드입니다. 터미널에서 Esc를 누르면 전송을 이어갑니다.';
  if (block === 'login') return 'CLI 로그인이 필요합니다. 터미널에서 로그인한 뒤 작업을 이어가세요.';
  if (block === 'permission' || block === 'confirmation') return 'CLI가 확인을 요청하고 있습니다. 터미널에서 요청 내용을 확인하세요.';
  return '';
}

async function dismissProjectHookMenu(hub, term, screen) {
  if (term.exited !== null || term._projectHookEscapeSent || !hub.ptyPost || sessionStartupBlock(screen) !== 'hooks-menu') return false;
  term._projectHookEscapeSent = true;
  await writeProjectTerm(hub, term, '\x1b');
  return true;
}

async function resumeCodexHookStartup(hub, term, screen, trust) {
  const input = codexHookStartupInput(screen, { trust });
  if (!input || !hub.ptyPost || term._codexHookStartupInput === input) return false;
  await writeProjectTerm(hub, term, input);
  term._codexHookStartupInput = input;
  return true;
}

async function writeProjectTerm(hub, term, data, beforeWrite) {
  assertTermSession(hub,term);
  await hub.workspaceExecution?.guardTerm(term);
  assertTermSession(hub,term);
  beforeWrite?.();
  const result = await hub.ptyPost(term.id, '/write', { id: term.id, data });
  if (!result?.ok || term.exited !== null) throw new Error(result?.error || '터미널 입력을 확인하지 못했습니다.');
}

function submissionBlockMessage(screen) {
  const block = sessionStartupBlock(screen);
  if (block === 'hooks-menu') return HOOK_MENU_MESSAGE;
  if (block === 'term-dumb') return DUMB_TERMINAL_MESSAGE;
  if (block === 'hooks-running') return 'CLI 시작 훅이 실행 중입니다.';
  return terminalConfirmationMessage(block);
}

function codexResumeFailure(hub, term) {
  const raw = term.buf?.slice(-8000) || '';
  if (missingCodexSourceOnScreen(hub.stripAnsi?.(raw) || raw)) return MISSING_SOURCE_MESSAGE;
  const screen = hub.readTerm(term, 40).join('\n');
  return missingCodexSourceOnScreen(hub.stripAnsi?.(screen) || screen) ? MISSING_SOURCE_MESSAGE : '';
}

const noInteractiveViewer = term => [...(term.clients || [])].every(ws => ws.readOnlyTermViewer || ws.hiddenTermViewer)
  && Date.now() - (term.lastHttpViewerAt || 0) > 3000;

async function widenHeadlessCodex(hub, term) {
  if (!hub.resizeTerm || hub.agentOf?.(term) !== 'codex' || term.exited !== null
    || !term.cols || term.cols >= HEADLESS_CODEX_COLS || !term.rows || !noInteractiveViewer(term)) return false;
  hub.resizeTerm(term, HEADLESS_CODEX_COLS, term.rows);
  await (hub.sleep || sleep)(250);
  return true;
}

function repairRestoredTerminalInput(hub, term) {
  if (!term.restoredAt || !(term.buf?.length >= TERM_OUTPUT_LIMIT)) return;
  return term._inputMirrorRepair ??= hub.repairTerminalMirror?.(term);
}

async function redrawTerminalInput(hub, term, verifyingPaste = false) {
  if (!hub.resizeTerm || term.exited !== null || !(term.cols > 0 && term.rows > 0)
    || (!verifyingPaste && term._inputRedrawAt && Date.now() - term._inputRedrawAt < 10000)) return false;
  term._inputRedrawAt = Date.now();
  const { cols, rows } = term;
  const nudgedRows = rows > 1 ? rows - 1 : rows + 1;
  hub.resizeTerm(term, cols, nudgedRows);
  const resizeAt = term.lastResizeAt;
  await (hub.sleep || sleep)(250);
  if (term.exited === null && term.lastResizeAt === resizeAt && term.cols === cols && term.rows === nudgedRows) {
    hub.resizeTerm(term, cols, rows);
  }
  return true;
}

function startupResponse(screen, block, trust) {
  if (!block) return '';
  const menu = screen.split('\n').map(row => row.trim().replace(/^[│┃║╎]\s*|\s*[│┃║╎]$/g, '')).join('\n');
  if (block === 'hooks-menu' || block === 'confirmation') {
    const key = codexHookStartupInput(menu, { trust });
    if (key) return key;
  }
  return startupChoice(menu, block, trust);
}

async function waitForTerminalInput(hub, term, timeout = 45000, { trustStartupHooks = term.meta?.trustStartupHooks === true } = {}) {
  const firstInputSeq = term._interactiveInputSeq;
  await term._startupConfirmation;
  const agent = hub.agentOf?.(term);
  const screen = () => {
    const raw = (hub.readTermForInput || hub.readTerm)(term, Math.max(40, term.rows || 0)).join('\n');
    return hub.stripAnsi?.(raw) || raw;
  };
  const stopped = () => term.exited !== null || hub.terms.get(term.id) !== term;
  const startedAt = Date.now();
  const firstInputAt = term.lastInputAt;
  let widened = false, redrawn = false, checkedStartup = false;
  // A new Codex process can draw the composer before its hook review dialog.
  const freshCodex = agent === 'codex' && term.startedAt && startedAt - term.startedAt < 15000
    && !term.restoredAt && (!firstInputAt || firstInputAt === term.startedAt);
  let readySince;
  await repairRestoredTerminalInput(hub, term);
  const ready = await (hub.waitFor || waitFor)(async () => {
    if (stopped() || codexResumeFailure(hub, term)) return true;
    if (term.restoring) return false;
    const current = screen();
    const block = sessionStartupBlock(current);
    if (block) readySince = undefined;
    if (block && term._interactiveInputSeq !== firstInputSeq) return true;
    if (trustStartupHooks && !checkedStartup && hub.confirmTerminalStartup && startupResponse(current, block, true)) {
      checkedStartup = true;
      await hub.confirmTerminalStartup(term, { trustHooks: true });
      return false;
    }
    if (agent === 'codex' && !checkedStartup && (trustStartupHooks || term.restoredAt || term.meta?.projectTask) &&
        await resumeCodexHookStartup(hub, term, current, trustStartupHooks)) return false;
    if (agent === 'codex' && trustStartupHooks && codexHookStartupInput(current, { trust: true })) return false;
    if (block === 'hooks-menu' && term.meta?.projectTask) {
      await dismissProjectHookMenu(hub, term, current);
      return false;
    }
    if (terminalConfirmationMessage(block) || block === 'term-dumb') return true;
    if (block) return false;
    const canResize = hub.resizeTerm && ['codex', 'claude', 'agy'].includes(agent)
      && term.lastInputAt === firstInputAt && term._interactiveInputSeq === firstInputSeq;
    if (!widened && canResize && agent === 'codex' && await widenHeadlessCodex(hub, term)) {
      widened = true;
      return false;
    }
    if ((hub.inputReady?.(term) ?? composerText(current) !== null) && (agent !== 'codex'
      || composerText(current, hub.termCursorLine?.(term, Math.max(40, term.rows || 0))) !== null)) {
      if (!freshCodex) return true;
      readySince ??= Date.now();
      return Date.now() - readySince >= 1000;
    }
    readySince = undefined;
    if (!redrawn && canResize && (Date.now() - startedAt >= 2500
      || (agent === 'codex' && staleCodexMessage(current.trimEnd().split('\n'))))) {
      redrawn = true;
      await redrawTerminalInput(hub, term);
    }
    return false;
  }, timeout, 250);
  const resumeError = codexResumeFailure(hub, term);
  if (resumeError) throw Object.assign(new Error(resumeError), { code: MISSING_SOURCE, delivery: 'not-sent' });
  if (stopped()) throw Object.assign(new Error('터미널 입력을 확인하지 못했습니다.'), { code: 'TERMINAL_EXITED', delivery: 'not-sent' });
  const message = submissionBlockMessage(screen());
  if (message) throw new Error(message);
  if (freshCodex && firstInputSeq !== term._interactiveInputSeq) throw new Error('전송 중 터미널 입력 상태가 바뀌었습니다.');
  if (!ready) {
    const stale = agent === 'codex' && staleCodexMessage(screen().trimEnd().split('\n'));
    throw new Error(stale || 'CLI가 작업 입력을 받을 준비가 되지 않았습니다.');
  }
}

// A CLI can switch conversations without replacing its PTY.
function terminalSessionOf(hub,term) {
  return term && (hub.termSessionId?.(term) || hub.termDocOf?.(term)?.id || term.meta?.sessionId) || undefined;
}

function assertTermSession(hub,term,expectedSessionId,{id=term.id,startedAt,allowExited=false} = {}) {
  if ((hub.terms && hub.terms.get(id) !== term) || !matchesLaunch(term,startedAt))
    throw Object.assign(new Error('선택한 터미널이 바뀌었습니다.'),{code:'TERMINAL_CHANGED'});
  if (!allowExited && term.exited != null)
    throw Object.assign(new Error('이 터미널이 종료되었습니다.'),{code:'TERMINAL_EXITED'});
  if (expectedSessionId===undefined) return;
  if (typeof expectedSessionId==='string' && expectedSessionId && terminalSessionOf(hub,term)===expectedSessionId) return;
  throw Object.assign(new Error('대화가 바뀌었거나 원래 세션을 확인할 수 없습니다. 전송을 보류했습니다.'),{code:'SESSION_CHANGED'});
}

async function dispatchTerminalPrompt(hub, term, text, { expectedSessionId, submitDraft = false, clearDraft = false, cli, immediate = false, resend = false, nativeSlash = false, repeatSubmit = true, preparedPrompt = false, dedupeConfirmed = repeatSubmit, onDeliveryStage, beforeWrite } = {}) {
  if (term._promptSubmission || (term._projectDispatchPending && term._queuedChatSubmitting)) {
    throw Object.assign(new Error('터미널 입력을 전송 중입니다.'), { delivery: 'not-sent' });
  }
  term._promptSubmission = true;
  let attemptedSubmit = false;
  try {
    assertTermSession(hub,term,expectedSessionId);
    cli ||= hub.agentOf?.(term) || (hub.isCodexTerm?.(term) === false ? 'claude' : 'codex');
    const goalCommand = cli === 'codex' && isCodexGoalCommand(text);
    nativeSlash ||= goalCommand;
    const inputSeq = term._interactiveInputSeq;
    const read = () => {
      const raw = (hub.readTermForInput || hub.readTerm)(term, Math.max(40, term.rows || 0)).join('\n');
      const screen = hub.stripAnsi?.(raw) || raw;
      const busy = (cli === 'codex' ? hub.codexStatus?.(term) : cli === 'agy'
        ? explicitAgyStatus(screen.split('\n').slice(-16).join('\n')) : hub.claudeStatus?.(term)) === 'busy';
      const cursorLine = cli === 'codex' ? hub.termCursorLine?.(term, Math.max(40, term.rows || 0)) : undefined;
      return { screen, busy, cursorLine };
    };
    const sessionId = () => hub.index && (hub.termSessionId?.(term) || term.meta?.sessionId);
    const sessionMessages = (sid) => (sid && hub.index.get?.(sid)?.msgs) || [];
    const priorSid = sessionId();
    const priorMessageCount = sessionMessages(priorSid).length;
    let lastTranscriptCheck = 0;
    const confirmRecorded = async (since) => {
      if (!hub.index || Date.now() - lastTranscriptCheck < 650) return false;
      lastTranscriptCheck = Date.now();
      const sid = sessionId();
      if (!sid) return false;
      try {
        const file = hub.index.get?.(sid)?.file || transcriptFile(hub, sid, term);
        if (file) await hub.index.updateFile?.(file);
      } catch {}
      const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
      const expected = normalize(unwrapChatPrompt(text));
      return sessionMessages(sid).slice(sid === priorSid ? priorMessageCount : 0).some(turn => {
        if (turn.role !== 'user' || !(Number(new Date(turn.ts)) >= since)) return false;
        if (turn.promptDigest) return turn.promptDigest === require('./project-history').fingerprint(unwrapChatPrompt(text));
        const recorded = goalCommand ? codexGoalContext(turn.text)?.command || turn.text : turn.text;
        return normalize(unwrapChatPrompt(recorded)) === expected;
      });
    };
    await repairRestoredTerminalInput(hub, term);
    const initial = read();
    if (nativeSlash && initial.busy && !goalCommand) throw new Error('CLI가 대기 상태일 때 명령어를 실행하세요.');
    const initialBlock = sessionStartupBlock(initial.screen);
    if (initialBlock === 'conversation-lock') throw new Error(terminalConfirmationMessage(initialBlock));
    if (cli === 'codex' && term.restoredAt && await resumeCodexHookStartup(hub, term, initial.screen, term.meta?.trustStartupHooks === true)) {
      await waitForTerminalInput(hub, term, 5000);
    }
    if (term.meta?.projectTask && initialBlock === 'hooks-menu') {
      await dismissProjectHookMenu(hub, term, initial.screen);
      if (!await (hub.waitFor || waitFor)(() => sessionStartupBlock(read().screen) !== 'hooks-menu', 5000, 150)) {
        throw new Error(HOOK_MENU_MESSAGE);
      }
    }
    const guard = ({ screen }) => {
      const resumeError = cli === 'codex' && codexResumeFailure(hub, term);
      if (resumeError) throw Object.assign(new Error(resumeError), { code: MISSING_SOURCE });
      const message = submissionBlockMessage(screen);
      if (message) {
        const block = sessionStartupBlock(screen);
        const code = ['confirmation', 'permission', 'folder-trust', 'copy-mode'].includes(block) ? 'CLI_CONFIRMATION_PENDING' : undefined;
        throw Object.assign(new Error(message), { code });
      }
      // The activity timestamp may advance when an earlier write is acknowledged.
      if (term.exited !== null || term._interactiveInputSeq !== inputSeq
        || codexHistorySearchActive(screen.split('\n'))) throw new Error('전송 중 터미널 입력 상태가 바뀌었습니다.');
    };
    text = text.replace(/\r\n?/g, '\n');
    if (cli === 'agy' && !preparedPrompt && !submitDraft && !nativeSlash) text = prepareAgyPrompt(hub.baseDir, text, term.meta?.cmd);
    if (resend && dedupeConfirmed && term._lastSubmittedPrompt === text) return true;
    term._lastSubmittedPrompt = undefined;
    const pending = term._pendingPromptDraft;
    const previousDraft = pending?.text === text && pending.inputSeq === inputSeq ? pending.draft : undefined;
    term._pendingPromptDraft = undefined;
    await submitPrompt({
      text, read, guard, explicitDraft: submitDraft, clearDraft: clearDraft && !nativeSlash, resend, nativeSlash, repeatSubmit, waitFor: hub.waitFor || waitFor, sleep: hub.sleep || sleep,
      previousDraft, onDraft: (draft) => { term._pendingPromptDraft = { text, inputSeq, draft }; },
      paste: cliAdapters.formatPastePayload(cli, text, { nativeSlash }),
      pasteMarker: cli,
      recoverInput: ['codex', 'claude', 'agy'].includes(cli) && hub.resizeTerm ? async verifyingPaste => {
        guard(read());
        const widened = cli === 'codex' && await widenHeadlessCodex(hub, term);
        // A width change alone can leave the same stale ConPTY frame in the composer.
        if (widened) guard(read());
        return await redrawTerminalInput(hub, term, verifyingPaste) || widened;
      } : undefined,
      write: async (data) => {
        await writeProjectTerm(hub, term, data, () => {
          assertTermSession(hub,term,expectedSessionId);
          const view = read();
          guard(view);
          beforeWrite?.(view, data);
          hub.termMonitor?.onInput(term, data);
          if (data === '\r' || data === '\t') attemptedSubmit = true;
        });
        onDeliveryStage?.(data === '\r' || data === '\t' ? 'pty-submit' : 'pty-write');
        if (!nativeSlash && term.meta?.projectAutoClose && !term.meta.projectSubmitted && (data === '\r' || data === '\t')) {
          term.meta.projectSubmitted = true;
          hub.ptyPost(term.id, '/meta', { id: term.id, meta: { projectSubmitted: true } });
        }
      },
      queueKey: ({ busy, screen }) => immediate && cli === 'codex' && busy && /tab to (?:queue|steer)/i.test(screen) ? '\t' : '',
      flushQueue: immediate && cli === 'agy' ? flushNewAgyQueue : undefined,
      confirmed: !nativeSlash || goalCommand ? confirmRecorded : undefined,
      started: (view, baseline) => {
        if (cli === 'agy' && agyQueuedPromptAdded(view.screen, baseline.screen, text)) return true;
        if (!baseline.busy && view.busy && view.screen !== baseline.screen) return true;
        if (cli === 'claude' && !baseline.busy && view.draft != null && (!view.draft || isPlaceholder(view.draft))) {
          const completed = view.screen.matchAll(/^[ \t]*[✻✽✶✦]\s+\S+\s+for .+ · done\b.*$/gim);
          if ([...completed].some(([line]) => !baseline.screen.includes(line.trim()))) return true;
        }
        if (cli === 'codex' && codexQueuedPromptAdded(view.screen, baseline.screen, text)) return true;
        if (cli === 'codex' && baseline.busy && isPlaceholder(view.draft)
          && codexStarted(view.screen, baseline.screen, text)) return true;
        if (baseline.busy && (cli === 'agy' || cli === 'claude') && view.screen !== baseline.screen
          && /(?:alt\s*\+\s*m\s*(?:to\s*)?send|^\s*queued:|press up to edit)/im.test(view.screen)
          && !/(?:alt\s*\+\s*m\s*(?:to\s*)?send|^\s*queued:|press up to edit)/im.test(baseline.screen)) return true;
        return !!clearDraft && !baseline.busy && view.draft != null && (!view.draft || /^$|^(?:Ask Codex to do anything|Ask anything|Type (?:your|a) message|Message Claude|Try\s+"[^"\n]+")(?:[.…]+)?$/i.test(view.draft))
          && !!baseline.draft && view.screen !== baseline.screen && !submissionBlockMessage(view.screen);
      },
    });
    term._pendingPromptDraft = undefined;
    term._lastSubmittedPrompt = text;
    onDeliveryStage?.('cli-confirmed');
    return true;
  } catch (error) {
    if (!attemptedSubmit) error.delivery = 'not-sent';
    else error.delivery ||= 'unconfirmed';
    throw error;
  } finally {
    term._promptSubmission = false;
  }
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function cleanEnv() {
  const env = { FORCE_COLOR: '1' };
  for (const [k, v] of Object.entries(process.env)) if (!SESSION_ENV.test(k) && !/^__COMPAT_LAYER$/i.test(k)) env[k] = v;
  if (process.platform === 'win32') {
    const home = os.homedir();
    const extra = [
      path.join(home, '.local', 'bin'),
      process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : '',
    ].filter(Boolean);
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
    const cur = String(env[pathKey] || '');
    const missing = extra.filter((d) => fs.existsSync(d) && !cur.toLowerCase().includes(d.toLowerCase()));
    if (missing.length) env[pathKey] = [...missing, cur].filter(Boolean).join(';');
  }
  return env;
}

async function waitFor(fn, ms, step = 500) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) if (await fn()) return true;
  return false;
}

/** Create managed terminal, PTY host IPC, PID recovery, and state persistence manager. */
const { claudeHookArgs } = require('./tool-hooks');

function createTermManager(hub) {
  const {
    baseDir, port, token, config, claudeDir, index, projects, accountPrefs, unifiedVault,
    codexRecoveryArgs, cliModelEffortArgs, buildRecoveryLaunchArgs, cleanModelEffort,
    CA, agyStatusFromScreen, readAgySession, stripAnsi,
  } = hub;

  const terms = new Map();
  let termSeq = 0;
  let ptyHostPid = 0;
  let ptyHibernation = false;
  let matchBusy = false;

  const PTY_PORT = Number(process.env.CCD_PTY_PORT || (port === 7777 ? 7779 : port + 2));
  const PTY_URL = `http://127.0.0.1:${PTY_PORT}`;
  const TERMS_STATE = path.join(baseDir, port === 7777 ? 'terms-state.json' : `terms-state-${port}.json`);
  const FAV_FILE = path.join(baseDir, 'favorites.json');
  const SESSION_GROUPS_FILE = path.join(baseDir, 'session-groups.json');
  const UPLOAD_DIR = path.join(baseDir, 'uploads');

  const consoleInputAt = new Map();
  const procInfoCache = new Map();

  async function ptyCall(p, b, timeout = 15000) {
    const r = await fetch(PTY_URL + p, {
      method: b ? 'POST' : 'GET',
      headers: { 'x-token': token, 'content-type': 'application/json' },
      body: b ? JSON.stringify(b) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
    return r.json();
  }

  const { ptyPost, write: writePty } = require('./pty-write-queue')(hub, terms, ptyCall);

  // Only the timestamp may bypass the ordered PTY input and queue operations.
  const savingInput = new WeakSet();
  async function persistInputTime(t) {
    if (savingInput.has(t)) return;
    savingInput.add(t);
    try {
      await t.spawnResult;
      while (terms.get(t.id)===t && t.exited===null) {
        const lastInputAt=t.lastInputAt;
        await ptyCall('/meta',{id:t.id,meta:{lastInputAt}});
        if (t.lastInputAt===lastInputAt) break;
      }
    } catch (error) { console.error('[pty] input time',error.message); }
    finally { savingInput.delete(t); }
  }

  function touchUserInput(t) {
    if (!t) return;
    const now = Date.now();
    t.lastInputAt = now;
    t.meta = { ...(t.meta || {}), lastInputAt: now };
    void persistInputTime(t);
  }

  const isCodexTerm = (t) => /codex(\.exe)?$/i.test(t?.meta?.cmd || '') || (/cmd(\.exe)?$/i.test(t?.meta?.cmd || '') && /codex(\.cmd)?$/i.test(t?.meta?.args?.[1] || ''));
  const isAgyTerm = (t) => /agy(\.exe)?$/i.test(t?.meta?.cmd || '');
  const agentOf = (t) => t.meta?.remoteRun?.cli || (/claude(\.exe)?$/i.test(t.meta?.cmd || '') ? 'claude' : isCodexTerm(t) ? 'codex' : isAgyTerm(t) ? 'agy' : /cursor-agent/i.test((t.meta?.args || []).join(' ')) ? 'cursor' : null);
  const termMonitor = hub.termEvents ? createTermScreenMonitor({
    store: hub.termEvents,
    stripAnsi,
    readTerm,
    agentOf,
    getSessionId: (t) => termSessionId(t) || t.meta?.sessionId || null,
    onMetaChange: (t, next) => {
      if (!t.meta) t.meta = {};
      let changed = false;
      if (next.model !== undefined && next.model !== (t.meta.model || '')) { t.meta.model = next.model; changed = true; }
      if (next.effort !== undefined && next.effort !== (t.meta.effort || '')) { t.meta.effort = next.effort; changed = true; }
      if (next.mode && next.mode !== (t.meta.mode || '')) { t.meta.mode = next.mode; changed = true; }
      if (changed) {
        ptyPost(t.id, '/meta', { id: t.id, meta: { model: t.meta.model || '', effort: t.meta.effort || '', mode: t.meta.mode || '' } });
        const ag = agentOf(t);
        if (t.meta.rememberPreferences !== false && !t.meta.projectTask && ['claude', 'codex', 'agy'].includes(ag)) {
          accountPrefs?.save?.({ account: t.account?.id || '', agent: ag, model: t.meta.model || '', effort: t.meta.effort || '' });
        }
        hub.overviewStale?.();
      }
    },
  }) : null;

  function readTerm(t, n = 60, cursorOnly = false, forInput = false) {
    const b = t.vt.buffer.active, lines = [];
    // Windows redraws can leave cells from the wider buffer past the visible edge.
    const cols = t.cols && t.vt.cols ? Math.min(t.cols, t.vt.cols) : t.cols || t.vt.cols;
    const text = (i) => b.getLine(i)?.translateToString(true, 0, i >= (b.baseY || 0) ? cols : undefined) ?? '';
    const startOfScreen = (forInput || cursorOnly) ? b.baseY || 0 : 0;
    let last = b.length - 1;
    while (last > startOfScreen && !text(last).trim()) last--;
    const start = Math.max(startOfScreen, last - n + 1);
    if (cursorOnly) return b.baseY + b.cursorY - start;
    for (let i = start; i <= last; i++) lines.push(text(i));
    return forInput && agentOf(t) === 'claude' ? withoutClaudeSuggestion(t.vt, lines, start) : lines;
  }

  const inputReady = (t) => {
    const s = stripAnsi(readTerm(t, 40, false, true).join('\n'));
    return !sessionStartupBlock(s) && /\? for shortcuts|bypass permissions|auto mode|accept edits|type your message|type a message|ask anything|^\s*[>›»❯]/im.test(s);
  };

  function agySessionOf(t) {
    const args = t.meta.args || [];
    const log = args.indexOf('--log-file');
    const resume = args.indexOf('--conversation');
    const now = Date.now();
    if (t._agySidCache && now - t._agySidCache.at < 1500) {
      return t._agySidCache.val || (resume >= 0 ? args[resume + 1] : null);
    }
    const logged = log >= 0 ? readAgySession(args[log + 1]) : t.pid
      ? readAgySession(path.join(os.homedir(), '.gemini', 'antigravity-cli', 'cli.log'), t.pid) : null;
    t._agySidCache = { at: now, val: logged };
    return logged || (resume >= 0 ? args[resume + 1] : null);
  }

  const documentsFor = (agent,cwd,start) => index.docs.candidates?.(agent,cwd,start) || index.docs.values();

  function termDocOf(t) {
    if (isCodexTerm(t)) return codexDocOf(t);
    if (isAgyTerm(t)) {
      const sid = agySessionOf(t);
      if (sid) return index.get(sid);
      const args = t.meta?.args || [];
      if (!args.includes('--continue')) return null;
    }
    if (t.meta?.sessionId && index.get(t.meta.sessionId)) return index.get(t.meta.sessionId);
    const argStr = (t.meta?.args || []).join(' ');
    const explicitSid = argStr.match(/(?:--session-id)\s+([0-9a-f-]{8,64})/i);
    if (explicitSid) return index.get(explicitSid[1]) || null;
    const fromArgs = argStr.match(/(?:--resume|resume|--conversation)\s+([0-9a-f-]{8,64})/i);
    if (fromArgs && index.get(fromArgs[1])) return index.get(fromArgs[1]);
    return recentDocOf(t);
  }

  function recentDocOf(t) {
    const ag = agentOf(t);
    const start = t.meta?.spawnedAt || 0;
    if (!ag || !start) return null;
    const cwd = path.resolve(t.cwd || '').toLowerCase();
    const isContinue = (t.meta?.args || []).some((a) => a === '--continue' || a === '--last');
    const since = isContinue ? start - 60_000 : start;
    const claimed = new Set();
    for (const other of terms.values()) {
      if (other === t) continue;
      if (other.meta?.sessionId) claimed.add(other.meta.sessionId);
      const oArgs = (other.meta?.args || []).join(' ');
      const om = oArgs.match(/(?:--resume|resume|--conversation|--session-id)\s+([0-9a-f-]{8,64})/i);
      if (om) claimed.add(om[1]);
      if (isAgyTerm(other)) {
        const asid = agySessionOf(other);
        if (asid) claimed.add(asid);
      }
    }
    let best = null;
    for (const d of documentsFor(ag,cwd)) {
      if ((d.agent || 'claude') !== ag || !d.cwd || d.mtime < since || path.resolve(d.cwd).toLowerCase() !== cwd) continue;
      if (!isContinue && claimed.has(d.id)) continue;
      if (!best || d.mtime > best.mtime) best = d;
    }
    return best;
  }

  function codexResumeArg(t) {
    const args = t.meta?.args || [];
    const pos = args.indexOf('resume');
    return pos >= 0 ? args[pos + 1] : null;
  }

  function codexResumeId(t) {
    const arg = codexResumeArg(t);
    return t.meta?.sessionId || (/^[0-9a-f-]{36}$/i.test(arg) ? arg : null);
  }

  function codexCreatedAt(d) {
    const uuid = uuidTime(d.id);
    if (uuid !== undefined) return uuid;
    const created = Date.parse(d.createdAt);
    return Number.isFinite(created) || !d.file ? created : Date.parse(readFirstJsonLine(d.file, d.sourceMtime ?? d.mtime, d.sourceIno)?.timestamp);
  }

  const lastLaunch = new WeakMap();
  function codexLastDocAtLaunch(t) {
    const start = t.meta?.spawnedAt;
    const dir = t.cwd || t.meta?.cwd;
    if (!start || !dir) return null;
    const cwd = path.resolve(dir).toLowerCase();
    // Extra accounts share sessions/ with the main home through a junction; indexed files live under the main path.
    const homes = [...new Set([t.meta?.envFlags?.CODEX_HOME || process.env.CODEX_HOME || CA.MAIN, CA.MAIN]
      .map(h => path.resolve(h).toLowerCase() + path.sep))];
    const version = index.docs.version?.('codex',cwd);
    const roots = homes.join('\0');
    let choice = lastLaunch.get(t);
    if (!version || choice?.version!==version || choice.start!==start || choice.roots!==roots) {
      choice = lastCandidates(cwd,homes,start);
      if (version && choice.cacheable) lastLaunch.set(t,{...choice,version,start,roots});
    }
    // Other terminals can claim a conversation even without a transcript update.
    if (choice.active.length) {
      const claimed = new Set([...terms.values()].filter(x=>x!==t).map(codexResumeId).filter(Boolean));
      const active = choice.active.filter(id=>!claimed.has(id));
      if (active.length) return active.length===1 ? index.docs.get(active[0]) : null;
    }
    return choice.best ? index.docs.get(choice.best) : null;
  }

  function lastCandidates(cwd,homes,start) {
    let best = null, recent = -Infinity, cacheable = true;
    const active = [];
    for (const d of documentsFor('codex',cwd)) {
      if (d.agent !== 'codex' || d.auto || !d.cwd || path.resolve(d.cwd).toLowerCase() !== cwd
        || (d.file && !homes.some(h => path.resolve(d.file).toLowerCase().startsWith(h)))) continue;
      const created = codexCreatedAt(d);
      if (!Number.isFinite(created)) cacheable = false;
      if (created > start || (!Number.isFinite(created) && d.mtime > start)) continue;
      // `resume --last` continues one older conversation: the one written to since launch is the real match.
      if (d.mtime > start) active.push(d.id);
      const previous = d.msgs?.findLast(msg => Date.parse(msg.ts) <= start);
      const at = Math.max(Number.isFinite(created) ? created : 0, previous ? Date.parse(previous.ts) : 0, d.mtime <= start ? d.mtime : 0);
      if (at > recent) { best = d.id; recent = at; }
    }
    return {best,active,cacheable};
  }

  function matchCodexLaunch(t, records) {
    const start = t.meta?.spawnedAt;
    const dir = t.cwd || t.meta?.cwd;
    if (!start || !dir) return null;
    const cwd = path.resolve(dir).toLowerCase();
    // Recent writes to a rollout must never move it to another terminal in the same folder.
    let end = start + 60_000;
    let sharedSecond = false;
    for (const other of terms.values()) {
      const next = other.meta?.spawnedAt;
      const otherDir = other.cwd || other.meta?.cwd;
      if (other === t || !next || !otherDir || path.resolve(otherDir).toLowerCase() !== cwd || !isCodexTerm(other)
          || codexResumeId(other) || codexResumeArg(other) === '--last') continue;
      if (next === start) return null;
      if (Math.floor(next / 1000) === Math.floor(start / 1000)) sharedSecond = true;
      if (next > start && next < end) end = next;
    }
    let best = null, earliest = Infinity;
    for (const d of records) {
      if (d.agent !== 'codex' || d.auto || !d.cwd || d.mtime < start - 1000 || path.resolve(d.cwd).toLowerCase() !== cwd) continue;
      let created = codexCreatedAt(d);
      const precise = Number.isFinite(created);
      if (!precise) {
        const stamp = path.basename(d.file || '').match(/^rollout-(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-/);
        if (!stamp || sharedSecond) continue;
        created = Date.parse(`${stamp[1]}:${stamp[2]}:${stamp[3]}`);
      }
      const from = precise ? start : Math.floor(start / 1000) * 1000;
      const until = precise ? end : Math.floor(end / 1000) * 1000;
      if (created < from || created >= until || !Number.isFinite(created)) continue;
      if (created === earliest) best = null;
      if (created < earliest) { best = d; earliest = created; }
    }
    return best;
  }

  function codexDocOf(t) {
    if (!index?.docs) return null;
    const id = codexResumeId(t);
    if (id) return index.get(id);
    return (codexResumeArg(t) === '--last' && codexLastDocAtLaunch(t)) || matchCodexLaunch(t, documentsFor('codex',t.cwd || t.meta?.cwd,t.meta?.spawnedAt));
  }

  function hasNarrowCodexSpinner(lines) {
    if (!Array.isArray(lines) || !lines.length) return false;
    const tail = lines.slice(-20);
    for (let i = tail.length - 1; i >= 0; i--) {
      const line = String(tail[i] ?? '');
      if (/^\s*Worked for\b/i.test(line)) return false;
      if (/^\s*◦\s+\S/.test(line) || /\besc to int/i.test(line)) return true;
    }
    return false;
  }

  const codexTurnCache = new Map();
  function codexTurnState(t) {
    const file = codexDocOf(t)?.file;
    if (!file) return null;
    let st;
    try { st = fs.statSync(file); } catch { return null; }
    const cached = codexTurnCache.get(file);
    const sameFile = cached && cached.ino === st.ino;
    if (sameFile && cached.mtimeMs === st.mtimeMs && cached.size === st.size) return cached.turn;
    let fd;
    let turn = sameFile && cached.size < st.size && st.size > 65536 ? cached.turn : null;
    try {
      fd = fs.openSync(file, 'r');
      const readLen = Math.min(st.size, 65536);
      const startPos = Math.max(0, st.size - readLen);
      const buf = Buffer.allocUnsafe(readLen);
      const n = fs.readSync(fd, buf, 0, readLen, startPos);
      const lines = buf.subarray(0, n).toString('utf8').split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line || !line.includes('"event_msg"')) continue;
        let rec;
        try { rec = JSON.parse(line); } catch { continue; }
        if (rec?.type !== 'event_msg') continue;
        const ev = rec.payload?.type;
        if (ev === 'task_started' || ev === 'task_complete' || ev === 'turn_complete' || ev === 'turn_aborted') {
          turn = { active: ev === 'task_started', aborted:ev==='turn_aborted', at: Date.parse(rec.timestamp) || 0 };
          break;
        }
      }
    } catch { turn = null; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
    if (codexTurnCache.size >= 256 && !cached) codexTurnCache.delete(codexTurnCache.keys().next().value);
    codexTurnCache.set(file, { ino:st.ino, mtimeMs:st.mtimeMs, size:st.size, turn });
    return turn;
  }

  const codexTurnActive = t => codexTurnState(t)?.active ?? null;
  function codexStatus(t, turn) {
    if (t.exited !== null) return 'exited';
    if (t.restoring) return 'idle';
    if (turn === undefined) turn = codexTurnState(t);
    if (turn?.active === true) return 'busy';
    if (turn?.active === false && turn.at && turn.at >= (t.lastInputAt || 0)) return 'idle';
    const quiet = !t.lastOutputAt || (Date.now() - t.lastOutputAt) >= 2500;
    const statusKey = quiet ? `${t.lastOutputAt || 0}:${t.lastInputAt || 0}:${t.lastResizeAt || 0}:${turn?.active ?? ''}` : '';
    if (statusKey && t._codexStatusCache?.key === statusKey) return t._codexStatusCache.val;
    try {
      const lines = readTerm(t, 20);
      const joined = lines.join('\n');
      const doneAt = lines.findLastIndex(line => /^\s*Worked for\b/i.test(line));
      const afterDone = doneAt === -1 ? '' : lines.slice(doneAt + 1).join('\n');
      if (/^\s*[›»❯][ \t]+(?:Ask Codex to do anything|Ask anything)\b/im.test(afterDone) &&
          !CODEX_BUSY.test(afterDone) && !hasNarrowCodexSpinner(lines.slice(doneAt + 1))) return 'idle';
      if (CODEX_BUSY.test(joined) || hasNarrowCodexSpinner(lines)) return 'busy';
      if (turn?.active === false) return 'idle';
      // Keep busy while output is actively streaming unless a completion/prompt line is visible
      const tail = lines.slice(-14).join('\n');
      const hasDoneOrPrompt = /\bWorked for\b|^\s*[›»❯]\s*(?:Ask Codex to do anything|Ask anything|Type (?:your|a) message)?\s*$/im.test(tail);
      const fromResize = Boolean(t.lastResizeAt && t.lastOutputAt && Math.abs(t.lastOutputAt - t.lastResizeAt) < 1500);
      if (!hasDoneOrPrompt && !fromResize && t.lastOutputAt && (Date.now() - t.lastOutputAt) < 2500) return 'busy';
      if (statusKey) t._codexStatusCache = { key: statusKey, val: 'idle' };
      return 'idle';
    } catch {
      return null;
    }
  }

  function claudeStatus(t) {
    if (t.exited !== null) return 'exited';
    if (t.restoring) return 'idle';
    try { return CODEX_BUSY.test(readTerm(t, 12).join('\n')) ? 'busy' : 'idle'; } catch { return null; }
  }

  function agyStatus(t) {
    if (t.exited !== null) return 'exited';
    if (t.restoring) return 'idle';
    const sid = agySessionOf(t);
    const spawnedAt = t.meta?.spawnedAt || t.startedAt || 0;
    const minActiveAt = Math.max(t._subagentsInterruptedAt || 0, spawnedAt);
    const native = readAgySubagents(sid, index.agyRoot);
    const background = native?.running || native?.children.some(child => child.status === 'running' &&
      (!minActiveAt || child.at >= minActiveAt)) ||
      agyBackgroundTasks(subagentTranscriptFile(hub, sid, t), sid).some(task => task.status === 'running' &&
        !task.daemon && (!minActiveAt || task.startedAt >= minActiveAt));
    let screen = ''; try { screen = readTerm(t, 16).join('\n'); } catch {}
    return agyStatusFromScreen(screen, {
      exited: t.exited,
      background,
      lastOutputAt: t.lastOutputAt,
      lastResizeAt: t.lastResizeAt || 0,
      spawnedAt,
    });
  }

  const codexHeadCache = new Map();
  function readFirstJsonLine(file, mtimeMs, ino) {
    const cached = codexHeadCache.get(file);
    if (cached && cached.ino === ino && cached.mtimeMs === mtimeMs) return cached.meta;
    let fd;
    let meta = null;
    try {
      fd = fs.openSync(file, 'r');
      const chunks = [];
      const buf = Buffer.alloc(16384);
      for (let pos = 0; pos < 1024 * 1024;) {
        const n = fs.readSync(fd, buf, 0, buf.length, pos);
        const nl = buf.subarray(0, n).indexOf(10);
        chunks.push(Buffer.from(buf.subarray(0, nl < 0 ? n : nl)));
        if (nl >= 0 || !n) {
          const line = Buffer.concat(chunks).toString('utf8').trim();
          const data = line && JSON.parse(line)?.payload;
          if (data) meta = { id:data.id, cwd:data.cwd, timestamp:data.timestamp,
            auto:/exec|subagent/i.test(`${data.originator || ''} ${JSON.stringify(data.source || '')}`) };
          break;
        }
        pos += n;
      }
    } catch { meta = null; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
    if (codexHeadCache.size >= 512 && !cached) codexHeadCache.delete(codexHeadCache.keys().next().value);
    codexHeadCache.set(file, { mtimeMs, ino, meta });
    return meta;
  }

  function codexSessionOf(t) {
    const id = codexResumeId(t);
    if (id) return id;
    const hit = codexDocOf(t);
    if (hit) return hit.id;
    if (!t.meta?.spawnedAt || !(t.cwd || t.meta?.cwd)) return null;
    const now = Date.now();
    if (t._codexSidCache && now - t._codexSidCache.at < 2000) {
      return matchCodexLaunch(t, t._codexSidCache.records)?.id || null;
    }
    const root = t.meta?.envFlags?.CODEX_HOME || process.env.CODEX_HOME || CA.MAIN;
    function* walk(d) {
      let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (!e.isFile() || !/^rollout-.*\.jsonl$/.test(e.name)) continue;
        const file = path.join(d, e.name);
        try {
          const {mtimeMs,ino} = fs.statSync(file);
          if (mtimeMs < t.meta.spawnedAt) continue;
          const meta = readFirstJsonLine(file, mtimeMs, ino);
          if (meta?.id) yield { id:meta.id, cwd:meta.cwd, createdAt:meta.timestamp, file, mtime:mtimeMs, agent:'codex', auto:meta.auto };
        } catch {}
      }
    }
    const dayDir = (ms) => {
      const d = new Date(ms);
      return path.join(root, 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
    };
    const records = [];
    for (const dir of new Set([dayDir(t.meta.spawnedAt), dayDir(t.meta.spawnedAt + 60_000)])) {
      records.push(...walk(dir));
    }
    t._codexSidCache = { at: now, records };
    return matchCodexLaunch(t, records)?.id || null;
  }

  function termSessionId(t) {
    if (!t) return null;
    if (t.meta?.hibernation) return t.meta.hibernation.sessionId;
    if (t.meta?.projectTask) return hub.projectRecord(t) || null;
    if (isAgyTerm(t)) return agySessionOf(t) || null;
    if (isCodexTerm(t)) return codexSessionOf(t) || null;
    const args = t.args || t.meta?.args || [];
    if (agentOf(t) === 'claude' && args.includes('--session-id')) {
      return args[args.indexOf('--session-id') + 1] || null;
    }
    for (const flag of ['--resume', '--conversation']) {
      const i = args.indexOf(flag);
      if (i >= 0 && args[i + 1]) return args[i + 1];
    }
    const r2 = args.indexOf('resume');
    if (r2 >= 0 && args[r2 + 1] && !args[r2 + 1].startsWith('-')) return args[r2 + 1];
    return t.meta?.sessionId || null;
  }

  function hasTermInputDraft(t) {
    const lines = Math.max(40, t.rows || 0);
    return hasCodexPasteDraft(stripAnsi(readTerm(t, lines).join('\n')), readTerm(t, lines, true));
  }

  function promptState(t) {
    if (t.exited !== null) return {};
    const key = `${t.lastOutputAt || 0}:${t.lastInputAt || 0}:${t.lastResizeAt || 0}:${t._interactiveInputSeq || 0}:${t._startupConfirmation ? 1 : 0}:${t.meta?.trustStartupHooks === true ? 1 : 0}`;
    if (t._promptStateCache?.key === key) return t._promptStateCache.val;
    const screen = stripAnsi(readTerm(t, 40, false, true).join('\n'));
    const startupBlock = sessionStartupBlock(screen);
    const startupHandling = !!(t._startupConfirmation && startupBlock &&
      (startupBlock === 'hooks-running' || startupResponse(screen, startupBlock, t.meta?.trustStartupHooks === true)));
    const val = { startupBlock, ...(startupHandling && { startupHandling }), responseKind: agentOf(t) ? terminalResponse(screen, startupBlock) : '' };
    if (val.responseKind === 'approval' && !startupHandling && (!startupBlock || ['permission','confirmation'].includes(startupBlock))) {
      const id = quickApprovalId(t,screen,terminalSessionOf(hub,t));
      if (id) val.quickApprovalId = id;
    } else t._quickApproval = undefined;
    t._promptStateCache = { key, val };
    return val;
  }

  const codexInfo = t => {
    const turn = t.exited === null && !t.restoring ? codexTurnState(t) : null;
    return { status: codexStatus(t, turn), turnActive: turn?.active ?? null, turnEndedAt: turn?.active === false ? turn.at : 0, ...(turn?.aborted && {turnAborted:true}) };
  };

  const termInfo = (t) => ({
    id: t.id, title: t.title, customTitle: t.meta?.customTitle || '', liveTitle: t.liveTitle, account: t.account, agent: agentOf(t), operator: !!t.meta?.operator,
    claude: /claude(\.exe)?$/i.test(t.meta?.cmd || ''), codex: isCodexTerm(t), agy: isAgyTerm(t),
    model: t.meta?.model || '', effort: t.meta?.effort || '', mode: t.meta?.mode || '',
    ...(isCodexTerm(t) ? codexInfo(t) : isAgyTerm(t) ? { status: agyStatus(t) } : /claude(\.exe)?$/i.test(t.meta?.cmd || '') ? { status: claudeStatus(t) } : {}),
    ...(isAgyTerm(t) ? { sessionId: agySessionOf(t) } : {}),
    ...(agentOf(t) === 'claude' && (t.args || t.meta?.args || []).includes('--session-id') && !t.meta?.projectTask
      ? { sessionId: termSessionId(t) } : {}),
    ...promptState(t),
    needsInput: t.exited === null && Boolean(t._pendingPrompt),
    ...(t.exited === null && isCodexTerm(t) && !t.meta?.projectTask && { supportsFollowup: true }),
    ...(t.exited === null && !t.meta?.remoteRun && !t.meta?.projectTask && ['claude','agy'].includes(agentOf(t)) && { supportsAfterTurn:true }),
    queuedChatCount: t.meta?.queuedChat?.length || 0,
    queuedChatState: chatQueueState(t),
    ...(t.meta?.queuedChatReceipt && { queuedChatReceipt: { state: t.meta.queuedChatReceipt.state } }),
    ...(t.meta?.projectTask ? {
      dispatchPending: !!t._projectDispatchPending,
      inputDraft: t.exited === null && isCodexTerm(t) && hasTermInputDraft(t),
    } : {}),
    lastOutputAt: t.lastOutputAt || 0,
    lastInputAt: t.lastInputAt || t.meta?.lastInputAt || t.startedAt || t.meta?.spawnedAt || 0,
    lastActivityAt: lastTerminalActivity(t),
    lastResizeAt: t.lastResizeAt || 0,
    startedAt: t.startedAt || t.meta?.spawnedAt || 0,
    restoring: !!t.restoring,
    ...(t.meta?.remoteRun && { remoteRun: t.meta.remoteRun }),
    ...(t.meta?.hibernation ? { hibernation: true, sessionId: t.meta.hibernation.sessionId } : {}),
    ...(t.research ? { research: true } : {}),
    hasInitialPrompt: !!(t.meta?.projectPrompt || (t.args || t.meta?.args || []).some((a) => /^(-i|--prompt-interactive|-p|--print)$/.test(a))),
    projectTask: t.meta?.projectTask, projectMerge: t.meta?.projectMerge || null,
    windowParent: t.meta?.windowParent || (t.meta?.parentTermId ? { termId: t.meta.parentTermId } : undefined),
    ...(t.meta?.parentTermId && !t.meta.windowParent && { calledByTermId: String(t.meta.parentTermId) }),
    cwd: t.cwd, pid: t.pid, exited: t.exited, cols: t.cols, rows: t.rows,
  });

  function lastTerminalActivity(t) {
    const previous = Number(t.meta?.recoveredActivityAt) || 0;
    const input = Number(t.lastInputAt || t.meta?.lastInputAt) || 0;
    // A recovered idle CLI redraws its startup screen before the next user turn.
    if (previous && input <= previous) return previous;
    return Math.max(input, t.lastOutputAt || 0, t.startedAt || t.meta?.spawnedAt || 0);
  }

  function applyPtyIdentity(t, snapshot) {
    if (String(snapshot?.id) !== t.id || !Number.isSafeInteger(snapshot.pid) || snapshot.pid <= 0) return;
    t.pid = t.ptyPid = snapshot.pid;
    t.ptyStartedAt = snapshot.startedAt;
  }

  function makeMirror({ id, meta = {}, cols = 120, rows = 32, exited = null }) {
    const t = {
      id, title: meta.defaultTitle ?? meta.title, cwd: meta.cwd, cmd: meta.cmd, args: meta.args || [], account: meta.account || null, research: meta.research || null,
      meta, buf: '', clients: new Set(), exited, pid: 0, cols, rows, liveTitle: '',
      startedAt: Number(meta.spawnedAt) || Date.now(),
      lastInputAt: Number(meta.lastInputAt) || Number(meta.spawnedAt) || 0,
      lastResizeAt: 0,
      restoring: false,
    };
    t.vt = new HeadlessTerminal({ cols, rows, scrollback: ACTIVE_SCROLLBACK, allowProposedApi: true, windowOptions: { getWinSizeChars: true } });
    require('./git-target').observe(t);
    t.vt.onTitleChange((s) => { t.liveTitle = s; });
    // Read-only previews display output without answering CLI terminal queries.
    const canReply = () => !t.restoring && t.exited === null && [...t.clients].every(ws => ws.readOnlyTermViewer || ws.hiddenTermViewer);
    const replyToQuery = (data) => {
      if (canReply()) ptyPost(id, '/write', { id, data }).catch(() => {});
    };
    t.vt.onData((reply) => {
      if (/^(?:\x1b\[[?>=]?[\d;]*\$?[Rcnyu]|\x1b\][0-9]+;[^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\)+$/.test(reply)) replyToQuery(reply);
    });
    for (const [code, color] of [[10, 'ffff/ffff/ffff'], [11, '0e0e/0e0e/1111'], [12, 'ffff/ffff/ffff']]) {
      t.vt.parser.registerOscHandler(code, (data) => {
        if (data !== '?' || !canReply()) return false;
        replyToQuery(`\x1b]${code};rgb:${color}\x1b\\`);
        return true;
      });
    }
    t.vt.parser.registerCsiHandler({ final: 't' }, (params) => {
      if (params[0] !== 18 || !canReply()) return false;
      replyToQuery(`\x1b[8;${t.rows};${t.cols}t`);
      return true;
    });
    t.proc = {
      write: (data, stillCurrent, viewer) => writePty(t, data, stillCurrent, viewer),
      kill: () => ptyPost(id, '/kill', { id }),
      resize: (c, r) => ptyPost(id, '/resize', { id, cols: c, rows: r }),
    };
    terms.set(id, t);
    termSeq = Math.max(termSeq, Number(id) || 0);
    return t;
  }

  function mirrorData(t, d) {
    t.outputEnd = (t.outputEnd ?? t.buf.length) + d.length;
    t.buf = (t.buf + d).slice(-TERM_OUTPUT_LIMIT);
    const now = Date.now();
    if (!t.restoring && now - (t.lastResizeAt || 0) >= 2000 && stripAnsi(d).trim()) {
      t.lastOutputAt = now;
      useTermScreen(t, now);
    }
    t.vt.write(d);
    termMonitor?.onOutput(t);
    broadcastTerm(t, { type:'data', data:d });
  }

  async function repairTerminalMirror(t) {
    if (t.restoring || t.exited !== null || t.buf.length < TERM_OUTPUT_LIMIT) return false;
    const { buf } = await ptyCall(`/buf?id=${encodeURIComponent(t.id)}`).catch(() => ({}));
    if (t.restoring || t.exited !== null || typeof buf !== 'string'
      || buf.length <= t.buf.length || !buf.endsWith(t.buf)) return false;
    t.restoring = true;
    try {
      // Rebuild the server-side screen from the preserved PTY history without writing to the CLI.
      await new Promise(resolve => t.vt.write('\x1bc' + buf, resolve));
      return true;
    } finally {
      t.restoring = false;
    }
  }

  function launchSpecWithShared(cmd, args, env, agent, preparedVault) {
    const wrapper = path.basename(String(cmd || '')).toLowerCase();
    const base = wrapper === 'cmd.exe' && args[0] === '/c' ? path.basename(String(args[1] || '')).toLowerCase() : wrapper;
    const kind = agent || cliAdapters.detectAdapterFromCommand(cmd, args)?.id || '';
    const prep = preparedVault || (kind && unifiedVault?.prepareLaunch(kind, {
      env: { ...cleanEnv(), ...env },
      native: wrapper !== 'wsl.exe',
      resume: kind === 'claude' && (args.includes('--resume') || args.includes('--continue')),
    }));
    return { kind, args: [...args, ...(prep?.extraArgs || [])], env: { ...env, ...prep?.env }, vault: prep?.vault, blocked: prep?.blocked };
  }

  function createTerm({ cwd, strictCwd = false, cmd, args = [], title, customTitle, env = {}, account = null, model = '', effort = '', lastInputAt = 0, recoveredActivityAt = 0, research = null, operator = false, projectTask, projectMerge, projectPrompt, parentTermId, windowParent, agent, preparedVault, workspaceLaunch, workspaceCli, remoteRun, appId, trustStartupHooks, rememberPreferences, launchStamp }) {
    const id = String(++termSeq);
    const baseArgs = args;
    const resolved = resolveLaunchFolders({ cli: workspaceCli, cmd, args, env, plan: workspaceLaunch });
    ({ cmd, args, env } = resolved);
    if (strictCwd && (workspaceLaunch || !cwd || !fs.statSync(cwd, { throwIfNoEntry:false })?.isDirectory()))
      throw Error('격리 작업 폴더를 확인할 수 없어 실행을 중단했습니다.');
    if (workspaceLaunch) cwd = resolved.cwd;
    else if (!strictCwd && (!cwd || !fs.existsSync(cwd))) cwd = os.homedir();
    const me = cleanModelEffort(model, effort);
    const shared = launchSpecWithShared(cmd, args, env, agent, preparedVault);
    if (shared.blocked) throw new Error(`필수 MCP 준비 실패 · ${requiredMcpMessage(shared.blocked)}`);
    args = shared.args;
    env = resolved.applied?.method === 'env'
      ? { ...shared.env, HUB_REFERENCE_DIRS_JSON: resolved.env.HUB_REFERENCE_DIRS_JSON } : shared.env;
    if (projectTask) projects?.recordVaultRun?.(projectTask.projectId, [projectTask.taskId], 'terminal', shared.kind, shared.vault);
    const envFlags = Object.fromEntries(Object.entries(env).filter(([k]) => k !== 'HUB_REFERENCE_DIRS_JSON' && !/TOKEN|KEY|SECRET/i.test(k)));
    if (/\bagy(?:\.exe)?$/i.test(cmd)) {
      const dir = path.join(baseDir, 'data', 'agy-logs');
      fs.mkdirSync(dir, { recursive: true });
      const previous = args.indexOf('--log-file');
      if (previous !== -1) args = args.filter((_, i) => i !== previous && i !== previous + 1);
      args = [...args, '--log-file', path.join(dir, crypto.randomUUID() + '.log')];
    }
    const now = Date.now();
    const defaultTitle = title || [cmd, ...args].join(' ');
    const meta = {
      title: defaultTitle, defaultTitle, cwd, cmd, args, account, research, envFlags, spawnedAt: now, lastInputAt: Number(lastInputAt) || now,
      ...(recoveredActivityAt && { recoveredActivityAt }),
      trustStartupHooks: trustStartupHooks ?? (!workspaceLaunch && !remoteRun),
      ...(rememberPreferences===false && {rememberPreferences:false}),
      ...(appId && { appId }),
      ...(launchStamp && { launchStamp }),
      ...(me.model ? { model: me.model } : {}),
      ...(me.effort ? { effort: me.effort } : {}),
      ...(operator ? { operator: true } : {}),
      ...(parentTermId ? { parentTermId } : {}),
      ...(windowParent ? { windowParent } : {}),
      ...(customTitle ? { customTitle } : {}),
    };
    if (projectTask) Object.assign(meta, { projectTask, projectPrompt,
      projectAutoClose: !args.some(a => /^(?:resume|--resume|--conversation|--continue)$/.test(a)) });
    if (projectMerge) Object.assign(meta, { projectMerge, projectAutoClose: true });
    if (remoteRun) meta.remoteRun = remoteRun;
    if (workspaceLaunch) {
      hub.workspaceExecution.rememberLaunch(id, now, workspaceLaunch);
      meta.workspaceFolders = { cli: workspaceCli, row: workspaceLaunch.row, applied: resolved.applied,
        nativeKey: workspaceLaunch.resumeKey, baseArgs };
    }
    const cols = shared.kind === 'codex' ? HEADLESS_CODEX_COLS : 120;
    const t = makeMirror({ id, meta, cols });
    const terminalEnv = {
      ...cleanEnv(),
      ...env,
      // Ghost prompt suggestions look like an unsent draft in the plain-text PTY mirror.
      // Keep the real-draft guard intact and turn off suggestions for managed Claude terminals.
      ...(shared.kind === 'claude' ? { CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION: 'false' } : {}),
      ACH_TERM_ID: id,
      ACH_HUB_PARENT_TERM: id,
      ACH_HOOK_DIR: path.join(baseDir, 'data', 'hooks'),
    };
    if (!terminalEnv.TERM || /^dumb$/i.test(terminalEnv.TERM)) terminalEnv.TERM = 'xterm-256color';
    const monitorClaude = hub.hookToken && /\bclaude(?:\.exe)?$/i.test(cmd);
    if (hub.hookToken) Object.assign(terminalEnv, { ACH_HOOK_PORT: String(port), ACH_HOOK_TOKEN: hub.hookToken, ACH_HOOK_TERM: id });
    t.spawnResult = ptyPost(id, '/spawn', { id, cmd, args: monitorClaude ? claudeHookArgs(args) : args, cwd, env: terminalEnv, cols, rows: 32, meta })
      .then(async snapshot => {
        // ConPTY can return PID 0 until its worker connects. Never infer the new PID from the executable name.
        if (snapshot?.pid === 0 && snapshot.startedAt && String(snapshot.id) === id) {
          for (const delay of [80, 160, 320]) {
            await sleep(delay);
            if (terms.get(id) !== t || t.exited !== null) break;
            const info = await ptyCall('/info', undefined, 750).catch(() => null);
            const row = info?.terms?.find(x => String(x.id) === id && x.startedAt === snapshot.startedAt
              && x.meta?.spawnedAt === t.meta.spawnedAt);
            if (!row || row.exited !== null) break;
            if (row.pid > 0) { snapshot = row; break; }
          }
        }
        if (terms.get(id) === t) applyPtyIdentity(t, snapshot);
        if (t.meta?.projectTask) {
          t._failedLaunch = !snapshot || !!snapshot.error;
          recordAttempt(t);
        }
        return snapshot;
      });
    if (hub.confirmTerminalStartup && !remoteRun && ['codex', 'claude', 'agy'].includes(shared.kind)) {
      t.startupResult = confirmManagedStartup(t);
    }
    return t;
  }

  function recordAttempt(t) {
    try { if (t.meta?.projectTask) hub.rememberProjectTerm?.(t); }
    catch (error) { console.warn('[project] attempt history:', error.message); }
  }

  function resizeTerm(t, cols, rows) {
    if (cols === t.cols && rows === t.rows) return false;
    t.lastResizeAt = Date.now();
    t.proc.resize(cols, rows);
    t.vt.resize(cols, rows);
    t.cols = cols; t.rows = rows;
    return true;
  }

  function forgetTerm(t, opts = {}) {
    const pending = ptyPost(t.id, '/forget', { id: t.id, ...(opts.keepChildren ? { keepChildren: true } : {}) });
    const remove = () => {
      if (terms.get(t.id) === t) terms.delete(t.id);
      for (const ws of t.clients) ws.close();
    };
    if (opts.waitForHost) return pending.then(result => {
      if (result?.ok) remove();
      return result;
    });
    remove();
  }

  async function procInfo(pids, fresh = false) {
    const need = pids.filter((p) => Number.isInteger(p) && p > 0 && (fresh || !procInfoCache.has(p)));
    if (fresh) need.forEach((p) => procInfoCache.delete(p));
    if (need.length) {
      const filter = need.map((p) => `ProcessId=${p}`).join(' OR ');
      const out = await new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-CimInstance Win32_Process -Filter "${filter}" | Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine,@{n='S';e={$_.CreationDate.ToString('o')}} | ConvertTo-Json -Compress`],
        { timeout: 15000, windowsHide: true }, (e, o) => res(e ? '' : String(o))));
      let arr = []; try { arr = [].concat(JSON.parse(out || '[]')); } catch {}
      if (procInfoCache.size > 1024) procInfoCache.clear();
      for (const x of arr) if (x) procInfoCache.set(x.ProcessId, { cl: x.CommandLine || '', start: x.S ? Date.parse(x.S) : null, exe: x.ExecutablePath, ppid: x.ParentProcessId });
    }
    return new Map(pids.map((p) => [p, procInfoCache.get(p)]));
  }

  async function matchTermPids(consoles) {
    const hasResume = (t) => (t.args || []).includes('--resume');
    for (const t of terms.values()) {
      if (t.pid && t.exited === null && !pidAlive(t.pid)) t.pid = t.ptyPid = 0;
    }
    const pending = [...terms.values()].filter((t) => !t.pid && t.exited === null)
      .sort((a, b) => hasResume(b) - hasResume(a) || Number(a.id) - Number(b.id));
    if (!pending.length || !ptyHostPid) return;
    const known = new Set([...terms.values()].map((t) => t.pid).filter(Boolean));
    const roots = consoles.flatMap((c) => c.procs.filter((x) => x.ppid === ptyHostPid && !known.has(x.pid)));
    if (!roots.length) return;
    const info = await procInfo(roots.map((r) => r.pid));
    for (const t of pending) {
      if (t.pid || t.exited !== null || terms.get(t.id) !== t) continue;
      const exe = path.basename(t.cmd || '').toLowerCase();
      const ri = (t.args || []).indexOf('--resume');
      const resumeId = ri >= 0 ? t.args[ri + 1] : null;
      const spawned = t.meta?.spawnedAt || t.startedAt || null;
      const cands = roots.filter((r) => !known.has(r.pid) && r.name.toLowerCase() === exe).filter((r) => {
        const inf = info.get(r.pid);
        if (resumeId && !(inf?.cl || '').includes(resumeId)) return false;
        if (spawned && inf?.start && (inf.start < spawned - 5000 || inf.start > spawned + 60000)) return false;
        return true;
      });
      if (!cands.length) continue;
      const st = (r) => info.get(r.pid)?.start || 0;
      const pick = spawned ? cands.sort((a, b) => Math.abs(st(a) - spawned) - Math.abs(st(b) - spawned))[0] : cands.sort((a, b) => st(a) - st(b))[0];
      t.pid = pick.pid; known.add(pick.pid);
    }
  }

  async function saveTermsState() {
    // A partial snapshot must never replace the last complete recovery state.
    if (!ptyHostPid) return;
    try {
      const cons = ((await hub.helperCall({ op: 'list' })).consoles) || [];
      const live = hub.liveSessions();
      const list = [];
      await matchTermPids(cons);
      const seenSids = new Set();
      for (const t of [...terms.values()].sort((a, b) => Number(b.id) - Number(a.id))) {
        if (t.meta.hibernation) {
          list.unshift({ id: t.id, meta: t.meta, sessionId: t.meta.hibernation.sessionId, lastOutputAt: t.lastOutputAt || 0 });
          continue;
        }
        if (t.exited !== null) continue;
        const c = t.pid && cons.find((x) => x.pids.includes(t.pid));
        const s = c && live.find((x) => c.pids.includes(x.pid));
        const resumed = (t.args || []).includes('--resume') ? t.args[t.args.indexOf('--resume') + 1] : null;
        const sessionId = t.meta.projectTask ? hub.projectRecord(t) : isAgyTerm(t) ? agySessionOf(t) : s?.sessionId || termSessionId(t) || resumed;
        if (sessionId) {
          if (seenSids.has(sessionId)) continue;
          seenSids.add(sessionId);
        }
        const info = termInfo(t);
        const busy = info.status === 'busy' || s?.status === 'busy' || s?.status === 'shell';
        list.unshift({
          id: t.id, meta: t.meta, sessionId: sessionId || null, busy,
          lastOutputAt: info.lastOutputAt, lastActivityAt: info.lastActivityAt,
          quiet: !busy && info.status === 'idle' && !info.needsInput && !info.startupBlock && !info.queuedChatCount,
          ...(!busy && canDeferTerminalRecovery(hub, t, info, sessionId) && { resumeOnDemand: true }),
        });
      }
      for (const t of terms.values()) if (t.meta.projectTask) hub.rememberProjectTerm(t);
      if (!ptyHostPid) return;
      fs.writeFileSync(TERMS_STATE + '.tmp', JSON.stringify({ savedAt: new Date().toISOString(), termSeq, terms: list }, null, 1));
      fs.renameSync(TERMS_STATE + '.tmp', TERMS_STATE);
    } catch (e) { console.error('[pty] save state', e.message); }
  }

  async function sendNoteWhenReady(t, note) {
    await waitForTerminalInput(hub, t, 63000);
    await dispatchTerminalPrompt(hub, t, note, { cli: 'claude', repeatSubmit: false });
  }

  async function recoveryWorkspace(cli, sessionId, termKey, generation) {
    const exec = hub.workspaceExecution;
    if (!exec) return null;
    const nativeKey = nativeFolderKey(cli, sessionId);
    const source = termKey ? { termKey, generation, nativeKey } : exec.native(nativeKey);
    return exec.plan({ source, resumeKey: nativeKey });
  }

  async function confirmManagedStartup(term) {
    try { await hub.confirmTerminalStartup?.(term, { trustHooks: term.meta.trustStartupHooks === true }); }
    catch (error) { console.error('[pty] startup confirmation:', error.message); }
  }

  async function resumeCut(s, note) {
    const workspaceLaunch = await recoveryWorkspace('claude', s.id);
    let pick = { id: 'default', label: '이 PC 로그인' };
    try {
      const c = (await hub.switchCandidates('none')).candidates;
      const def = c.find((x) => x.id === 'default');
      if (!def?.usable) { const best = c.filter((x) => x.usable).sort((a, b) => b.score - a.score)[0]; if (best) pick = best; }
    } catch {}
    const env = {};
    if (pick.id !== 'default') env.CLAUDE_CODE_OAUTH_TOKEN = hub.tokenAccounts().find((a) => a.id === pick.id).token();
    const t = createTerm({
      cwd: s.cwd, cmd: 'claude.exe', args: ['--resume', s.id, ...(!workspaceLaunch ? ['--dangerously-skip-permissions'] : [])], env,
      workspaceLaunch, workspaceCli: 'claude',
      title: `↻ ${s.title || s.id.slice(0, 8)}`, account: pick.id === 'default' ? null : { id: pick.id, label: pick.label },
    });
    t.meta.sessionId = s.id;
    Promise.resolve(t.startupResult).then(() => sendNoteWhenReady(t, note)).catch((error) => console.error('[pty] recovery note:', error.message));
    await sleep(2500);
  }

  const crashRec = require('./crash-recovery')({
    dir: baseDir, claudeDir, liveSessions: () => hub.liveSessions(), gpuFile: path.join(baseDir, 'gpu-queue.json'),
    notify: (html) => { const d = path.join(baseDir, 'notify'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `crash-${Date.now()}.json`), JSON.stringify({ html })); },
  });

  async function recoverTerms(saved, note = RESTART_NOTE) {
    if (!saved) return;
    const projectIds = new Set(projects.list().map((p) => p.id));
    const rawItems = (saved.terms || []).filter((x) => x.meta?.cmd && !x.meta.hibernation && (!x.meta.projectTask || projectIds.has(x.meta.projectTask.projectId)));
    const seenRecoverSids = new Set();
    const items = [];
    for (let i = rawItems.length - 1; i >= 0; i--) {
      const x = rawItems[i];
      const sid = x.sessionId || termSessionId({ meta: x.meta, args: x.meta?.args });
      if (sid) {
        if (seenRecoverSids.has(sid)) continue;
        seenRecoverSids.add(sid);
        x.sessionId = sid;
      }
      items.unshift(x);
    }
    if (!items.length) return;
    const resumed = new Set(items.map((x) => x.sessionId).filter(Boolean));
    const pending = items.filter(x => {
      if (x.resumeOnDemand !== true || x.busy || !x.sessionId) return true;
      if (!terms.has(x.id)) makeMirror({
        id: x.id, exited: 0, meta: { ...x.meta, recoveredActivityAt: x.lastActivityAt, hibernation: { sessionId: x.sessionId } },
      });
      return false;
    });
    console.log(`[pty] recovering ${pending.length} terminal(s) from ${saved.savedAt}; ${items.length - pending.length} on demand`);
    for (const x of pending) {
      const m = x.meta;
      const isClaude = /claude(\.exe)?$/i.test(m.cmd);
      if (isClaude && !x.sessionId) continue;
      const env = { ...(m.envFlags || {}) };
      if (m.projectTask && m.account?.id) {
        try { Object.assign(env, hub.projectAccounts.resolve(m.account.kind, m.account.id).env); }
        catch (e) { console.error('[project] restore account:', e.message); continue; }
      } else if (m.account?.id && m.account.id !== 'default') {
        const acc = hub.tokenAccounts().find((a) => a.id === m.account.id);
        if (acc) try { env.CLAUDE_CODE_OAUTH_TOKEN = acc.token(); } catch {}
      }
      const cliKind = isClaude ? 'claude' : isCodexTerm({ meta: m }) ? 'codex' : isAgyTerm({ meta: m }) ? 'agy' : '';
      const workspaceCli = m.workspaceFolders?.cli || cliKind || agentOf({ meta: m });
      let workspaceLaunch;
      try { workspaceLaunch = await recoveryWorkspace(workspaceCli, x.sessionId, `term:${x.id}`, m.spawnedAt); }
      catch (error) {
        if (!(error instanceof WorkspaceError)) throw error;
        console.error('[workspace] terminal recovery blocked:', error.code, error.message);
        continue;
      }
      if (m.workspaceFolders && !workspaceLaunch) {
        console.error('[workspace] terminal recovery blocked: folder settings missing', x.id);
        continue;
      }
      const savedME = cliKind ? accountPrefs.getForAccount(m.account?.id || '', cliKind) : { model: '', effort: '' };
      const recModel = m.model || savedME.model || '';
      const recEffort = m.effort || savedME.effort || '';
      const savedArgs = m.workspaceFolders?.baseArgs || m.args || [];
      const rawArgs = workspaceLaunch && cliKind === 'agy'
        ? savedArgs.filter((arg, i) => !/^(-i|--prompt-interactive)$/.test(arg)
          && !/^(-i|--prompt-interactive)$/.test(savedArgs[i - 1]) && !(x.sessionId && /^(--continue|-c)$/.test(arg)))
        : savedArgs;
      let args = cliKind
        ? buildRecoveryLaunchArgs({ cli: cliKind, rawArgs, sessionId: x.sessionId, model: recModel, effort: recEffort, codexRecoveryArgs, cliModelEffortArgs })
        : rawArgs;
      if (workspaceLaunch) args = args.filter((arg) => !/^--dangerously-(?:skip-permissions|bypass-approvals-and-sandbox)$/.test(arg));
      const customTitle = x.sessionId && hub.conversationBranches?.hasTitleSetting(x.sessionId)
        ? hub.conversationBranches.getTitle(x.sessionId) : m.customTitle;
      let t;
      try { t = createTerm({
        cwd: m.cwd, cmd: m.cmd, args, title: m.defaultTitle ?? m.title, customTitle, env, account: m.account,
        model: recModel, effort: recEffort, lastInputAt: m.lastInputAt || m.spawnedAt || 0,
        recoveredActivityAt: x.quiet && !x.busy && !m.operator && !m.projectTask && !m.projectMerge && !m.research && !m.remoteRun
          ? x.lastActivityAt : 0,
        trustStartupHooks: m.trustStartupHooks ?? (!workspaceLaunch && !m.remoteRun),
        appId: m.appId,
        research: m.research, operator: m.operator === true, projectTask: m.projectTask, projectPrompt: m.projectPrompt, parentTermId: m.parentTermId, windowParent: m.windowParent,
        workspaceLaunch, workspaceCli,
      }); }
      catch (error) {
        if (!(error instanceof WorkspaceError)) throw error;
        console.error('[workspace] terminal recovery blocked:', error.code, error.message);
        continue;
      }
      if (m.research) t.research = m.research;
      t.meta.sessionId = x.sessionId;
      if (isClaude && x.busy && !m.research) {
        Promise.resolve(t.startupResult).then(() => sendNoteWhenReady(t, note)).catch((error) => console.error('[pty] recovery note:', error.message));
      }
    }
    return resumed;
  }

  const loadFavs = () => { try { return JSON.parse(fs.readFileSync(FAV_FILE, 'utf8')); } catch { return []; } };

  async function resumeFavorites(already) {
    if (config.resumeFavorites === false) return;
    for (let i = 0; i < 120 && !index.ready; i++) await sleep(1000);
    const live = new Set(hub.liveSessions().map((s) => s.sessionId));
    const hidden = projects.hidden();
    const ids = loadFavs().filter((k) => k.startsWith('sid:')).map((k) => k.slice(4)).filter((id) => !hidden.has(id) && !already.has(id) && !live.has(id));
    if (!ids.length) return;
    let pick = { id: 'default', label: '이 PC 로그인' };
    try {
      const c = (await hub.switchCandidates('none')).candidates;
      const def = c.find((x) => x.id === 'default');
      if (!def?.usable) { const best = c.filter((x) => x.usable).sort((a, b) => b.score - a.score)[0]; if (best) pick = best; }
    } catch {}
    console.log(`[pty] resuming ${ids.length} favourite session(s) on ${pick.label}`);
    for (const id of ids) {
      const d = index.get(id);
      if (!d?.cwd || !fs.existsSync(d.cwd)) { console.log(`[pty] favourite ${id.slice(0, 8)}: folder unknown, skipped`); continue; }
      const env = {};
      if (pick.id !== 'default') { try { env.CLAUDE_CODE_OAUTH_TOKEN = hub.tokenAccounts().find((a) => a.id === pick.id).token(); } catch { continue; } }
      const title = `⭐ ${d.title || d.firstPrompt?.split('\n')[0].slice(0, 40) || id.slice(0, 8)}`;
      let workspaceLaunch;
      try { workspaceLaunch = await recoveryWorkspace('claude', id); }
      catch (error) {
        if (!(error instanceof WorkspaceError)) throw error;
        console.error('[workspace] favourite recovery blocked:', error.code, error.message);
        continue;
      }
      const t = createTerm({ cwd: d.cwd, cmd: 'claude.exe', args: ['--resume', id, ...(!workspaceLaunch ? ['--dangerously-skip-permissions'] : [])], env, title, account: pick.id === 'default' ? null : { id: pick.id, label: pick.label }, workspaceLaunch, workspaceCli: 'claude' });
      t.meta.sessionId = id;
      await sleep(2500);
    }
  }

  const portInUse = (p) => new Promise((ok) => {
    const s = require('net').connect({ host: '127.0.0.1', port: p }, () => { s.destroy(); ok(true); });
    s.setTimeout(3000, () => { s.destroy(); ok(true); }); // accepted by the OS but slow = still in use
    s.on('error', () => ok(false));
  });
  async function connectPtyHost() {
    try { await attachPtyHost(); }
    catch (error) {
      console.error('[pty] attach failed, retrying',error.code || error.name);
      if (!ptyHostPid) setTimeout(connectPtyHost,5000);
    }
  }
  async function attachPtyHost() {
    let inf = await ptyCall('/info').catch(() => null);
    let fresh = false;
    // A pty host that is alive but slow (paged out under memory pressure: one /info took 15-30 s on 11-06)
    // must not count as "gone": spawning a second host fails with EADDRINUSE, the old one then answers,
    // and the fresh-start restore re-spawned every saved terminal into it (65 duplicates). Port in use =
    // the host is there, so keep waiting for it instead.
    for (let i = 0; !inf && i < 12 && (await portInUse(PTY_PORT)); i++) {
      console.error('[pty] host is slow to answer /info; waiting instead of starting a new one');
      inf = await ptyCall('/info').catch(() => null);
    }
    if (!inf && (await portInUse(PTY_PORT))) { console.error('[pty] host holds the port but does not answer; retrying in 10 s'); return setTimeout(connectPtyHost, 10000); }
    if (!inf) {
      const log = fs.openSync(path.join(baseDir, 'ptyhost.log'), 'a');
      let child;
      try {
        child=spawn(process.execPath, [path.join(baseDir, 'ptyhost.js')], {
          cwd: baseDir, detached: true, windowsHide: true, stdio: ['ignore', log, log],
          env: { ...cleanEnv(), CCD_PTY_PORT: String(PTY_PORT) },
        });
        child.on('error',error=>console.error('[pty] launch failed',error.code));
        child.unref();
      } finally { fs.closeSync(log); }
      for (let i = 0; i < 40 && !inf; i++) { await sleep(250); inf = await ptyCall('/info').catch(() => null); }
      if (!inf) { console.error('[pty] host did not start; see ptyhost.log'); return setTimeout(connectPtyHost, 5000); }
      fresh = inf.pid === child.pid && !inf.terms.length;
    }
    let savedState;
    try { savedState = JSON.parse(fs.readFileSync(TERMS_STATE, 'utf8')); }
    catch (err) { if (err?.code !== 'ENOENT') console.warn('[term-manager] terms state read failed:', err?.message || err); }
    const checkpoints = new Map((savedState?.terms || []).map(item => [item.id, item]));
    const restore = (x, buf) => {
      const existing = terms.get(x.id);
      if (existing) {
        if (existing.ptyStartedAt && existing.ptyStartedAt !== x.startedAt) return;
        applyPtyIdentity(existing, x);
        require('./pty-resync')(existing, x, buf, recordAttempt);
        return;
      }
      const t = makeMirror(x);
      applyPtyIdentity(t, x);
      // The Hub generation predates ConPTY startup. Only use the PTY timestamp for legacy entries.
      t.startedAt = t.meta?.spawnedAt || x.startedAt || null;
      if (!t.lastInputAt) t.lastInputAt = t.startedAt || Date.now();
      const checkpoint = checkpoints.get(x.id);
      if (checkpoint?.meta?.spawnedAt === t.meta.spawnedAt) t.lastOutputAt = checkpoint?.lastOutputAt || 0;
      if (buf) {
        t.restoring = true;
        t.buf = buf.slice(-TERM_OUTPUT_LIMIT);
        t.vt.write(buf, () => {
          t.restoring = false;
          t.restoredAt = Date.now();
          try { termMonitor?.inspect(t); } catch {}
        });
      } else {
        t.restoring = false;
        t.restoredAt = Date.now();
      }
    };
    if (!inf.snapshot) {
      for (const x of inf.terms) {
        const { buf } = await ptyCall(`/buf?id=${encodeURIComponent(x.id)}`).catch(() => ({}));
        restore(x, buf?.slice(-TERM_OUTPUT_LIMIT));
      }
    }
    const WebSocketClient = require('ws');
    const eventUrl = new URL(`ws://127.0.0.1:${PTY_PORT}/events`);
    eventUrl.searchParams.set('t', token);
    if (inf.snapshot) eventUrl.searchParams.set('snapshot', '1');
    const ev = new WebSocketClient(eventUrl, { handshakeTimeout: 15000 });
    let attached;
    const ready = new Promise((resolve) => { attached = resolve; });
    // An open socket without a snapshot cannot receive input reliably.
    // Time out a stalled transfer, not a large snapshot still making progress.
    let receiving = true;
    const deadline=setTimeout(()=>ev.terminate(),60000);
    const markReady = () => {
      receiving = false;
      clearTimeout(deadline);
      ptyHostPid = inf.pid;
      ptyHibernation = inf.hibernation === true;
      attached(true);
      hub.recovery?.attached(inf);
      hub.overviewStale?.();
    };
    ev.on('open', () => { if (!inf.snapshot) markReady(); });
    ev.on('message', (m) => {
      let e; try { e = JSON.parse(m); } catch { return; }
      if (e.type === 'snapshot') {
        if (receiving) deadline.refresh();
        return restore(e.term, e.buf);
      }
      if (e.type === 'snapshot-ready') return markReady();
      const t = terms.get(e.id);
      if (e.type === 'spawned') return restore(e.term);
      if (e.type === 'data' && t) mirrorData(t, e.data);
      else if (e.type === 'exit' && t) {
        t.exited = e.code;
        t.exitedAt = Date.now();
        recordAttempt(t);
        if (e.hibernation) t.meta.hibernation = e.hibernation;
        broadcastTerm(t, { type:'exit', code:e.code });
      }
      else if (e.type === 'resize' && t && (t.cols !== e.cols || t.rows !== e.rows)) {
        t.lastResizeAt = Date.now();
        t.cols = e.cols; t.rows = e.rows; t.vt.resize(e.cols, e.rows);
      }
    });
    ev.on('close', () => {
      clearTimeout(deadline);
      ptyHostPid = 0;
      ptyHibernation = false;
      attached(false);
      console.error('[pty] event stream closed; reconnecting');
      setTimeout(connectPtyHost, 2000);
      hub.recovery?.detached();
      hub.overviewStale?.();
    });
    ev.on('error', () => {});
    if (!await ready) return;
    for (const item of savedState?.terms || []) {
      if (item.meta?.hibernation && !terms.has(item.id)) {
        const t = makeMirror({ id: item.id, meta: item.meta, exited: 0 });
        t.lastOutputAt = item.lastOutputAt || 0;
      }
    }
    console.log(`pty host pid ${ptyHostPid} (${fresh ? 'started' : 'reattached'}), ${inf.terms.length} terminal(s)`);
    if (fresh && hub.instance && !hub.instance.recover) console.log('[pty] side instance: fresh pty host, not resuming saved/crashed/favourite sessions');
    else if (fresh) (async () => {
      const saved = new Set((savedState?.terms || []).map(x => x.sessionId).filter(Boolean));
      let crash = null;
      try { crash = await crashRec.detect(); } catch (e) { console.error('[crash]', e.message); }
      const ids = (await recoverTerms(savedState, crash?.note)) || new Set();
      if (crash) try {
        const r = await crashRec.handle(crash, { skip: saved, restored: saved.size, resume: resumeCut });
        for (const id of r.resumed) ids.add(id);
      } catch (e) { console.error('[crash]', e.message); }
      for (const t of terms.values()) if (t.meta.hibernation) ids.add(t.meta.hibernation.sessionId);
      await resumeFavorites(ids);
    })().catch((e) => console.error('[pty] recover', e.message));
  }

  function dedupeTermsBySession() {
    const bySid = new Map();
    for (const t of terms.values()) {
      if (t.exited !== null) continue;
      const sid = termSessionId(t);
      if (!sid) continue;
      (bySid.get(sid) || bySid.set(sid, []).get(sid)).push(t);
    }
    const removed = [];
    for (const [sid, list] of bySid.entries()) {
      if (list.length <= 1) continue;
      list.sort((a, b) => {
        const aBusy = (isAgyTerm(a) ? agyStatus(a) : isCodexTerm(a) ? codexStatus(a) : '') === 'busy' ? 1 : 0;
        const bBusy = (isAgyTerm(b) ? agyStatus(b) : isCodexTerm(b) ? codexStatus(b) : '') === 'busy' ? 1 : 0;
        return aBusy !== bBusy ? bBusy - aBusy : Number(b.id) - Number(a.id);
      });
      const keep = list[0];
      for (const dup of list.slice(1)) {
        removed.push({ id: dup.id, sessionId: sid, kept: keep.id });
        forgetTerm(dup);
      }
    }
    return removed;
  }

  // Overview polls need group metadata, but should not reparse wiki bodies.
  let groupCache;
  function readGroupFile() {
    try {
      const stat = fs.statSync(SESSION_GROUPS_FILE);
      const key = [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');
      if (groupCache?.key !== key) {
        groupCache = {key, data:JSON.parse(fs.readFileSync(SESSION_GROUPS_FILE, 'utf8'))};
      }
      return groupCache.data;
    } catch (e) {
      groupCache = null;
      if (e.code === 'ENOENT') return {};
      throw e;
    }
  }

  function loadSessionGroups(noteId) {
    try {
      const raw = readGroupFile();
      const groups = Array.isArray(raw?.groups)
        ? raw.groups
          .filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string' && g.name.trim())
          .map(g => noteId === g.id ? require('./wiki-storage').expand(baseDir,g) : g)
          .map((g) => ({
            id: g.id.slice(0, 64),
            name: g.name.trim().slice(0, 60),
            color: /^#[0-9a-fA-F]{6}$/.test(g.color || '') ? g.color : '#3b82f6',
            hidden: !!g.hidden,
            ...(g.muteCompletion===true && {muteCompletion:true}),
            createdAt: Number(g.createdAt) || 0,
            ...(g.noteAt || g.hasNote || g.wiki?.length ? { noteAt: Number(g.noteAt) || 0, hasNote: !!(g.hasNote || g.note || g.wiki?.length) } : {}),
            ...(noteId === g.id ? { note: typeof g.note === 'string' ? g.note : '', noteFormat:g.noteFormat,
              wiki:Array.isArray(g.wiki) ? g.wiki : [], wikiTrash:Array.isArray(g.wikiTrash) ? g.wikiTrash : [],
              wikiVersions:Array.isArray(g.wikiVersions) ? g.wikiVersions : [] } : {}),
          }))
        : [];
      const validIds = new Set(groups.map((g) => g.id));
      const keyRe = /^(sid:[\w-]{4,120}|term:\d{1,8})$/;
      const assignments = {};
      if (raw?.assignments && typeof raw.assignments === 'object') {
        for (const [k, v] of Object.entries(raw.assignments)) {
          if (typeof k === 'string' && keyRe.test(k) && validIds.has(v)) {
            assignments[k] = v;
          }
        }
      }
      const groupOrders = {};
      if (raw?.groupOrders && typeof raw.groupOrders === 'object') {
        for (const [bucket, arr] of Object.entries(raw.groupOrders)) {
          if ((bucket === '_ungrouped' || validIds.has(bucket)) && Array.isArray(arr)) {
            const seen = new Set();
            const cleanArr = [];
            for (const item of arr) {
              if (typeof item === 'string' && keyRe.test(item) && !seen.has(item)) {
                seen.add(item);
                cleanArr.push(item);
              }
            }
            if (cleanArr.length) groupOrders[bucket] = cleanArr.slice(0, 300);
          }
        }
      }
      return { version: 1, groups, assignments, groupOrders };
    } catch (error) {
      if(noteId) throw error;
      return { version: 1, groups: [], assignments: {}, groupOrders: {} };
    }
  }

  function saveSessionGroups(data) {
    const clean = {
      version: 1,
      groups: Array.isArray(data?.groups) ? data.groups : [],
      assignments: data?.assignments && typeof data.assignments === 'object' ? data.assignments : {},
      groupOrders: data?.groupOrders && typeof data.groupOrders === 'object' ? data.groupOrders : {},
    };
    // The overview only carries note metadata. Preserve bodies on unrelated group edits.
    const current = new Map((readGroupFile().groups || []).filter(Boolean).map(g => [g.id, g]));
    require('./wiki-storage').save(SESSION_GROUPS_FILE,clean,current);
    groupCache = null;
    return clean;
  }

  // Group references outlive closed terminals; never give a new session their old ID.
  {
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(TERMS_STATE, 'utf8')); }
    catch (err) { if (err?.code !== 'ENOENT') console.warn('[term-manager] saved terms read failed:', err?.message || err); }
    const groups = loadSessionGroups();
    const keys = [...Object.keys(groups.assignments), ...Object.values(groups.groupOrders).flat(), ...loadFavs()];
    const projectIds = (projects?.list?.() || []).flatMap(project => [
      ...(project.termIds || []), ...(project.tasks || []).flatMap(task => [task.termId, task.lastRun?.termId]),
    ]);
    const ids = [saved.termSeq, ...projectIds, ...(saved.terms || []).map(term => term.id),
      ...keys.filter(key => /^term:\d+$/.test(key)).map(key => key.slice(5))];
    for (const id of ids) if (/^\d{1,8}$/.test(String(id))) termSeq = Math.max(termSeq, Number(id));
  }

  function liveFavs() {
    const hidden = projects.hidden();
    const termMap = new Map([...terms.values()].map((t) => [String(t.id), t]));
    const projIds = new Set(projects.list().map((p) => p.id));
    const raw = loadFavs().filter((k) => {
      if (typeof k !== 'string') return false;
      if (k.startsWith('sid:')) return !hidden.has(k.slice(4));
      if (k.startsWith('term:')) return termMap.has(k.slice(5));
      if (k.startsWith('proj:')) return projIds.has(k.slice(5));
      return false;
    });
    const bestTermForSid = new Map();
    for (const k of raw) {
      if (!k.startsWith('term:')) continue;
      const t = termMap.get(k.slice(5));
      const sid = termSessionId(t);
      if (!sid) continue;
      const cur = bestTermForSid.get(sid);
      if (!cur || (cur.exited !== null && t.exited === null)) bestTermForSid.set(sid, t);
    }
    const seenSid = new Set();
    const out = [];
    for (const k of raw) {
      if (k.startsWith('term:')) {
        const t = termMap.get(k.slice(5));
        const sid = termSessionId(t);
        if (sid) {
          const best = bestTermForSid.get(sid);
          if (best && String(best.id) !== String(t.id)) continue;
          if (seenSid.has(sid)) continue;
          seenSid.add(sid);
        }
        out.push(k);
      } else if (k.startsWith('sid:')) {
        const sid = k.slice(4);
        if (bestTermForSid.has(sid) || seenSid.has(sid)) continue;
        seenSid.add(sid);
        out.push(k);
      } else {
        out.push(k);
      }
    }
    return out;
  }

  function locateFile({ name, size, mtime, cwd }) {
    const home = os.homedir();
    const roots = [cwd, path.join(home, 'Desktop'), path.join(home, 'OneDrive', 'Desktop'), path.join(home, 'Downloads'),
      path.join(home, 'Documents'), path.join(home, 'Pictures'), ...(config.locateRoots || [])]
      .filter((r, i, a) => r && a.indexOf(r) === i && fs.existsSync(r));
    const deadline = Date.now() + 1500;
    const match = (p) => {
      try { const st = fs.statSync(p); return st.isFile() && st.size === size && (!mtime || Math.abs(st.mtimeMs - mtime) < 2000); } catch { return false; }
    };
    let level = roots.map((r) => ({ dir: r, depth: 0 }));
    while (level.length && Date.now() < deadline) {
      const next = [];
      for (const { dir, depth } of level) {
        if (Date.now() > deadline) break;
        const hit = path.join(dir, name);
        if (match(hit)) return hit;
        if (depth >= 3) continue;
        let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
        for (const e of ents) if (e.isDirectory() && !/^(node_modules|\.git|\$RECYCLE\.BIN|__pycache__|\.venv|venv|site-packages)$/i.test(e.name)) next.push({ dir: path.join(dir, e.name), depth: depth + 1 });
      }
      level = next;
    }
    return null;
  }

  function locateDir({ name, children = [], samples = [], cwd }) {
    const cleanName = String(name || '').trim();
    if (!cleanName || /[\\/:*?"<>|]/.test(cleanName)) return { path: null, matches: [], ambiguous: false };
    const isWin = process.platform === 'win32';
    const norm = (s) => (isWin ? String(s || '').toLowerCase() : String(s || ''));
    const targetName = norm(cleanName);
    const ignoreSys = /^(?:desktop\.ini|thumbs\.db|\.ds_store)$/i;
    const skipDir = /^(?:node_modules|\.git|\$recycle\.bin|system volume information|__pycache__|\.venv|venv|site-packages|windows|program files(?: \(x86\))?|programdata|appdata|\.hub-worktrees|target|recovery|perflogs)$/i;

    const cleanChildren = Array.isArray(children)
      ? children.filter((c) => c && typeof c.name === 'string' && c.name).slice(0, 60).map((c) => ({ name: c.name, key: norm(c.name), isDir: !!c.isDir }))
      : [];
    const cleanSamples = Array.isArray(samples)
      ? samples.filter((s) => s && typeof s.name === 'string' && s.name && Number.isFinite(Number(s.size))).slice(0, 5)
        .map((s) => ({ name: s.name, size: Number(s.size), mtime: Number(s.mtime) || 0 }))
      : [];

    const home = os.homedir();
    const rawRoots = [];
    const pushRoot = (p, maxDepth = 3, allowInternal = false) => {
      if (!p || typeof p !== 'string') return;
      if (!allowInternal && /[\\/]\.hub-worktrees(?:[\\/]|$)|[\\/]hub-project-plan-[\w-]+/i.test(p)) return;
      try {
        const res = path.resolve(p);
        if (fs.existsSync(res) && fs.statSync(res).isDirectory()) rawRoots.push({ dir: res, maxDepth });
      } catch {}
    };
    if (cwd) {
      pushRoot(cwd, 4, true);
      const p1 = path.dirname(cwd);
      if (p1 && p1 !== cwd) {
        pushRoot(p1, 3);
        const p2 = path.dirname(p1);
        if (p2 && p2 !== p1) pushRoot(p2, 2);
      }
    }
    try {
      for (const pj of (projects?.list?.() || [])) {
        if (pj?.cwd) {
          pushRoot(pj.cwd, 3);
          const pp = path.dirname(pj.cwd);
          if (pp && pp !== pj.cwd) pushRoot(pp, 2);
        }
      }
    } catch {}
    for (const t of terms.values()) {
      if (t?.cwd) {
        pushRoot(t.cwd, 3);
        const tp = path.dirname(t.cwd);
        if (tp && tp !== t.cwd) pushRoot(tp, 2);
      }
    }
    try {
      const recentCwds = new Set();
      for (const d of (index?.docs?.values?.() || [])) {
        if (d?.cwd && !recentCwds.has(d.cwd)) {
          recentCwds.add(d.cwd);
          pushRoot(d.cwd, 3);
          const dp = path.dirname(d.cwd);
          if (dp && dp !== d.cwd) pushRoot(dp, 2);
          if (recentCwds.size >= 40) break;
        }
      }
    } catch {}
    for (const r of [
      path.join(home, 'Desktop'),
      path.join(home, 'OneDrive', 'Desktop'),
      path.join(home, 'Downloads'),
      path.join(home, 'Documents'),
      path.join(home, 'Pictures'),
      home,
      ...(config.locateRoots || []),
    ]) pushRoot(r, 4);
    if (isWin) {
      pushRoot('D:\\Gitsource', 5);
      for (const drv of ['C:\\', 'D:\\', 'E:\\', 'F:\\']) pushRoot(drv, drv === 'C:\\' ? 2 : 3);
    }

    const rootMaxDepth = new Map();
    const roots = [];
    for (const r of rawRoots) {
      const k = norm(r.dir);
      if (rootMaxDepth.has(k)) {
        if (r.maxDepth > rootMaxDepth.get(k)) rootMaxDepth.set(k, r.maxDepth);
        continue;
      }
      rootMaxDepth.set(k, r.maxDepth);
      roots.push(r.dir);
    }

    const matchDir = (dirPath) => {
      if (norm(path.basename(dirPath)) !== targetName) return false;
      try {
        if (!fs.statSync(dirPath).isDirectory()) return false;
      } catch { return false; }
      for (const s of cleanSamples) {
        try {
          const st = fs.statSync(path.join(dirPath, s.name));
          if (!st.isFile() || st.size !== s.size) return false;
        } catch { return false; }
      }
      let ents;
      try { ents = fs.readdirSync(dirPath, { withFileTypes: true }); } catch { return false; }
      const visible = ents.filter((e) => !ignoreSys.test(e.name));
      if (!cleanChildren.length) return visible.length === 0;
      const byName = new Map(visible.map((e) => [norm(e.name), e.isDirectory()]));
      for (const c of cleanChildren) {
        if (!byName.has(c.key)) return false;
        if (byName.get(c.key) !== c.isDir) return false;
      }
      return true;
    };

    const deadline = Date.now() + 3500;
    const visited = new Set();
    const matches = [];
    const matchedKeys = new Set();
    let level = [];
    for (const r of roots) {
      const k = norm(r);
      if (visited.has(k)) continue;
      visited.add(k);
      level.push({ dir: r, depth: 0, maxDepth: rootMaxDepth.get(k) ?? 3 });
    }
    while (level.length && Date.now() < deadline && matches.length < 5) {
      const next = [];
      for (const { dir, depth, maxDepth } of level) {
        if (Date.now() > deadline || matches.length >= 5) break;
        const dirKey = norm(dir);
        if (!matchedKeys.has(dirKey) && matchDir(dir)) {
          matchedKeys.add(dirKey);
          matches.push(dir);
        }
        const directHit = path.join(dir, cleanName);
        const hitKey = norm(directHit);
        if (!matchedKeys.has(hitKey) && matchDir(directHit)) {
          matchedKeys.add(hitKey);
          matches.push(directHit);
        }
        if (depth >= maxDepth) continue;
        let ents;
        try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
        for (const e of ents) {
          if (!e.isDirectory() || skipDir.test(e.name)) continue;
          const child = path.join(dir, e.name);
          const ck = norm(child);
          if (visited.has(ck)) continue;
          visited.add(ck);
          next.push({ dir: child, depth: depth + 1, maxDepth });
        }
      }
      level = next;
    }
    return { path: matches[0] || null, matches, ambiguous: matches.length > 1 };
  }

  function saveUpload(req, name) {
    const d = new Date(), pad = (x) => String(x).padStart(2, '0');
    const dir = path.join(UPLOAD_DIR, `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`);
    fs.mkdirSync(dir, { recursive: true });
    let file = path.join(dir, `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}_${safeUploadName(name)}`);
    for (let i = 2; fs.existsSync(file); i++) file = file.replace(/(\.[^.\\]*)?$/, `_${i}$1`);
    return new Promise((resolve, reject) => {
      const out = fs.createWriteStream(file);
      req.pipe(out);
      out.on('finish', () => resolve(file));
      out.on('error', reject);
      req.on('error', reject);
    });
  }

  return {
    terms,
    getPtyHostPid: () => ptyHostPid,
    supportsHibernation: () => ptyHibernation,
    ptyPort: PTY_PORT,
    isMatchBusy: () => matchBusy,
    setMatchBusy: (v) => { matchBusy = !!v; },
    consoleInputAt,
    touchUserInput,
    ptyCall,
    ptyPost,
    isCodexTerm,
    isAgyTerm,
    agentOf,
    readTerm,
    repairTerminalMirror,
    termCursorLine: (t, n) => readTerm(t, n, true),
    readTermForInput: (t, n) => readTerm(t, n, false, true),
    sleep,
    SUBMIT_DELAY,
    consoleSubmitDelay,
    waitFor,
    inputReady,
    pidAlive,
    cleanEnv,
    agySessionOf,
    termDocOf,
    codexDocOf,
    codexStatus,
    codexTurnActive,
    claudeStatus,
    agyStatus,
    codexSessionOf,
    termSessionId,
    termInfo,
    createTerm,
    resizeTerm,
    forgetTerm,
    connectPtyHost,
    procInfo,
    matchTermPids,
    saveTermsState,
    FAV_FILE,
    loadFavs,
    liveFavs,
    SESSION_GROUPS_FILE,
    loadSessionGroups,
    saveSessionGroups,
    dedupeTermsBySession,
    locateFile,
    locateDir,
    saveUpload,
    termMonitor,
  };
}

module.exports = { createTermManager, terminalSessionOf, assertTermSession, waitForTerminalInput, widenHeadlessCodex, repairRestoredTerminalInput, sessionStartupBlock, startupResponse, codexHookStartupInput, dismissProjectHookMenu, writeProjectTerm, dispatchTerminalPrompt, submissionBlockMessage, terminalConfirmationMessage, codexResumeFailure, HOOK_MENU_MESSAGE, DUMB_TERMINAL_MESSAGE };
