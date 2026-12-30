// Draw only the progress control. Keep the native range and accessibility state.
struct ProgressMotion {
    double from=0, target=0;
    ULONGLONG changed=0;
    bool ticking=false;
    double sample(ULONGLONG now) const {
        double left=1.0-min(1.0,double(now-changed)/180.0);
        return target-(target-from)*left*left;
    }
    double advance(double value,ULONGLONG now,bool animate) {
        if(!animate || value<target || value>=1) from=target=value;
        else if(value!=target){
            from=sample(now);
            target=value;
            changed=now;
        }
        return sample(now);
    }
};

static void drawProgress(HDC dc,int width,int height,double shown,ULONGLONG now,bool moving,int state,bool contrast){
    if(width<=0||height<=0)return;
    using namespace Gdiplus;
    Bitmap pixels(width,height,PixelFormat32bppPARGB);
    Graphics g(&pixels);
    Color track(236,238,242);
    if(contrast)track.SetFromCOLORREF(GetSysColor(COLOR_WINDOW));
    g.Clear(track);
    int edge=int(width*shown+0.5);
    Color base=state==PBST_ERROR?Color(183,47,45):
        state==PBST_PAUSED?Color(169,111,22):Color(224,122,84);
    if(contrast)base.SetFromCOLORREF(GetSysColor(COLOR_HIGHLIGHT));
    SolidBrush fill(base);
    if(edge)g.FillRectangle(&fill,0,0,edge,height);
    if(moving){
        // At zero, illuminate the track without claiming any completed work.
        int span=max(1,width/5);
        int x=int((width+span)*(now%1550)/1550)-span;
        g.SetClip(Rect(0,0,edge?edge:width,height));
        LinearGradientBrush glint(Rect(x,0,span,height),
            Color(0,255,255,255),Color(175,255,255,255),LinearGradientModeHorizontal);
        glint.SetBlendTriangularShape(0.5f);
        g.FillRectangle(&glint,x,0,span,height);
    }
    Graphics out(dc);
    out.DrawImage(&pixels,0,0,width,height);
}
