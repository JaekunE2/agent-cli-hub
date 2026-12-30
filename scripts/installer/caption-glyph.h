static void drawCaptionGlyph(HWND w,HDC dc,RECT r,bool close){
    auto state=SendMessageW(w,BM_GETSTATE,0,0);
    bool down=state&BST_PUSHED,hot=down||(state&BST_HOT);
    if(hot){
        auto brush=CreateSolidBrush(close?(down?RGB(167,35,48):RGB(202,41,56)):
            (down?RGB(226,228,233):RGB(236,238,242)));
        FillRect(dc,&r,brush);
        DeleteObject(brush);
    }
    {
        Gdiplus::Graphics g(dc);
        g.SetSmoothingMode(Gdiplus::SmoothingModeAntiAlias);
        Gdiplus::Pen line(Gdiplus::Color(0xffffffff),1.4f*scale);
        if(!hot||!close)line.SetColor(Gdiplus::Color(0xff161922));
        int x=r.right/2,y=r.bottom/2,a=px(5);
        if(close){
            g.DrawLine(&line,x-a,y-a,x+a,y+a);
            g.DrawLine(&line,x-a,y+a,x+a,y-a);
        }else g.DrawLine(&line,x-a,y,x+a,y);
    }
    if((state&BST_FOCUS)&&!(SendMessage(w,WM_QUERYUISTATE,0,0)&UISF_HIDEFOCUS)){
        InflateRect(&r,-px(4),-px(4));
        DrawFocusRect(dc,&r);
    }
}
