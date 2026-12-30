@echo off
setlocal
call "%~1\Common7\Tools\VsDevCmd.bat" -no_logo -arch=x86 -host_arch=x64
if errorlevel 1 exit /b 1
cl /nologo /std:c++17 /W4 /utf-8 /DUNICODE /D_UNICODE /EHsc /MT /LD /O2 /guard:cf /I"%LOCALAPPDATA%\tauri\NSIS\Examples\Plugin\nsis" "%~dp0HubUI.cpp" /link /out:HubUI.dll /DYNAMICBASE /NXCOMPAT user32.lib gdi32.lib gdiplus.lib comctl32.lib shell32.lib uxtheme.lib
