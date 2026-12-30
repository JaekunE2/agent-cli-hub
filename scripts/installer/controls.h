#include "caption-glyph.h"
static void drawButton(HWND w,HDC dc,bool primary) {
    RECT r;
    GetClientRect(w,&r);
    bool active=IsWindowEnabled(w)!=FALSE;
    auto state=SendMessage(w,BM_GETSTATE,0,0);
    bool pressed=state&BST_PUSHED,hot=state&BST_HOT;
    auto color=!active?RGB(234,236,239):primary?
        pressed?RGB(12,13,16):hot?RGB(52,55,68):ink:
        pressed?RGB(226,228,233):hot?RGB(236,238,242):RGB(246,247,249);
    HBRUSH fill=CreateSolidBrush(color);
    auto old=SelectObject(dc,fill);
    auto pen=SelectObject(dc,GetStockObject(NULL_PEN));
    RoundRect(dc,0,0,r.right+1,r.bottom+1,px(15),px(15));
    SelectObject(dc,pen);
    SelectObject(dc,old);
    DeleteObject(fill);
    wchar_t label[128];
    GetWindowTextW(w,label,128);
    auto f=SelectObject(dc,font(15,primary));
    SetTextColor(dc,!active?muted:primary?RGB(255,255,255):ink);
    SetBkMode(dc,TRANSPARENT);
    DrawTextW(dc,label,-1,&r,DT_CENTER|DT_SINGLELINE|DT_VCENTER|DT_HIDEPREFIX);
    SelectObject(dc,f);
    if ((state&BST_FOCUS) && !(SendMessage(w,WM_QUERYUISTATE,0,0)&UISF_HIDEFOCUS)) {
        InflateRect(&r,-5,-5);
        DrawFocusRect(dc,&r);
    }
}

// Keep the native push button's keyboard handling, accessible name and click behavior.
static LRESULT CALLBACK surface(HWND w,UINT msg,WPARAM wp,LPARAM lp,UINT_PTR id,DWORD_PTR kind) {
    if(msg==WM_NCDESTROY) RemoveWindowSubclass(w,surface,id);
    if(kind==4 && GetFocus()==w) return DefSubclassProc(w,msg,wp,lp);
    if(kind==2 && msg==WM_NCHITTEST) return HTTRANSPARENT;
    if(msg==WM_ERASEBKGND) return 1;
    if(msg==WM_PAINT || msg==WM_PRINTCLIENT){
        PAINTSTRUCT ps{};
        HDC dc=msg==WM_PAINT?BeginPaint(w,&ps):(HDC)wp;
        if(kind==2) brand(dc);
        else {
            RECT r;
            GetClientRect(w,&r);
            FillRect(dc,&r,white);
            if(kind>=5) drawCaptionGlyph(w,dc,r,kind==6);
            else if(kind==4){
                wchar_t path[1024];
                GetWindowTextW(w,path,1024);
                auto f=SelectObject(dc,(HFONT)SendMessage(w,WM_GETFONT,0,0));
                SetTextColor(dc,ink);
                InflateRect(&r,-px(6),0);
                DrawTextW(dc,path,-1,&r,DT_SINGLELINE|DT_PATH_ELLIPSIS|DT_VCENTER|DT_NOPREFIX);
                SelectObject(dc,f);
            } else drawButton(w,dc,kind==1);
        }
        if(msg==WM_PAINT) EndPaint(w,&ps);
        return 0;
    }
    if(msg==WM_SETFOCUS||msg==WM_KILLFOCUS||msg==WM_ENABLE||msg==WM_SETTEXT||
       msg==WM_MOUSELEAVE||msg==WM_MOUSEMOVE||msg==BM_SETSTATE||msg==WM_UPDATEUISTATE)
        InvalidateRect(w,nullptr,FALSE);
    return DefSubclassProc(w,msg,wp,lp);
}
