"""Console bridge: lists console windows, reads their screen, injects keystrokes.

Runs as a long-lived child of server.js. Requests/responses are JSON lines on
stdin/stdout (pipes, so they survive FreeConsole/AttachConsole).
"""
import base64
import ctypes
import ctypes.wintypes as wt
import hashlib
import json
import struct
import sys
import time
import zlib

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
# the hub waits on this for every window list: keep it ahead of CPU-heavy batch jobs (ABOVE_NORMAL)
k32.SetPriorityClass(wt.HANDLE(-1), 0x8000)  # -1 = this process
u32 = ctypes.WinDLL("user32", use_last_error=True)
g32 = ctypes.WinDLL("gdi32", use_last_error=True)
try:
    dwm = ctypes.WinDLL("dwmapi", use_last_error=True)
    dwm.DwmGetWindowAttribute.argtypes = [wt.HWND, wt.DWORD, ctypes.c_void_p, wt.DWORD]
    dwm.DwmGetWindowAttribute.restype = ctypes.c_long
except Exception:
    dwm = None
try:
    ntdll = ctypes.WinDLL("ntdll")
except Exception:
    ntdll = None
k32.OpenProcess.argtypes = [wt.DWORD, wt.BOOL, wt.DWORD]
k32.OpenProcess.restype = wt.HANDLE
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
PROCESS_COMMAND_LINE_INFO = 60


class _UNICODE_STRING(ctypes.Structure):
    _fields_ = [("Length", wt.USHORT), ("MaximumLength", wt.USHORT), ("Buffer", ctypes.c_void_p)]


AUTOMATION_CMD_TOKENS = (
    "--remote-debugging-port", "--remote-debugging-pipe", "--enable-automation",
    "--test-type=webdriver", "playwright", "puppeteer", "antigravity",
    "browser_subagent", "selenium", "chromedriver", "msedgedriver",
)
_CMDLINE_CACHE = {}


def _proc_cmdline(pid):
    now = time.monotonic()
    hit = _CMDLINE_CACHE.get(pid)
    if hit and now - hit[0] < 8.0:
        return hit[1]
    out = ""
    if ntdll is not None:
        h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if h:
            try:
                buf = (ctypes.c_byte * 8192)()
                ret = wt.ULONG(0)
                st = ntdll.NtQueryInformationProcess(h, PROCESS_COMMAND_LINE_INFO, buf, ctypes.sizeof(buf), ctypes.byref(ret))
                if st == 0:
                    us = _UNICODE_STRING.from_buffer(buf)
                    if us.Length and us.Buffer:
                        out = ctypes.wstring_at(us.Buffer, us.Length // 2)
            except Exception:
                out = ""
            finally:
                k32.CloseHandle(h)
    if len(_CMDLINE_CACHE) > 256:
        _CMDLINE_CACHE.clear()
    _CMDLINE_CACHE[pid] = (now, out)
    return out


def _is_automated_browser(pid):
    low = _proc_cmdline(pid).lower()
    if not low:
        return False
    return any(tok in low for tok in AUTOMATION_CMD_TOKENS)

GENERIC_READ, GENERIC_WRITE = 0x80000000, 0x40000000
FILE_SHARE_RW = 0x3
OPEN_EXISTING = 3
INVALID_HANDLE = wt.HANDLE(-1).value
TH32CS_SNAPPROCESS = 0x2
KEY_EVENT = 0x1
LEFT_ALT_PRESSED = 0x2
LEFT_CTRL_PRESSED = 0x8

CANDIDATES = {
    "cmd.exe", "powershell.exe", "pwsh.exe", "claude.exe", "python.exe",
    "pythonw.exe", "node.exe", "bash.exe", "wsl.exe", "ssh.exe", "conda.exe",
}


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [("dwSize", wt.DWORD), ("cntUsage", wt.DWORD),
                ("th32ProcessID", wt.DWORD), ("th32DefaultHeapID", ctypes.c_void_p),
                ("th32ModuleID", wt.DWORD), ("cntThreads", wt.DWORD),
                ("th32ParentProcessID", wt.DWORD), ("pcPriClassBase", ctypes.c_long),
                ("dwFlags", wt.DWORD), ("szExeFile", ctypes.c_wchar * 260)]


class COORD(ctypes.Structure):
    _fields_ = [("X", ctypes.c_short), ("Y", ctypes.c_short)]


class SMALL_RECT(ctypes.Structure):
    _fields_ = [("Left", ctypes.c_short), ("Top", ctypes.c_short),
                ("Right", ctypes.c_short), ("Bottom", ctypes.c_short)]


class CSBI(ctypes.Structure):
    _fields_ = [("dwSize", COORD), ("dwCursorPosition", COORD),
                ("wAttributes", wt.WORD), ("srWindow", SMALL_RECT),
                ("dwMaximumWindowSize", COORD)]


class KEY_EVENT_RECORD(ctypes.Structure):
    _fields_ = [("bKeyDown", wt.BOOL), ("wRepeatCount", wt.WORD),
                ("wVirtualKeyCode", wt.WORD), ("wVirtualScanCode", wt.WORD),
                ("UnicodeChar", ctypes.c_wchar), ("dwControlKeyState", wt.DWORD)]


class _EV(ctypes.Union):
    _fields_ = [("KeyEvent", KEY_EVENT_RECORD), ("_pad", ctypes.c_byte * 16)]


class INPUT_RECORD(ctypes.Structure):
    _fields_ = [("EventType", wt.WORD), ("Event", _EV)]


k32.CreateFileW.restype = wt.HANDLE
k32.CreateToolhelp32Snapshot.restype = wt.HANDLE
k32.GetConsoleWindow.restype = wt.HWND

# Ctrl+C sent to a console we are attached to must not kill the helper.
k32.SetConsoleCtrlHandler(None, True)


def processes():
    snap = k32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    out = {}
    e = PROCESSENTRY32W()
    e.dwSize = ctypes.sizeof(e)
    ok = k32.Process32FirstW(snap, ctypes.byref(e))
    while ok:
        out[e.th32ProcessID] = (e.szExeFile, e.th32ParentProcessID)
        ok = k32.Process32NextW(snap, ctypes.byref(e))
    k32.CloseHandle(snap)
    return out


class attached:
    """Context manager: attach to pid's console, detach on exit."""

    def __init__(self, pid):
        self.pid = pid

    def __enter__(self):
        k32.FreeConsole()
        if not k32.AttachConsole(self.pid):
            raise OSError(f"AttachConsole({self.pid}) failed: {ctypes.get_last_error()}")
        return self

    def __exit__(self, *a):
        k32.FreeConsole()

    def handle(self, name):
        h = k32.CreateFileW(name, GENERIC_READ | GENERIC_WRITE, FILE_SHARE_RW, None,
                            OPEN_EXISTING, 0, None)
        if h == INVALID_HANDLE:
            raise OSError(f"open {name} failed: {ctypes.get_last_error()}")
        return h


def console_info():
    buf = ctypes.create_unicode_buffer(512)
    k32.GetConsoleTitleW(buf, 512)
    arr = (wt.DWORD * 256)()
    n = k32.GetConsoleProcessList(arr, 256)
    hwnd = k32.GetConsoleWindow()
    return {
        "title": buf.value,
        "windowId": str(hwnd) if hwnd else None,
        "pids": sorted(arr[i] for i in range(min(n, 256))),
        "visible": bool(hwnd and u32.IsWindowVisible(hwnd)),
    }


# AttachConsole costs ~0.2 s per process on this PC; with 40 sessions open a full scan took 13-18 s
# and the dashboard's 8 s limit turned every session into "창 없음". Two shortcuts:
# - these programs (almost) never open a console of their own, so when their parent's console was
#   already read they are in it (its process list says so) — no need to attach to them;
# - a process that had no console to attach to once won't get one later: remember it.
#   Except right after start: a claude just spawned by the pty host can't be attached for a moment, and
#   remembering that forever cut its dashboard terminal off from its session (window "gone"). So a failure
#   is retried a few times with growing gaps (10 s, 30 s, 90 s) before it counts as "no console".
INHERITS = {"claude.exe", "node.exe", "python.exe", "pythonw.exe", "bash.exe", "ssh.exe", "conda.exe"}
_no_console = {}  # pid -> (exe name, failures, last failure time), cleared when the pid goes away or is reused
NO_CONSOLE_RETRIES = 3


def cmd_list(_req):
    procs = processes()
    for p in [p for p, v in _no_console.items() if procs.get(p, ("",))[0] != v[0]]:
        del _no_console[p]
    now = time.monotonic()
    def gave_up(pid):
        v = _no_console.get(pid)
        return v is not None and (v[1] > NO_CONSOLE_RETRIES or now - v[2] < 10 * 3 ** (v[1] - 1))
    seen, consoles = set(), []
    me = k32.GetCurrentProcessId()
    # parents before children, so a child's console is usually known when we reach it
    order = sorted(procs.items(), key=lambda kv: (kv[1][0].lower() in INHERITS, kv[0]))
    for pid, (name, ppid) in order:
        if name.lower() not in CANDIDATES or pid in seen or pid == me or gave_up(pid):
            continue
        if name.lower() in INHERITS and ppid in seen:
            continue  # shares its parent's console, whose process list did not include it: it has none
        try:
            with attached(pid):
                info = console_info()
        except OSError:
            v = _no_console.get(pid)
            _no_console[pid] = (name, (v[1] if v else 0) + 1, now)
            continue
        _no_console.pop(pid, None)
        info["pids"] = [p for p in info["pids"] if p != me]
        seen.update(info["pids"])
        info["procs"] = [{"pid": p, "name": procs.get(p, ("?", 0))[0],
                          "ppid": procs.get(p, ("?", 0))[1]} for p in info["pids"]]
        for p in info["procs"]:
            p["parent"] = procs.get(p["ppid"], ("", 0))[0]
        info["id"] = min(info["pids"]) if info["pids"] else pid
        consoles.append(info)
    return {"consoles": consoles}


def cmd_read(req):
    lines_wanted = int(req.get("lines", 400))
    with attached(req["pid"]) as a:
        h = a.handle("CONOUT$")
        try:
            csbi = CSBI()
            if not k32.GetConsoleScreenBufferInfo(h, ctypes.byref(csbi)):
                raise OSError(f"GetConsoleScreenBufferInfo failed: {ctypes.get_last_error()}")
            width = csbi.dwSize.X
            bottom = max(csbi.srWindow.Bottom, csbi.dwCursorPosition.Y)
            top = max(0, bottom - lines_wanted + 1)
            buf = ctypes.create_unicode_buffer(width + 1)
            read = wt.DWORD()
            lines = []
            for y in range(top, bottom + 1):
                k32.ReadConsoleOutputCharacterW(h, buf, width, COORD(0, y), ctypes.byref(read))
                lines.append(buf.value[:read.value].rstrip())
            info = console_info()
        finally:
            k32.CloseHandle(h)
    return {"lines": lines, "title": info["title"], "width": width,
            "cursor": [csbi.dwCursorPosition.X, csbi.dwCursorPosition.Y - top],
            "viewTop": csbi.srWindow.Top - top}


VK = {"enter": (0x0D, "\r"), "esc": (0x1B, "\x1b"), "tab": (0x09, "\t"),
      "backspace": (0x08, "\b"), "up": (0x26, "\0"), "down": (0x28, "\0"),
      "left": (0x25, "\0"), "right": (0x27, "\0"), "ctrl+c": (0x43, "\x03"),
      "alt+m": (0x4D, "m")}


def key_records(vk, ch, ctrl=0):
    recs = []
    for down in (True, False):
        r = INPUT_RECORD()
        r.EventType = KEY_EVENT
        ke = r.Event.KeyEvent
        ke.bKeyDown, ke.wRepeatCount, ke.wVirtualKeyCode = down, 1, vk
        ke.wVirtualScanCode = u32.MapVirtualKeyW(vk, 0)
        ke.UnicodeChar, ke.dwControlKeyState = ch, ctrl
        recs.append(r)
    return recs


def cmd_send(req):
    recs = []
    for ch in req.get("text", ""):
        if ch == "\n":
            recs += key_records(*VK["enter"])
        elif ord(ch) > 0xffff:
            # KEY_EVENT_RECORD holds one UTF-16 code unit.
            value = ord(ch) - 0x10000
            recs += key_records(0, chr(0xd800 + (value >> 10)))
            recs += key_records(0, chr(0xdc00 + (value & 0x3ff)))
        else:
            recs += key_records(0, ch)
    for key in req.get("keys", []):
        vk, ch = VK[key]
        mod = LEFT_CTRL_PRESSED if key.startswith("ctrl+") else LEFT_ALT_PRESSED if key.startswith("alt+") else 0
        recs += key_records(vk, ch, mod)
    with attached(req["pid"]) as a:
        owner = req.get("expectedConsolePid")
        window = req.get("expectedWindowId")
        if owner or window:
            info = console_info()
            if (owner and owner not in info["pids"]) or (window and window != info["windowId"]):
                return {"ok": False, "code": "SESSION_CHANGED", "delivery": "not-sent"}
        h = a.handle("CONIN$")
        try:
            arr = (INPUT_RECORD * len(recs))(*recs)
            written = wt.DWORD()
            if recs and not k32.WriteConsoleInputW(h, arr, len(recs), ctypes.byref(written)):
                raise OSError(f"WriteConsoleInputW failed: {ctypes.get_last_error()}")
            if written.value != len(recs):
                return {"ok": False, "written": written.value, "code": "PARTIAL_INPUT",
                        "delivery": "unconfirmed" if written.value else "not-sent"}
        finally:
            k32.CloseHandle(h)
    return {"written": written.value if recs else 0}


def cmd_focus(req):
    """Bring the real console window to the foreground (conhost only)."""
    with attached(req["pid"]):
        hwnd = k32.GetConsoleWindow()
    if hwnd:
        u32.ShowWindow(hwnd, 9)
        u32.SetForegroundWindow(hwnd)
    return {"ok": bool(hwnd)}


def _hub_companions(root, table):
    """Classify direct children of a managed CLI only on explicit sleep requests."""
    from pathlib import Path
    import os
    def image(pid):
        h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if not h:
            return None
        try:
            size = wt.DWORD(32768)
            buf = ctypes.create_unicode_buffer(size.value)
            if k32.QueryFullProcessImageNameW(wt.HANDLE(h), 0, buf, ctypes.byref(size)):
                return Path(buf.value)
        finally:
            k32.CloseHandle(h)
    cli = image(root)
    if not cli or cli.name.lower() != 'codex.exe' or Path.home()/'.agent-cli-hub'/'tools'/'codex' not in cli.parents:
        return set()
    try:
        import tomllib
        cfg = Path.home()/'.codex'/'config.toml'
        servers = tomllib.loads(cfg.read_text('utf-8-sig')).get('mcp_servers', {})
    except (ImportError, OSError, ValueError):
        servers = {}
    scripts = {}
    for key in ('GemLatch', 'character-studio', 'iki'):
        args = servers.get(key, {}).get('args', [])
        if len(args) == 1 and isinstance(args[0], str) and Path(args[0]).is_absolute():
            scripts[os.path.normcase(args[0])] = key
    known = set()
    bridges, tools = set(), set()
    local = Path(os.environ.get('LOCALAPPDATA', ''))
    repl = local/'Programs'/'ChatGPT-Bypass'/'resources'/'cua_node'/'bin'/'node_repl.exe'
    for pid, (name, parent) in table.items():
        if parent != root:
            continue
        if name.lower() == 'codex-code-mode-host.exe' and image(pid) == cli.with_name('codex-code-mode-host.exe'):
            known.add(pid)
        if name.lower() == 'node_repl.exe' and image(pid) == repl.resolve():
            _CMDLINE_CACHE.pop(pid, None)
            if _proc_cmdline(pid).strip() == f'"{repl}" --require-browser-access':
                tools.add(pid)
        if name.lower() != 'node.exe':
            continue
        node = image(pid)
        if not node or node != Path(os.environ.get('ProgramFiles',''))/'nodejs'/'node.exe':
            continue
        _CMDLINE_CACHE.pop(pid, None)
        cmd = os.path.normcase(_proc_cmdline(pid).strip())
        prefix = '"' + os.path.normcase(str(node)) + '" '
        script = scripts.get(cmd[len(prefix):].strip().strip('"')) if cmd.startswith(prefix) else None
        if script:
            known.add(pid)
            if script == 'GemLatch':
                bridges.add(pid)
    for pid, (name, parent) in table.items():
        if parent not in bridges or name.lower() != 'gemlatch.exe':
            continue
        exe = image(pid)
        if not exe or exe.parent.parent != local/'GemLatch-Web-Sample'/'bin':
            continue
        _CMDLINE_CACHE.pop(pid, None)
        args = _proc_cmdline(pid).strip()
        if args.startswith(f'{exe} --host 127.0.0.1 --port ') and all(
                flag in args for flag in (' --root ', ' --key-file ', ' --allowlist ')):
            tools.add(pid)
    if tools:
        before = cmd_term_cpu({'pids': tools})['samples']
        time.sleep(0.15)
        after = cmd_term_cpu({'pids': tools})['samples']
        known.update(pid for pid in tools if pid in before and before[pid] == after.get(pid))
    return known


def cmd_term_cpu(req):
    result = {}
    for pid in req.get("pids", []):
        handle = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not handle:
            continue
        h = wt.HANDLE(handle)
        try:
            times = [ctypes.c_ulonglong() for _ in range(4)]
            if k32.GetProcessTimes(h, *(ctypes.byref(t) for t in times)):
                result[pid] = [str(times[0].value), times[2].value + times[3].value]
        finally:
            k32.CloseHandle(h)
    return {"samples": result, "at": time.monotonic()}


def cmd_procs(_req):
    table = processes()
    root = _req.get('sleepRoot')
    if root and root in table:
        # Windows retains the original parent PID even after that PID is recycled.
        children = {}
        for pid, (_, parent) in table.items():
            children.setdefault(parent, []).append(pid)
        tree = {root}
        todo = [root]
        while todo:
            for pid in children.get(todo.pop(), ()):
                if pid not in tree:
                    tree.add(pid)
                    todo.append(pid)
        times = cmd_term_cpu({"pids": tree})["samples"]
        for pid in tree - {root}:
            name, parent = table[pid]
            if pid in times and parent in times and int(times[pid][0]) < int(times[parent][0]):
                table[pid] = (name, 0)
    known = _hub_companions(root, table) if root and root in table else set()
    return {"procs": [[pid, name, ppid] + ([True] if pid in known else [])
                      for pid, (name, ppid) in table.items()]}


BROWSER_EXES = {"chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "chromium.exe", "opera.exe", "chrome-headless-shell.exe"}
CLI_APP_EXES = {
    "electron.exe", "python.exe", "pythonw.exe", "node.exe", "wt.exe", "windowsterminal.exe",
    "code.exe", "cursor.exe", "antigravity.exe", "java.exe", "javaw.exe", "dotnet.exe",
    "pwsh.exe", "powershell.exe", "cmd.exe", "msedgewebview2.exe",
}
PROTECTED_WINDOW_EXES = {"chatgpt.exe", "codex.exe", "electron.exe", "msedgewebview2.exe",
                         "conhost.exe", "openconsole.exe", "wt.exe", "windowsterminal.exe", "agent-cli-hub.exe"}
WM_CLOSE = 0x0010
SKIP_WINDOW_CLASSES = {"Progman", "WorkerW", "Shell_TrayWnd", "Windows.UI.Core.CoreWindow", "Shell_SecondaryTrayWnd"}
GWL_EXSTYLE = -20
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
DWMWA_CLOAKED = 14
PW_RENDERFULLCONTENT = 2
SRCCOPY = 0x00CC0020
HALFTONE = 4
DIB_RGB_COLORS = 0


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wt.DWORD), ("biWidth", wt.LONG), ("biHeight", wt.LONG),
        ("biPlanes", wt.WORD), ("biBitCount", wt.WORD), ("biCompression", wt.DWORD),
        ("biSizeImage", wt.DWORD), ("biXPelsPerMeter", wt.LONG), ("biYPelsPerMeter", wt.LONG),
        ("biClrUsed", wt.DWORD), ("biClrImportant", wt.DWORD),
    ]


class BITMAPINFO(ctypes.Structure):
    _fields_ = [("bmiHeader", BITMAPINFOHEADER), ("bmiColors", wt.DWORD * 3)]


_WNDENUMPROC = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
u32.EnumWindows.argtypes = [_WNDENUMPROC, wt.LPARAM]
u32.EnumWindows.restype = wt.BOOL
u32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
u32.GetWindowThreadProcessId.restype = wt.DWORD
u32.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
u32.PostMessageW.restype = wt.BOOL
u32.GetWindowTextLengthW.argtypes = [wt.HWND]
u32.GetWindowTextW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
u32.GetClassNameW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
u32.IsWindowVisible.argtypes = [wt.HWND]
u32.IsWindowVisible.restype = wt.BOOL
u32.IsIconic.argtypes = [wt.HWND]
u32.IsIconic.restype = wt.BOOL
u32.IsWindow.argtypes = [wt.HWND]
u32.IsWindow.restype = wt.BOOL
u32.GetWindowLongW.argtypes = [wt.HWND, ctypes.c_int]
u32.GetWindowLongW.restype = ctypes.c_long
u32.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
u32.GetWindowRect.restype = wt.BOOL
u32.PrintWindow.argtypes = [wt.HWND, wt.HDC, wt.UINT]
u32.PrintWindow.restype = wt.BOOL
u32.GetDC.argtypes = [wt.HWND]
u32.GetDC.restype = wt.HDC
u32.ReleaseDC.argtypes = [wt.HWND, wt.HDC]
g32.CreateCompatibleDC.argtypes = [wt.HDC]
g32.CreateCompatibleDC.restype = wt.HDC
g32.CreateCompatibleBitmap.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int]
g32.CreateCompatibleBitmap.restype = wt.HBITMAP
g32.SelectObject.argtypes = [wt.HDC, wt.HGDIOBJ]
g32.SelectObject.restype = wt.HGDIOBJ
g32.DeleteObject.argtypes = [wt.HGDIOBJ]
g32.DeleteDC.argtypes = [wt.HDC]
g32.SetStretchBltMode.argtypes = [wt.HDC, ctypes.c_int]
g32.StretchBlt.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                          wt.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wt.DWORD]
g32.StretchBlt.restype = wt.BOOL
g32.GetDIBits.argtypes = [wt.HDC, wt.HBITMAP, wt.UINT, wt.UINT, ctypes.c_void_p, ctypes.POINTER(BITMAPINFO), wt.UINT]
g32.GetDIBits.restype = ctypes.c_int


def _descendant_pids(procs, root_pids):
    children = {}
    for pid, (_name, ppid) in procs.items():
        children.setdefault(ppid, []).append(pid)
    seen = set()
    queue = [int(p) for p in root_pids if p]
    while queue:
        cur = queue.pop(0)
        if cur in seen:
            continue
        seen.add(cur)
        for ch in children.get(cur, ()):
            if ch not in seen:
                queue.append(ch)
    return seen


def _bgra_to_png(bgra_bytes, w, h):
    stride = w * 4
    rows = []
    for y in range(h):
        row = bgra_bytes[y * stride:(y + 1) * stride]
        rgb = bytearray(1 + w * 3)
        rgb[1::3] = row[2::4]
        rgb[2::3] = row[1::4]
        rgb[3::3] = row[0::4]
        rows.append(bytes(rgb))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 5)) + chunk(b"IEND", b"")


def _is_cloaked(hwnd):
    if dwm is None:
        return False
    cloaked = wt.DWORD(0)
    try:
        hr = dwm.DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, ctypes.byref(cloaked), ctypes.sizeof(cloaked))
        return hr == 0 and cloaked.value != 0
    except Exception:
        return False


def cmd_list_windows(req):
    """List windows controlled by the session (or all visible desktop windows when all=True)."""
    procs = processes()
    if "term_pids" in req:
        term_roots = list(req.get("term_pids") or [])
    else:
        term_roots = list(req.get("pids") or [])
    if req.get("pid"):
        term_roots.append(req["pid"])
    hub_roots = list(req.get("pids") or []) + term_roots
    term_desc = _descendant_pids(procs, term_roots)
    hub_desc = _descendant_pids(procs, hub_roots)
    include_all = bool(req.get("all"))
    include_browsers = bool(req.get("include_browsers"))
    linked_only = bool(req.get("linked_only"))
    found = []

    def enum_cb(hwnd, _lp):
        if not u32.IsWindowVisible(hwnd):
            return True
        if _is_cloaked(hwnd):
            return True
        cls_buf = ctypes.create_unicode_buffer(128)
        u32.GetClassNameW(hwnd, cls_buf, 128)
        if cls_buf.value in SKIP_WINDOW_CLASSES:
            return True
        ex_style = u32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        if (ex_style & WS_EX_TOOLWINDOW) and not (ex_style & WS_EX_APPWINDOW):
            return True
        tlen = u32.GetWindowTextLengthW(hwnd)
        if tlen <= 0:
            return True
        tbuf = ctypes.create_unicode_buffer(min(tlen + 1, 512))
        u32.GetWindowTextW(hwnd, tbuf, len(tbuf))
        title = tbuf.value.strip()
        if not title or title.startswith("Agent CLI Hub"):
            return True
        pid = wt.DWORD()
        u32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        pid_val = int(pid.value)
        exe = procs.get(pid_val, ("", 0))[0]
        exe_low = exe.lower()
        linked = pid_val in term_desc
        if linked_only and not linked:
            return True
        hub_child = (not linked) and (pid_val in hub_desc)
        is_browser = exe_low in BROWSER_EXES
        controlled = linked or (is_browser and _is_automated_browser(pid_val))
        is_cli_app = exe_low in CLI_APP_EXES or cls_buf.value == "ConsoleWindowClass"
        if not (include_all or linked or controlled or (include_browsers and is_browser)):
            return True
        rect = wt.RECT()
        u32.GetWindowRect(hwnd, ctypes.byref(rect))
        w = int(rect.right - rect.left)
        h = int(rect.bottom - rect.top)
        minimized = bool(u32.IsIconic(hwnd))
        if not minimized and (w < 120 or h < 80):
            return True
        found.append({
            "hwnd": int(hwnd),
            "pid": pid_val,
            "exe": exe or "app",
            "title": title[:160],
            "linked": linked,
            "closable": linked and bool(exe) and exe_low not in PROTECTED_WINDOW_EXES
                        and not any(name in title.lower() for name in ("chatgpt", "codex")),
            "controlled": controlled,
            "hubChild": hub_child,
            "browser": is_browser,
            "cliApp": is_cli_app,
            "minimized": minimized,
            "rect": {"left": int(rect.left), "top": int(rect.top), "width": max(0, w), "height": max(0, h)},
        })
        return True

    cb = _WNDENUMPROC(enum_cb)
    u32.EnumWindows(cb, 0)
    found.sort(key=lambda x: (not x["linked"], not x["controlled"], not x["hubChild"], x["minimized"], not x["browser"], not x["cliApp"], x["title"].lower()))
    return {"windows": found[:60]}


def _window_frame(buf, width, height, previous):
    # Check the scaled pixels before PNG encoding and transport. Keep no screenshots.
    digest = hashlib.sha256(struct.pack(">II", width, height))
    digest.update(buf)
    frame = digest.hexdigest()[:24]
    if previous == frame:
        return {"ok": True, "frame": frame, "unchanged": True}
    png = _bgra_to_png(bytes(buf), width, height)
    return {"ok": True, "frame": frame, "width": width, "height": height,
            "png": base64.b64encode(png).decode("ascii")}


def _window_matches(hwnd, req):
    if not u32.IsWindow(hwnd):
        return False
    if "pid" not in req:
        return True
    pid = wt.DWORD()
    u32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return pid.value != 0 and pid.value == int(req["pid"])


def cmd_capture_window(req):
    """Capture a visible non-minimized window via PrintWindow and return base64 PNG."""
    hwnd = wt.HWND(int(req["hwnd"]))
    if not _window_matches(hwnd, req):
        return {"ok": False, "error": "창을 찾을 수 없습니다 (닫혔을 수 있음)."}
    if u32.IsIconic(hwnd):
        return {"ok": False, "minimized": True, "error": "창이 최소화되어 있어 미리보기를 캡처할 수 없습니다."}
    rect = wt.RECT()
    if not u32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return {"ok": False, "error": "창 좌표를 읽을 수 없습니다."}
    src_w = int(rect.right - rect.left)
    src_h = int(rect.bottom - rect.top)
    if src_w <= 0 or src_h <= 0:
        return {"ok": False, "error": "창 크기가 올바르지 않습니다."}

    max_w = max(240, min(1440, int(req.get("max_width") or 900)))
    dst_w = min(src_w, max_w)
    dst_h = max(1, round(src_h * (dst_w / src_w)))

    scr_dc = u32.GetDC(None)
    src_dc = g32.CreateCompatibleDC(scr_dc)
    src_bmp = g32.CreateCompatibleBitmap(scr_dc, src_w, src_h)
    old_src = g32.SelectObject(src_dc, src_bmp)
    dst_dc = None
    dst_bmp = None
    old_dst = None
    try:
        ok = u32.PrintWindow(hwnd, src_dc, PW_RENDERFULLCONTENT)
        if not ok:
            ok = u32.PrintWindow(hwnd, src_dc, 0)
        if not ok or not _window_matches(hwnd, req):
            return {"ok": False, "error": "창 내용을 캡처하지 못했습니다."}
        if dst_w != src_w or dst_h != src_h:
            dst_dc = g32.CreateCompatibleDC(scr_dc)
            dst_bmp = g32.CreateCompatibleBitmap(scr_dc, dst_w, dst_h)
            old_dst = g32.SelectObject(dst_dc, dst_bmp)
            g32.SetStretchBltMode(dst_dc, HALFTONE)
            g32.StretchBlt(dst_dc, 0, 0, dst_w, dst_h, src_dc, 0, 0, src_w, src_h, SRCCOPY)
            read_dc, read_bmp = dst_dc, dst_bmp
        else:
            read_dc, read_bmp = src_dc, src_bmp

        bmi = BITMAPINFO()
        bmi.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
        bmi.bmiHeader.biWidth = dst_w
        bmi.bmiHeader.biHeight = -dst_h
        bmi.bmiHeader.biPlanes = 1
        bmi.bmiHeader.biBitCount = 32
        bmi.bmiHeader.biCompression = 0
        buf = (ctypes.c_ubyte * (dst_w * dst_h * 4))()
        got = g32.GetDIBits(read_dc, read_bmp, 0, dst_h, buf, ctypes.byref(bmi), DIB_RGB_COLORS)
        if not got:
            return {"ok": False, "error": "창 비트맵을 읽지 못했습니다."}
        return _window_frame(buf, dst_w, dst_h, req.get("previous"))
    finally:
        if old_dst:
            g32.SelectObject(dst_dc, old_dst)
        if dst_bmp:
            g32.DeleteObject(dst_bmp)
        if dst_dc:
            g32.DeleteDC(dst_dc)
        g32.SelectObject(src_dc, old_src)
        g32.DeleteObject(src_bmp)
        g32.DeleteDC(src_dc)
        u32.ReleaseDC(None, scr_dc)


def cmd_focus_window(req):
    """Restore (if minimized) and focus any desktop GUI window by HWND."""
    hwnd = wt.HWND(int(req["hwnd"]))
    if not _window_matches(hwnd, req):
        return {"ok": False, "error": "창을 찾을 수 없습니다."}
    u32.ShowWindow(hwnd, 9 if u32.IsIconic(hwnd) else 5)
    u32.SetForegroundWindow(hwnd)
    return {"ok": True}


def cmd_close_window(req):
    expected_pid, hwnd = int(req["pid"]), int(req["hwnd"])
    windows = cmd_list_windows({"term_pids": req.get("term_pids", []), "linked_only": True})["windows"]
    target = next((w for w in windows if w["hwnd"] == hwnd and w["pid"] == expected_pid), None)
    if not target or not target["closable"]:
        return {"ok": False, "error": "이 세션에서 종료할 수 있는 창을 찾지 못했습니다."}
    command = _proc_cmdline(expected_pid).lower()
    if not command or any(marker in command for marker in ("openai.codex", "openai.chatgpt", "chatgpt.exe", "codex.exe")):
        return {"ok": False, "error": "이 창의 종료 대상 프로세스를 확인할 수 없습니다."}
    pid = wt.DWORD()
    u32.GetWindowThreadProcessId(wt.HWND(hwnd), ctypes.byref(pid))
    if pid.value != expected_pid or not u32.PostMessageW(wt.HWND(hwnd), WM_CLOSE, 0, 0):
        return {"ok": False, "error": "창에 종료 요청을 전달하지 못했습니다."}
    return {"ok": True}


HANDLERS = {
    "list": cmd_list,
    "read": cmd_read,
    "send": cmd_send,
    "focus": cmd_focus,
    "procs": cmd_procs,
    "term-cpu": cmd_term_cpu,
    "list_windows": cmd_list_windows,
    "capture_window": cmd_capture_window,
    "focus_window": cmd_focus_window,
    "close_window": cmd_close_window,
}

for line in sys.stdin:
    try:
        req = json.loads(line)
        res = HANDLERS[req["op"]](req)
        res["ok"] = res.get("ok", True)
    except Exception as ex:  # report, keep serving
        req = req if isinstance(req, dict) else {}
        res = {"ok": False, "error": str(ex)}
    res["rid"] = req.get("rid")
    sys.stdout.write(json.dumps(res, ensure_ascii=False) + "\n")
    sys.stdout.flush()
