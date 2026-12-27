'use strict';

const { assertTermSession } = require('./term-manager');
const { WorkspaceError } = require('./workspace-paths');

function changed() {
  return Object.assign(new WorkspaceError(409, 'SESSION_CHANGED',
    '대화가 바뀌었거나 원래 세션을 확인할 수 없습니다. 전송을 보류했습니다.'), { delivery: 'not-sent' });
}

function consoleScope(body, readOwner) {
  const { expectedConsolePid: owner, expectedSessionId: sid, expectedStartedAt: started, expectedWindowId: windowId } = body;
  const scoped = owner !== undefined || sid !== undefined || started !== undefined;
  const validPid = pid => Number.isSafeInteger(pid) && pid > 0 && pid < 0xffffffff;
  if (!validPid(Number(body.pid)) || (windowId !== undefined && (typeof windowId !== 'string' || !/^\d{1,20}$/.test(windowId)))) {
    throw changed();
  }
  if (scoped && (!validPid(owner) || typeof sid !== 'string' || !sid || sid.length > 128)) throw changed();

  function verify() {
    if (!scoped) return;
    const live = readOwner(owner);
    if (!live || live.pid !== owner || live.sessionId !== sid ||
        (started !== undefined && live.startedAt !== started)) throw changed();
  }
  verify();
  return {
    key: JSON.stringify([owner, sid, started, windowId]),
    target: { ...(scoped && { expectedConsolePid: owner }), ...(windowId && { expectedWindowId: windowId }) },
    verify,
  };
}

function checkWrite(result) {
  if (result?.code === 'SESSION_CHANGED') throw changed();
  if (result?.code === 'PARTIAL_INPUT') {
    throw Object.assign(new WorkspaceError(409, result.code, '터미널 입력을 확인하지 못했습니다.'),
      { delivery: result.delivery });
  }
  return result;
}

function checkBound(hub, bound) {
  for (const [term, scope] of bound) {
    try { assertTermSession(hub, term, scope.sessionId, scope); }
    catch (err) { throw new WorkspaceError(409, err.code, err.message); }
    if (term.pid !== scope.pid) throw new WorkspaceError(409, 'TERMINAL_CHANGED', '선택한 터미널이 바뀌었습니다.');
  }
}

module.exports = { consoleScope, checkWrite, checkBound };
