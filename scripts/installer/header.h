// The brand panel and the top margin form a single draggable title bar.
static constexpr int minimizeId=4101,closeId=4102;
static LRESULT CALLBACK header(HWND w,UINT m,WPARAM wp,LPARAM lp,UINT_PTR id,DWORD_PTR){
    if(m==WM_NCDESTROY) RemoveWindowSubclass(w,header,id);
    if(m==WM_NCHITTEST){
        POINT p={short(LOWORD(lp)),short(HIWORD(lp))};
        ScreenToClient(w,&p);
        if(p.y>=0 && p.y<px(p.x<px(268)?82:36) && p.x>=0 && p.x<px(680))
            return HTCAPTION;
    }
    if(m==WM_COMMAND && HIWORD(wp)==BN_CLICKED && lp){
        if(LOWORD(wp)==minimizeId){
            ShowWindow(w,SW_MINIMIZE);
            return 0;
        }
        if(LOWORD(wp)==closeId){
            PostMessageW(w,WM_CLOSE,0,0);
            return 0;
        }
    }
    return DefSubclassProc(w,m,wp,lp);
}
static void headerButtons(HWND host){
    for(int i=0;i<2;i++){
        auto b=CreateWindowW(L"BUTTON",i?L"닫기":L"최소화",WS_CHILD|WS_VISIBLE|WS_TABSTOP,
            0,0,0,0,host,(HMENU)INT_PTR(i?closeId:minimizeId),nullptr,nullptr);
        place(b,680+44*i,0,44,36);
        SetWindowSubclass(b,surface,1,i?6:5);
    }
}
