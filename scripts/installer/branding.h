// Installer artwork is rendered at display resolution.
using namespace Gdiplus;
static wchar_t version[48];
static HICON mark;
static void brand(HDC dc) {
    Graphics g(dc);
    g.ScaleTransform(scale,scale);
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    g.Clear(Color(0xff161922));
    SolidBrush dots(Color(0xff343844));
    for (int y=100;y<385;y+=16)
        for(int x=6;x<268;x+=16) g.FillEllipse(&dots,x,y,2,2);
    Pen grid(Color(0xff313541),1);
    for (int i=-1;i<=1;i++) {
        int y=227+i*38;
        g.DrawLine(&grid,-2,y-68,270,y+68);
        g.DrawLine(&grid,-2,y+68,270,y-68);
    }
    for(int y=88;y>=0;y-=44) {
        GraphicsPath tile;
        tile.AddBezier(123,136+y,130,132+y,138,132+y,145,136+y);
        tile.AddBezier(226,177+y,238,183+y,238,191+y,226,197+y);
        tile.AddBezier(145,238+y,138,242+y,130,242+y,123,238+y);
        tile.AddBezier(42,197+y,30,191+y,30,183+y,42,177+y);
        tile.CloseFigure();
        LinearGradientBrush fill(Point(134,131+y),Point(134,243+y),
            Color(y?0xf5232733:0xffffaf84),Color(y?0xff2b2f3d:0xffe87750));
        Pen edge(Color(y==88?0xff5c6273:y?0xffaaaaaf:0xffffceaf),1.5f);
        g.FillPath(&fill,&tile);
        g.DrawPath(&edge,&tile);
    }
    Pen glyph(Color(0xff221e24),7);
    glyph.SetLineCap(LineCapRound,LineCapRound,DashCapFlat);
    glyph.SetLineJoin(LineJoinRound);
    Point prompt[]={{99,164},{130,180},{99,196}};
    g.DrawLines(&glyph,prompt,3);
    g.DrawLine(&glyph,135,202,169,202);
    SolidBrush light(Color(0xffffbea0));
    for(int y=256;y<=300;y+=44) g.FillEllipse(&light,129,y,10,10);
    DrawIconEx(dc,px(30),px(33),mark,px(32),px(32),0,nullptr,DI_NORMAL);
    text(dc,L"Agent CLI Hub",74,31,181,35,21,true,RGB(248,250,252));
    text(dc,L"Windows   /   x64",30,396,137,28,13,false,RGB(184,190,205));
    text(dc,version,168,396,95,28,13,false,RGB(184,190,205));
}
