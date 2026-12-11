using System;
using System.Runtime.InteropServices;

public static class HubSandboxInput {
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")]
    static extern void mouse_event(uint flags, uint x, uint y, int data, IntPtr extra);
    [DllImport("user32.dll")]
    static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
    [DllImport("user32.dll")]
    static extern uint SendInput(uint count, Input[] inputs, int size);

    [StructLayout(LayoutKind.Sequential)]
    struct Input {
        public uint type;
        public InputUnion data;
    }
    [StructLayout(LayoutKind.Explicit)]
    struct InputUnion {
        [FieldOffset(0)] public Mouse mouse;
        [FieldOffset(0)] public Keyboard keyboard;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Mouse {
        public int x, y, data, flags, time;
        public IntPtr extra;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Keyboard {
        public ushort vk, scan;
        public uint flags, time;
        public IntPtr extra;
    }

    public static void Init() { SetProcessDPIAware(); }
    public static void Button(int button, bool down) {
        mouse_event((uint)(2 << (button * 2 + (down ? 0 : 1))), 0, 0, 0, IntPtr.Zero);
    }
    public static void Scroll(int delta) { mouse_event(0x800, 0, 0, delta, IntPtr.Zero); }
    static void Key(byte vk, bool up) {
        uint extended = vk >= 33 && vk <= 46 ? 1u : 0u;
        keybd_event(vk, 0, (up ? 2u : 0u) | extended, IntPtr.Zero);
    }
    public static void Press(byte vk, bool ctrl, bool alt, bool shift) {
        if (ctrl) Key(17, false);
        if (alt) Key(18, false);
        if (shift) Key(16, false);
        try { Key(vk, false); Key(vk, true); }
        finally {
            if (shift) Key(16, true);
            if (alt) Key(18, true);
            if (ctrl) Key(17, true);
        }
    }
    public static void Text(string text) {
        foreach (char ch in text) {
            if (ch == '\r') continue;
            if (ch == '\n' || ch == '\t') { Press(ch == '\n' ? (byte)13 : (byte)9, false, false, false); continue; }
            var down = new Input { type = 1, data = new InputUnion { keyboard = new Keyboard { scan = ch, flags = 4 } } };
            var up = down;
            up.data.keyboard.flags = 6;
            if (SendInput(2, new[] { down, up }, Marshal.SizeOf(typeof(Input))) != 2)
                throw new InvalidOperationException("Guest keyboard input unavailable");
        }
    }
}
