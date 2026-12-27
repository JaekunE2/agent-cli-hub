'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('console helper verifies owner and window while attached, sends UTF-16 and detects partial input',
  { skip: process.platform !== 'win32' }, () => {
    const script = `
import sys, io, contextlib
from types import SimpleNamespace
sys.stdin = io.StringIO()
import consolehelper as ch
ch.attached = lambda pid: contextlib.nullcontext(SimpleNamespace(handle=lambda name: 1))
ch.console_info = lambda: {"pids":[55, 44], "windowId":"111"}
captured = []
def write(handle, records, count, written):
    captured.extend(ord(r.Event.KeyEvent.UnicodeChar) for r in records if r.Event.KeyEvent.bKeyDown)
    written._obj.value = min(count, limit)
    return True
ch.k32 = SimpleNamespace(WriteConsoleInputW=write, CloseHandle=lambda _:None)
request = {"text":"A한😀", "pid":44, "expectedConsolePid":55, "expectedWindowId":"111"}
limit = 100
for changed in [{"expectedConsolePid":56}, {"expectedWindowId":"112"}]:
    result = ch.cmd_send({**request,**changed})
    assert result["delivery"] == "not-sent" and result["code"] == "SESSION_CHANGED"
assert not captured
assert ch.cmd_send(request)["written"] == 8
assert captured == [65, 0xd55c, 0xd83d, 0xde00], captured
for limit, expected in [(0,"not-sent"),(2,"unconfirmed")]:
    result = ch.cmd_send(request)
    assert result["code"] == "PARTIAL_INPUT" and result["delivery"] == expected
`;
    const result = spawnSync(process.env.CCD_PYTHON || 'python', ['-B','-X','utf8','-c',script],
      { encoding:'utf8', cwd:path.resolve(__dirname,'..'), windowsHide:true, timeout:10000 });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
  });
