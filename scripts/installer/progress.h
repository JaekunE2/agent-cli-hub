#include "progress-paint.h"
#include <new>

static bool highContrast(){
    HIGHCONTRASTW contrast{sizeof(HIGHCONTRASTW)};
    return SystemParametersInfoW(SPI_GETHIGHCONTRAST,sizeof(contrast),&contrast,0)
        && (contrast.dwFlags&HCF_HIGHCONTRASTON);
}

static bool progressEffects(){
    BOOL animate=FALSE;
    return SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&animate,0) && animate;
}

static LRESULT CALLBACK progressProc(HWND w,UINT m,WPARAM wp,LPARAM lp,UINT_PTR id,DWORD_PTR data){
    auto motion=reinterpret_cast<ProgressMotion*>(data);
    auto timer=[&](bool run){
        if(run==motion->ticking)return;
        if(run)motion->ticking=SetTimer(w,id,32,nullptr)!=0;
        else {KillTimer(w,id);motion->ticking=false;}
    };
    if(m==WM_NCDESTROY){
        timer(false);
        RemoveWindowSubclass(w,progressProc,id);
        delete motion;
    }else if(m==WM_TIMER && wp==id){
        if(!IsWindowVisible(w)||IsIconic(GetAncestor(w,GA_ROOT)))timer(false);
        else InvalidateRect(w,nullptr,FALSE);
        return 0;
    }else if(m==WM_ERASEBKGND)return 1;
    else if(m==WM_PAINT||m==WM_PRINTCLIENT){
        PBRANGE range{};
        SendMessageW(w,PBM_GETRANGE,0,(LPARAM)&range);
        double pos=double(SendMessageW(w,PBM_GETPOS,0,0));
        double value=range.iHigh>range.iLow?
            std::clamp((pos-range.iLow)/(double(range.iHigh)-range.iLow),0.0,1.0):0;
        int state=int(SendMessageW(w,PBM_GETSTATE,0,0));
        bool contrast=highContrast();
        bool moving=!contrast && (!state||state==PBST_NORMAL) && value<1 && progressEffects();
        if(m==WM_PAINT)timer(moving && IsWindowVisible(w) && !IsIconic(GetAncestor(w,GA_ROOT)));
        RECT bounds;
        GetClientRect(w,&bounds);
        PAINTSTRUCT ps{};
        auto dc=m==WM_PAINT?BeginPaint(w,&ps):(HDC)wp;
        auto now=GetTickCount64();
        drawProgress(dc,bounds.right,bounds.bottom,motion->advance(value,now,moving),now,moving,state,contrast);
        if(m==WM_PAINT)EndPaint(w,&ps);
        return 0;
    }
    return DefSubclassProc(w,m,wp,lp);
}

static void animateProgress(HWND w){
    auto motion=new(std::nothrow) ProgressMotion;
    if(!motion)return;
    if(!SetWindowSubclass(w,progressProc,0x4855,(DWORD_PTR)motion))delete motion;
    else InvalidateRect(w,nullptr,FALSE);
}
