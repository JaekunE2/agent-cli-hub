// A dim Claude suggestion starts at the cursor and ends at a composer divider.
pub fn strip(screen:&vt100::Screen,lines:&mut [String]){
    let (row,col)=screen.cursor_position();
    let start=usize::from(row);
    let Some(line)=lines.get(start) else{return};
    let prefix:String=line.chars().take(col as usize).collect();
    let mut marker=prefix.trim_start_matches([' ','\t']).chars();
    if !matches!(marker.next(),Some('❯'|'›'|'>'))||
       !matches!(marker.next(),Some(' '|'\u{a0}'))||marker.next().is_some(){return}
    let mut dim=false;
    for r in start..lines.len(){
        let border=lines[r].trim_start().chars().take_while(|c|"─━╰└".contains(*c)).count();
        if r>start&&border>=3{
            if dim{
                lines[start]=prefix;
                for s in &mut lines[start+1..r]{s.clear()}
            }
            return
        }
        let begin=if r==start{col}else{0};
        for c in begin..screen.size().1.get(){
            if let Some(cell)=screen.cell(r as u16,c){
                if cell.contents().trim().is_empty(){continue}
                if !cell.dim(){return}
                dim=true;
            }
        }
    }
}
#[test]
fn ghost(){
    for (attr,expected) in [("2","❯ "),("0","❯ draft")]{
        let mut parser=vt100::Parser::default();
        parser.process(format!("❯ \x1b[{attr}mdraft\x1b[0m\r\n───\x1b[1;3H").as_bytes());
        let mut lines=vec!["❯ draft".into(),"───".into()];
        strip(parser.screen(),&mut lines);
        assert_eq!(lines[0],expected);
    }
}
