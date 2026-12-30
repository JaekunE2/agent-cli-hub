#include "header.h"
static ULONG_PTR token;
static LRESULT CALLBACK paper(HWND w,UINT m,WPARAM wp,LPARAM lp,UINT_PTR id,DWORD_PTR){
    if(m==WM_NCDESTROY) RemoveWindowSubclass(w,paper,id);
    if(m==WM_CTLCOLORDLG) return (LRESULT)white;
    if(m==WM_ERASEBKGND){
        RECT r;
        GetClientRect(w,&r);
        FillRect((HDC)wp,&r,white);
        return 1;
    }
    if(m==WM_CTLCOLORSTATIC || m==WM_CTLCOLORBTN){
        SetBkColor((HDC)wp,RGB(255,255,255));
        SetTextColor((HDC)wp,GetPropW((HWND)lp,L"muted")?muted:ink);
        return (LRESULT)white;
    }
    return DefSubclassProc(w,m,wp,lp);
}
PLUGIN(Frame) {
    take(stack,version,48);
    GdiplusStartupInput input;
    GdiplusStartup(&token,&input,nullptr);
    wchar_t path[MAX_PATH];
    GetModuleFileNameW(nullptr,path,MAX_PATH);
    ExtractIconExW(path,0,&mark,nullptr,1);
    RECT bounds;
    auto style=GetWindowLongW(host,GWL_STYLE);
    SetWindowLongW(host,GWL_STYLE,(style&~(WS_CAPTION|DS_MODALFRAME|WS_THICKFRAME))|WS_MINIMIZEBOX);
    SetWindowLongW(host,GWL_EXSTYLE,GetWindowLongW(host,GWL_EXSTYLE)&~WS_EX_DLGMODALFRAME);
    SystemParametersInfoW(SPI_GETWORKAREA,0,&bounds,0);
    HDC dc=GetDC(host);
    scale=min(GetDeviceCaps(dc,LOGPIXELSX)/96.f,min((bounds.right-bounds.left-20)/768.f,
        (bounds.bottom-bounds.top-56)/456.f));
    ReleaseDC(host,dc);
    int w=px(768),h=px(456);
    SetWindowPos(host,nullptr,(bounds.right+bounds.left-w)/2,(bounds.bottom+bounds.top-h)/2,
        w,h,SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED);
    SetWindowSubclass(host,header,2,0);
    SetWindowSubclass(host,paper,1,0);
    for(auto c=GetWindow(host,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT))
        if(GetDlgCtrlID(c)!=IDOK&&GetDlgCtrlID(c)!=IDCANCEL) ShowWindow(c,SW_HIDE);
    place(GetDlgItem(host,1018),308,36,420,330);
    auto art=CreateWindowW(L"STATIC",L"",WS_CHILD|WS_VISIBLE,0,0,0,0,host,nullptr,nullptr,nullptr);
    SetWindowSubclass(art,surface,1,2);
    place(art,0,0,268,456);
    headerButtons(host);
    auto next=GetDlgItem(host,IDOK),cancel=GetDlgItem(host,IDCANCEL);
    place(next,604,380,124,42);
    place(cancel,502,380,90,42);
    SetWindowSubclass(next,surface,1,1);
    SetWindowSubclass(cancel,surface,1,0);
}
