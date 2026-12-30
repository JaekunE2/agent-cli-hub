#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <uxtheme.h>
#include <shellapi.h>
#include <algorithm>
using std::min;
using std::max;
#include <objidl.h>
#include <gdiplus.h>
#include <pluginapi.h>

#define PLUGIN(name) extern "C" __declspec(dllexport) void __cdecl name( \
    HWND host,int,wchar_t*,stack_t** stack,extra_parameters*)
static void take(stack_t** stack,wchar_t* dst,int n) {
    auto item=*stack;
    if(!item){*dst=0;return;}
    lstrcpynW(dst,item->text,n);
    *stack=item->next;
    GlobalFree(item);
}
static int number(stack_t** stack){
    wchar_t tmp[32];
    take(stack,tmp,32);
    return int(wcstoul(tmp,nullptr,0));
}
static float scale;
static int px(int v){return int(scale*v+0.5f);}
static const COLORREF ink=RGB(22,25,34),muted=RGB(87,95,111);
static HBRUSH white=(HBRUSH)GetStockObject(WHITE_BRUSH);
static HFONT fonts[2][32];
static HFONT font(int size,bool bold){
    auto& f=fonts[bold][size];
    if(!f) f=CreateFontW(-px(size),0,0,0,bold?FW_BOLD:FW_NORMAL,0,0,0,DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,DEFAULT_PITCH,
        size==14?L"Segoe UI":L"맑은 고딕");
    return f;
}
static void text(HDC dc,LPCWSTR s,int x,int y,int w,int h,int size,bool bold,COLORREF color) {
    auto f=SelectObject(dc,font(size,bold));
    RECT r={px(x),px(y),px(x+w),px(y+h)};
    SetBkMode(dc,TRANSPARENT);
    SetTextColor(dc,color);
    DrawTextW(dc,s,-1,&r,DT_LEFT|DT_SINGLELINE|DT_VCENTER|DT_NOPREFIX);
    SelectObject(dc,f);
}
static void place(HWND w,int x,int y,int width,int height){
    SetWindowPos(w,nullptr,px(x),px(y),px(width),px(height),SWP_NOZORDER|SWP_NOACTIVATE);
}
#include "branding.h"
#include "controls.h"
