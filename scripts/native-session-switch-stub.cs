using System;
using System.IO;
using System.Threading;

class SessionSwitchStub {
    static int Main(string[] args) {
        if (Path.GetFileName(Environment.GetCommandLineArgs()[0]) == "codex.exe") {
            Console.OutputEncoding = new System.Text.UTF8Encoding(false);
            using (var timeout = new Timer(_ => Environment.Exit(0), null, 8500, Timeout.Infinite)) {
                Console.Write("\u203a\r\nGPT-5 low \u00b7 full access\r\n75% left \u00b7 ? for shortcuts");
                string command = Console.ReadLine();
                File.AppendAllText("inline.log", command + "\n");
                if (command != "/model gpt-6.3-astra --reasoning=max --speed=fast") return 2;
                Console.Write("\r\n\u203a Improve documentation\r\nGPT-6.3-Astra max fast \u00b7 full access\r\n75% left \u00b7 ? for shortcuts");
                Thread.Sleep(3200);
                return 0;
            }
        }
        string account = Environment.GetEnvironmentVariable("CLAUDE_CODE_OAUTH_TOKEN") == "mock-profile-secret"
            ? "alternate" : "default";
        File.AppendAllText("switch.log", account + "\n");
        File.AppendAllText("model.log", String.Join(" ", args) + "\n");
        Console.Write("> ");
        var timer = new Timer(_ => Environment.Exit(0), null, 6200, Timeout.Infinite);
        string line = Console.ReadLine();
        GC.KeepAlive(timer);
        return line == "/exit" ? 0 : 3;
    }
}
