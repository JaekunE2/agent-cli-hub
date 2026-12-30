#include "common.h"
#include "frame.h"
#include "progress.h"
#include "update.h"
#include "retire.h"

PLUGIN(Control){
    (void)host;
    auto control=(HWND)number(stack);
    int x=number(stack),y=number(stack),w=number(stack),h=number(stack);
    int size=number(stack),kind=number(stack);
    place(control,x,y,w,h);
    SendMessage(control,WM_SETFONT,(WPARAM)font(size,kind==1),TRUE);
    if(kind==2) SetPropW(control,L"muted",HANDLE(1));
    if(kind==3) SetWindowSubclass(control,surface,1,0);
    if(kind==4) {
        SendMessage(control,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELONG(px(7),px(7)));
        SetWindowSubclass(control,surface,1,4);
    }
}
PLUGIN(Page){
    auto page=(HWND)number(stack);
    wchar_t action[50];
    take(stack,action,50);
    SetWindowSubclass(page,paper,1,0);
    place(page,308,36,420,330);
    SetWindowTextW(GetDlgItem(host,IDOK),action);
    ShowWindow(GetDlgItem(host,3),SW_HIDE);
}
PLUGIN(Progress) {
    auto page=FindWindowExW(host,nullptr,L"#32770",nullptr);
    if(!page)return;
    SetWindowSubclass(page,paper,1,0);
    place(page,308,36,420,330);
    wchar_t title[80];
    take(stack,title,80);
    auto label=CreateWindowW(L"STATIC",title,WS_CHILD|WS_VISIBLE,0,0,0,0,page,nullptr,nullptr,nullptr);
    place(label,0,0,420,52);
    SendMessage(label,WM_SETFONT,(WPARAM)font(28,true),TRUE);
    auto status=GetDlgItem(page,1006);
    place(status,0,104,420,30);
    SendMessage(status,WM_SETFONT,(WPARAM)font(13,false),TRUE);
    auto bar=GetDlgItem(page,1004);
    place(bar,0,80,420,12);
    SetWindowTheme(bar,L"",L"");
    SendMessage(bar,PBM_SETBARCOLOR,0,RGB(224,122,84));
    SendMessage(bar,PBM_SETBKCOLOR,0,RGB(236,238,242));
    animateProgress(bar);
    SetWindowTextW(GetDlgItem(host,IDOK),L"진행 중");
    auto log=GetDlgItem(page,1027);
    place(log,0,153,128,34);
    SetWindowSubclass(log,surface,1,0);
    place(GetDlgItem(page,1016),0,153,420,172);
    ShowWindow(GetDlgItem(host,3),SW_HIDE);
}
PLUGIN(ProgressFailed) {
    auto page=FindWindowExW(host,nullptr,L"#32770",nullptr);
    wchar_t title[80];
    take(stack,title,80);
    if(!page)return;
    auto bar=GetDlgItem(page,1004);
    SendMessageW(bar,PBM_SETSTATE,PBST_ERROR,0);
    InvalidateRect(bar,nullptr,FALSE);
    SetWindowTextW(GetDlgItem(page,1006),title);
}
PLUGIN(Release) {
    (void)host; (void)stack;
    for(auto& weights:fonts) for(auto f:weights) if(f)DeleteObject(f);
    if(mark)DestroyIcon(mark);
    if(token)GdiplusShutdown(token);
}
