'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');

test('skip identical pixels before encoding and reject reused handles', {skip:process.platform!=='win32'},()=>{
  const code=`
import sys, ctypes, types
sys.path.insert(0, ${JSON.stringify(path.resolve(__dirname,'..'))})
import consolehelper as ch

def get_pid(handle, out):
    out._obj.value=101

ch.u32 = types.SimpleNamespace(IsWindow=lambda h:bool(h), GetWindowThreadProcessId=get_pid)
assert ch._window_matches(1, {"pid":101})
assert ch._window_matches(1, {})
assert not ch._window_matches(0, {"pid":101})
for action in (ch.cmd_capture_window, ch.cmd_focus_window):
    assert not action({"hwnd":1, "pid":202})["ok"]

pixels=(ctypes.c_ubyte*128)()
first=ch._window_frame(pixels,8,4,None)
tag=first["frame"]
assert first["png"] and len(tag)==24
assert ch._window_frame(pixels,4,8,tag)["frame"]!=tag
pixels[0]=1
assert ch._window_frame(pixels,8,4,tag)["frame"]!=tag
pixels[0]=0
ch._bgra_to_png=None
assert ch._window_frame(pixels,8,4,tag)=={"ok":True,"frame":tag,"unchanged":True}
print("PASS")
`;
  const result=spawnSync(process.env.CCD_PYTHON || 'python',['-I','-B','-c',code],{
    windowsHide:true,encoding:'utf8',timeout:10000,input:''
  });
  assert.equal(result.status,0,result.stderr||result.error?.message);
  assert.equal(result.stdout.trim(),'PASS');
});
