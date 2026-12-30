using System;
using System.IO;

class NativeDeviceFixture {
    static int Main(string[] args) {
        string cmd = string.Join(" ", args);
        File.AppendAllText("probe",cmd + Environment.NewLine);
        if (cmd == "devices -l") {
            Console.WriteLine("List of devices attached\nusb device model:Test_Phone\nlocked unauthorized\nwatch device model:Wear");
        } else if (cmd.EndsWith("shell getprop ro.build.characteristics")) {
            Console.WriteLine(args[1] == "usb" ? "phone" : "watch");
        } else if (cmd == "-s usb exec-out screencap -p") {
            byte[] png = {137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,101,0,0,0,201};
            Console.OpenStandardOutput().Write(png,0,png.Length);
        } else if (!cmd.StartsWith("-s usb shell input ")) {
            return 1;
        }
        return 0;
    }
}
