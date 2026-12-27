'use strict';

const DRAFT = 'CLI 입력창에 제출되지 않은 다른 내용이 있습니다. 터미널에서 내용을 확인하세요.';
const UNCONFIRMED = '작업 지시를 제출했지만 CLI가 실행을 시작했다는 신호가 없습니다.';
const PASTE = /^\[+pasted (?:content|text) (\d+) chars?\]+$/i;
const PASTE_MARKER = /^\[+pasted (?:content|text) \d+ chars?\]+/i;
function isImagePath(text) {
  const path = /^"([^"\r\n]+)"$/.exec(text)?.[1] ?? text;
  if (path === text && /[\s"]/.test(path)) return false;
  return !!path && /^(?:[A-Z]:[\\/]|\/|\\\\)/i.test(path) && /\.(?:png|jpe?g|webp|gif|bmp)$/i.test(path);
}
const unwrap = (text) => text.trim().replace(/ *\n[ \t]*/g, ' ');

const FOOTER_LINE_RE = /^\s*(?:[─━╰└]{3,}|[^\n]+ · (?:[A-Z]:[\\/]|~|\/)[^\n]*|← for agents\s*·\s*\? for shortcuts|\? for shortcuts|esc to (?:interrupt|cancel)|alt\s*\+\s*m\s*(?:to\s*)?send|tab to (?:queue|steer)|⚠\s+\d+\s+warnings?\s*·\s*f2 to view)(?:[ \t]+(?:⚠\s+\d+\s+warnings?\s*·\s*f2 to view|\? for shortcuts|[^\n]+ · (?:[A-Z]:[\\/]|~|\/)[^\n]*))*\s*$/i;
const CODEX_STATUS_ROW = /^\s*(?:tab to (?:queue|steer)(?: (?:a )?message)?(?:\s+Goal (?:achieved|active|paused)(?: \([^)]*\))?)?|← for agents\b.*|Goal (?:achieved|active|paused)(?: \([^)]*\))?(?:\s*·\s*⚠\s+\d+\s+warnings?\s*·\s*f2 to view)?|⚠\s+\d+\s+warnings?\s*·\s*f2 to view)\s*$/i;

const isPromptLine = line => /^\s*[›»❯>](?:\s|$)/.test(line);

// ConPTY can retain a complete Codex turn and footer but omit the next composer.
function staleCodexMessage(lines, start = lines.findLastIndex(isPromptLine)) {
  if (start < 0 || !/^\s*[›»]/.test(lines[start])) return '';
  const end = lines.findLastIndex((line, i) => i > start && /^\s*▸\s*Worked for\s+\d+.*[•·]/i.test(line));
  if (end < 0 || lines[end - 1].trim() || !lines.slice(end + 1).some(line => /^\s*•\s+\S/.test(line))) return '';
  if (!FOOTER_LINE_RE.test(lines.at(-1)) && !CODEX_STATUS_ROW.test(lines.at(-1))) return '';
  return '이전 답변만 보이고 새 CLI 입력창을 확인하지 못했습니다. 터미널에서 입력창을 확인한 뒤 다시 보내세요.';
}

function composerText(screen, cursorLine) {
  const lines = screen.trimEnd().split('\n');
  const start = lines.findLastIndex(isPromptLine);
  if (start < 0 || staleCodexMessage(lines, start)) return null;
  // A truncated PTY snapshot can preserve the placeholder but lose its prompt marker.
  if (cursorLine > start && isPlaceholder(lines[cursorLine]) && !lines[cursorLine - 1]?.trim()) return null;
  let footer = lines.length;
  // At narrow widths Codex can put the path separator on the row after the drive letter.
  if (CODEX_STATUS_ROW.test(lines.at(-1))) {
    const wrappedDrive = lines.findLastIndex((line, i) => i > start + 1 && i < lines.length - 2
      && !lines[i - 1].trim() && / · [A-Z]:\s*$/i.test(line) && /^\s*[\\/]/.test(lines[i + 1]));
    if (wrappedDrive !== -1) footer = wrappedDrive;
    else if (lines.length > start + 2 && !lines.at(-2).trim()
      && (isPlaceholder(lines[start].replace(/^\s*[›»]\s*/, '')) || /^\s*[›»]\s*\[+pasted /i.test(lines[start]))) {
      footer = lines.length - 1;
    }
  }
  const draft = lines.slice(start, footer).join('\n').replace(/^[ \t]*[›»❯>][ \t]*/, '').split(
    /\n\s*(?:[─━╰└]{3,}|[^\n]+ · (?:[A-Z]:[\\/]|~|\/)|← for agents\s*·\s*\? for shortcuts|\? for shortcuts|esc to (?:interrupt|cancel)|alt\s*\+\s*m\s*(?:to\s*)?send|tab to (?:queue|steer))/i, 1
  )[0].replace(/[ \t]{2,}(?:⚠\s+\d+\s+warnings?\s*·\s*f2 to view|\? for shortcuts)[ \t]*$/gim, '');
  const draftLines = draft.split('\n').length;
  if (Number.isFinite(cursorLine)) {
    const trailing = lines.slice(start + draftLines, footer).filter((l) => l.trim().length > 0);
    const onlyFooterBelow = trailing.every((l) => FOOTER_LINE_RE.test(l) || CODEX_STATUS_ROW.test(l));
    // Reject stale › prompts in scrollback when non-footer UI (menus/dialogs) sits below or cursor is outside a non-bottom prompt.
    if (!onlyFooterBelow && (cursorLine < start || cursorLine >= start + draftLines)) return null;
    // Even at the bottom composer, reject if cursor moved far above the prompt into an overlay/menu.
    if (cursorLine < start - 1 && !isPlaceholder(draft)) return null;
  }
  return draft.trimEnd();
}

const hasCodexPasteDraft = (screen, cursorLine) => PASTE_MARKER.test(composerText(screen, cursorLine)?.trimStart() || '');

const isPlaceholder = (text) => {
  const value = (text || '').trim();
  if (/^(?:Ask Codex to do anything|Ask anything|Type (?:your|a) message|Message Claude|Try\s+"[^"\n]+")(?:[.…]+)?$/i.test(value)) return true;
  const agyHints = ['Plan mode: research & plan only (shift+tab to cycle)', 'Auto mode: edits & safe commands auto-approved (shift+tab to cycle)'];
  const truncated = /(?:\.\.\.|…)$/.test(value);
  const prefix = value.replace(/(?:\.\.\.|…)$/, '');
  return agyHints.some(hint => value === hint || (truncated && prefix.length >= 12 && hint.startsWith(prefix)));
};

async function submitPrompt({ text, read, write, guard, waitFor, sleep, delay = 350,
  started, confirmed, paste = text, explicitDraft = false, clearDraft = false, queueKey, pasteMarker, flushQueue, previousDraft, onDraft, resend = false, nativeSlash = false, repeatSubmit = true, recoverInput }) {
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw new Error('CLI 메시지에 제어 문자를 보낼 수 없습니다.');
  const expected = unwrap(text);
  const matched = (draft) => draft != null && unwrap(draft) === expected;
  const compact = (value) => value.replace(/[\s\u00b7]/g, '');
  const stripSmart = (value) => String(value || '').replace(/\s+\[Hub SMART [a-f0-9]{24}\][\s\S]*$/i, '');
  const expectedCompact = compact(text);
  const expectedBaseCompact = compact(stripSmart(text));
  const renderedMatch = (draft) => matched(draft) || (!!draft && !PASTE_MARKER.test(draft.trimStart())
    && compact(draft) === expectedCompact);
  const sameOwnSmartDraft = (draft) => !!draft && !PASTE_MARKER.test(draft.trimStart())
    && /\[Hub SMART [a-f0-9]{24}\]/i.test(draft)
    && !!expectedBaseCompact && compact(stripSmart(draft)) === expectedBaseCompact;
  const wrappedRetry = (draft) => resend && (pasteMarker === 'codex' || pasteMarker === 'agy') && draft?.includes('\n')
    && new RegExp('^' + draft.split(/\n/).map((line) => line.trim()).filter(Boolean)
      .map((line) => line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(' *') + '$').test(expected);
  const tail = expectedCompact.slice(-64);
  let pasted = false;
  const visibleTail = (draft) => {
    const visible = compact(draft || '');
    if (!visible || PASTE_MARKER.test(draft?.trimStart() || '')) return false;
    if (expectedCompact.length <= visible.length) return false;
    if (visible.length >= (pasted ? 16 : 48) && expectedCompact.endsWith(visible)) return true;
    if (!pasted || pasteMarker !== 'agy' || visible.length < 48) return false;
    const core = visible.replace(/(?:\.\.\.|…)+$/, '');
    const tailAnchor = expectedCompact.slice(-24);
    if (tailAnchor.length >= 16 && core.includes(tailAnchor)) return true;
    return expectedCompact.length >= 240 && core.length >= 120
      && (expectedCompact.includes(core)
        || (expectedCompact.includes(core.slice(0, 32)) && expectedCompact.includes(core.slice(-32))));
  };
  const freshPaste = (draft) => {
    const shown = draft?.trimStart() || '';
    if (pasteMarker === 'claude') {
      // Claude Code shows "[Pasted text #1 +4 lines]" for a multi-line paste and just "[Pasted text #1]"
      // for a long single-line one; the bare badge used to time out, leaving the prompt unsent
      const m = /^\[pasted text #\d+(?: \+(\d+) lines?)?\]$/i.exec(shown);
      if (!m) return false;
      const newlines = text.split('\n').length - 1;
      return m[1] === undefined ? newlines === 0 : Number(m[1]) === newlines;
    }
    if (pasteMarker === 'agy' && /^\[pasted(?:\s+(?:content|text))?(?:\s+#?\d+)?(?:\s+\+?\d+\s*(?:lines?|chars?))?\]$/i.test(shown)) {
      return true;
    }
    if (pasteMarker !== 'codex') return false;
    // Codex replaces a single image path with a badge. It carries no file identity,
    // so only trust the transition after our own paste into an empty composer.
    if (pasted && shown === '[Image #1]' && isImagePath(text)) return true;
    const matchBadge = (line) => {
      const m = PASTE.exec(line.trim());
      if (!m) return false;
      const count = Number(m[1]);
      if (count === text.length || count === Array.from(text).length) return true;
      const lineDiff = Math.max(32, (text.match(/\n/g) || []).length * 2 + 8);
      return pasted && (Math.abs(count - text.length) <= lineDiff || Math.abs(count - Array.from(text).length) <= lineDiff);
    };
    if (matchBadge(shown)) return true;
    return pasted && clearDraft && shown.split('\n').some(matchBadge);
  };
  const current = async () => {
    const view = await read();
    await guard(view);
    return { ...view, draft: composerText(view.screen, view.cursorLine) };
  };
  let view = await current();
  const hasComposer = async () => {
    view = await current();
    return view.draft != null;
  };
  if (view.draft == null) {
    const stale = recoverInput && staleCodexMessage(view.screen.trimEnd().split('\n'));
    if (stale || !await waitFor(hasComposer, recoverInput ? 2500 : 5000, 150)) {
      if (await recoverInput?.() || stale) await waitFor(hasComposer, 2500, 150);
    }
  }
  let draft = view.draft;
  const alreadyPresent = matched(draft) || (resend && renderedMatch(draft)) || wrappedRetry(draft) || (!!draft && draft === previousDraft)
    || (explicitDraft && draft && (freshPaste(draft) || (!PASTE_MARKER.test(draft.trimStart()) && expected.endsWith(unwrap(draft)))));
  if (!alreadyPresent) {
    if (draft && !isPlaceholder(draft)) {
      if (pasteMarker === 'codex' && /^\[Image #\d+\]$/i.test(draft)) {
        throw new Error('Codex 입력창에 미제출 이미지가 있습니다. 터미널에서 확인 후 Enter로 제출하거나 첨부를 제거한 뒤 다시 보내세요.');
      }
      if ((clearDraft || sameOwnSmartDraft(draft)) && !explicitDraft) {
        await write('\x05\x15');
        let cleared = await waitFor(async () => {
          view = await current();
          return !view.draft || isPlaceholder(view.draft);
        }, 1200, 120);
        if (!cleared) {
          await write('\x01\x0b');
          cleared = await waitFor(async () => {
            view = await current();
            return !view.draft || isPlaceholder(view.draft);
          }, 900, 120);
        }
        if (!cleared && !view.busy && pasteMarker !== 'codex') {
          await write('\x03');
          cleared = await waitFor(async () => {
            view = await current();
            return !view.draft || isPlaceholder(view.draft);
          }, 900, 120);
        }
        draft = view.draft;
      }
      if (draft && !isPlaceholder(draft)) throw new Error(DRAFT);
    }
    if (explicitDraft) throw new Error('CLI 입력창에서 전송한 내용을 확인하지 못했습니다.');
    if (draft == null) throw new Error(staleCodexMessage(view.screen.trimEnd().split('\n')) || 'CLI 입력창을 확인하지 못했습니다.');
    await write(paste);
    pasted = true;
    const hasPaste = async () => {
      view = await current();
      return view.draft !== draft && (renderedMatch(view.draft) || freshPaste(view.draft) || visibleTail(view.draft));
    };
    const short = !nativeSlash && text.length <= 4096 && !/[\r\n]/.test(text);
    let hasConfirmedPaste = await waitFor(hasPaste, recoverInput ? 2500 : 10000, short ? 75 : 150);
    if (!hasConfirmedPaste && recoverInput) {
      // A startup redraw cannot verify text written afterwards. Never paste it twice.
      await recoverInput(true);
      hasConfirmedPaste = await waitFor(hasPaste, 7500, 150);
    }
    if (!hasConfirmedPaste) {
      try {
        require('fs').appendFileSync(require('path').join(__dirname, 'server.log'),
          `[${new Date().toISOString()}] [submitPrompt:hasPaste-timeout] cli=${pasteMarker} textLen=${text.length} draftLen=${draft?.length} lastDraftLen=${view?.draft?.length} cursorLine=${view?.cursorLine}\n`);
      } catch {}
      throw new Error('CLI 입력창에서 전송한 내용을 확인하지 못했습니다.');
    }
    draft = view.draft;
    onDraft?.(draft);
    // Only accelerate a full literal match. Badges, wraps and partial echoes
    // still need the original settling period. Recheck the draft below.
    const exact = short && draft === text && !PASTE_MARKER.test(draft);
    await sleep(exact ? Math.min(delay, 75) : paste !== text ? Math.max(delay, 450) : delay);
  }
  const sameDraft = (next) => next === draft || (pasted && (renderedMatch(next) || freshPaste(next) || visibleTail(next)));
  const seesSameDraft = async () => {
    view = await current();
    return sameDraft(view.draft);
  };
  view = await current();
  if (!sameDraft(view.draft) && !await waitFor(seesSameDraft, 1500, 150)
    && (view.draft == null || !view.draft || isPlaceholder(view.draft)) && await recoverInput?.(true)) {
    await waitFor(seesSameDraft, 2500, 150);
  }
  if (!sameDraft(view.draft)) {
    if (view.draft && !isPlaceholder(view.draft)) throw new Error(DRAFT);
    try {
      require('fs').appendFileSync(require('path').join(__dirname, 'server.log'),
        `[${new Date().toISOString()}] [submitPrompt:sameDraft-fail] cli=${pasteMarker} textLen=${text.length} pasted=${pasted} draftLen=${draft?.length} viewDraftLen=${view?.draft?.length} cursorLine=${view?.cursorLine}\n`);
    } catch {}
    throw new Error('CLI 입력창에서 전송한 내용을 확인하지 못했습니다.');
  }
  onDraft?.(view.draft);
  if (nativeSlash) {
    // A command can open an interactive menu, so a second Enter could choose an option.
    const before = view.screen;
    const since = Date.now();
    await write('\r');
    const accepted = await waitFor(async () => {
      const next = await read();
      return (next.screen !== before && !sameDraft(composerText(next.screen, next.cursorLine))) || await confirmed?.(since);
    }, 2500, 150);
    if (!accepted) throw new Error(UNCONFIRMED);
    return;
  }
  let baseline = view;
  const since = Date.now();
  const key = queueKey?.(view) || '\r';
  const image = pasteMarker === 'codex' && view.draft === '[Image #1]' && isImagePath(text);
  const accepted = async () => {
    if (await confirmed?.(since)) return true;
    view = await current();
    if (sameDraft(view.draft)) return false;
    if (image && require('./codex-queued-prompt')(view.screen, baseline.screen, baseline.draft)) return true;
    return key !== '\r' || await flushQueue?.(view, baseline, write) || await started(view, baseline, since);
  };
  await write(key);
  if (await waitFor(accepted, pasteMarker === 'agy' ? 1800 : 2500, 150)) return;
  if (await accepted()) return;
  if (repeatSubmit && !image && key === '\r' && sameDraft(view.draft)) {
    baseline = view;
    await write('\r');
    if (clearDraft) {
      if (await waitFor(accepted, 3500, 150)) return;
      if (sameDraft(view.draft)) {
        baseline = view;
        await write('\r');
      }
    }
  }
  if (!await waitFor(accepted, 8000, 150)) {
    if (sameDraft(view.draft)) onDraft?.(view.draft);
    throw new Error(UNCONFIRMED);
  }
}

module.exports = { DRAFT, staleCodexMessage, composerText, hasCodexPasteDraft, isPlaceholder, submitPrompt };
