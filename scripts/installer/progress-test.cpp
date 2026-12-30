#include "common.h"
#include "progress.h"
#include <cassert>
#include <cstdio>
#pragma comment(linker,"/manifestdependency:\"type='win32' name='Microsoft.Windows.Common-Controls' version='6.0.0.0' processorArchitecture='*' publicKeyToken='6595b64144ccf1df' language='*'\"")

int main(){
    ProgressMotion m;
    assert(m.advance(.6,100,true)==0);
    double mid=m.advance(.6,190,true);
    assert(mid>.44 && mid<.46);
    assert(m.advance(.8,190,true)==mid);
    assert(m.advance(.8,370,true)==.8);
    assert(m.advance(.4,380,true)==.4);
    assert(m.advance(.9,390,false)==.9);
    assert(m.advance(1,400,true)==1);
    GdiplusStartupInput input;
    ULONG_PTR token;
    GdiplusStartup(&token,&input,nullptr);
    HDC screen=GetDC(nullptr),dc=CreateCompatibleDC(screen);
    auto image=CreateCompatibleBitmap(screen,420,12);
    auto old=SelectObject(dc,image);
    ReleaseDC(nullptr,screen);
    drawProgress(dc,420,12,.5,390,true,PBST_NORMAL,false);
    auto shine=GetPixel(dc,85,6);
    drawProgress(dc,420,12,.5,680,true,PBST_NORMAL,false);
    assert(shine!=GetPixel(dc,85,6));
    assert(GetPixel(dc,209,6)!=GetPixel(dc,210,6));
    assert(GetPixel(dc,210,6)==RGB(236,238,242));
    SelectObject(dc,old);
    DeleteObject(image);
    DeleteDC(dc);
    INITCOMMONCONTROLSEX init{sizeof(init),ICC_PROGRESS_CLASS};
    InitCommonControlsEx(&init);
    HWND bar=CreateWindowExW(WS_EX_TOOLWINDOW,PROGRESS_CLASSW,L"",WS_POPUP,
        -32000,-32000,420,12,nullptr,nullptr,GetModuleHandle(nullptr),nullptr);
    assert(bar);
    SetWindowTheme(bar,L"",L"");
    animateProgress(bar);
    DWORD_PTR data=0;
    assert(GetWindowSubclass(bar,progressProc,0x4855,&data));
    auto motion=(ProgressMotion*)data;
    ShowWindow(bar,SW_SHOWNOACTIVATE);
    auto paint=[&](int pos){
        SendMessage(bar,PBM_SETPOS,pos,0);
        RedrawWindow(bar,nullptr,nullptr,RDW_INVALIDATE|RDW_UPDATENOW);
        assert(SendMessage(bar,PBM_GETPOS,0,0)==pos);
    };
    SendMessage(bar,PBM_SETRANGE32,10,210);
    paint(110);
    assert(motion->target==.5);
    assert(motion->ticking==(progressEffects()&&!highContrast()));
    printf("motion=%d ",motion->ticking);
    SendMessage(bar,PBM_SETSTATE,PBST_ERROR,0);
    paint(110);
    assert(!motion->ticking);
    SendMessage(bar,PBM_SETSTATE,PBST_NORMAL,0);
    paint(210);
    assert(!motion->ticking);
    DestroyWindow(bar);
    GdiplusShutdown(token);
    puts("PASS easing, retarget, reduced motion, native range, error, completion");
}
