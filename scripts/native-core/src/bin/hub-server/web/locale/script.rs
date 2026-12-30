use super::{markup,Dict};

// Walk literal spans only, keeping comments, regular expressions and template code intact.
fn regex_start(s:&[u8],end:usize)->bool{
    if end==0||b"(,=:[!&|?{};+-*%<>~^".contains(&s[end-1]){return true}
    let mut i=end;
    while i>0&&(s[i-1].is_ascii_alphanumeric()||s[i-1]==b'_'){i-=1}
    matches!(&s[i..end],b"return"|b"typeof"|b"case"|b"do"|b"else"|b"in"|b"of"|b"void"|b"yield"|b"await")
}

pub fn write(out:&mut String,src:&str,d:&Dict){
    let s=src.as_bytes();
    let (mut from,mut i,mut prev,mut depth)=(0,0,0,0usize);
    let mut stack=Vec::new();
    while i<s.len(){
        let c=s[i];
        i+=1;
        match c{
            b'/' if s.get(i)==Some(&b'/')=>{
                while i<s.len()&&s[i]!=b'\n'{i+=1}
                continue
            }
            b'/' if s.get(i)==Some(&b'*')=>{
                i+=1;
                while i+1<s.len()&&&s[i..i+2]!=b"*/"{i+=1}
                i+=2;
                continue
            }
            b'/' if regex_start(s,prev)=>{
                let mut class=false;
                while i<s.len(){
                    match s[i]{
                        b'\\'=>i+=1,b'['=>class=true,b']'=>class=false,
                        b'\n'=>break,b'/' if !class=>{i+=1;break}
                        _=>()
                    }
                    i+=1;
                }
            }
            b'{'=>depth+=1,
            b'}'=>depth=depth.saturating_sub(1),
            _=>()
        }
        let resume=c==b'}'&&stack.last()==Some(&depth);
        if resume{stack.pop();}
        if resume||matches!(c,b'\''|b'"'|b'`'){
            let q=if resume{b'`'}else{c};
            out.push_str(&src[from..i]);
            let start=i;
            while i<s.len(){
                if s[i]==q||q!=b'`'&&s[i]==b'\n'{break}
                if q==b'`'&&s[i]==b'$'&&s.get(i+1)==Some(&b'{'){
                    stack.push(depth);
                    depth+=1;
                    break
                }
                if s[i]==b'\\'{i+=1}
                i+=1;
            }
            from=i.min(s.len());
            markup::write(out,&src[start..from],q,d);
            i+=if s.get(i)==Some(&b'$'){2}else{1};
        }
        if !c.is_ascii_whitespace(){prev=i.min(s.len())}
    }
    out.push_str(&src[from..]);
}
