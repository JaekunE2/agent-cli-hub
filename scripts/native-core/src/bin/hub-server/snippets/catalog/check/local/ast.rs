use oxc_ast::ast::{Expression,Statement};
use oxc_ast_visit::{Visit,walk};
use std::path::Path;

#[derive(Default)]
struct Calls{depth:usize,blocked:Option<usize>,incomplete:bool}

impl<'a> Visit<'a> for Calls{
    fn visit_expression(&mut self,e:&Expression<'a>){
        if self.depth>=128{self.incomplete=true;return}
        if self.blocked.is_some(){return}
        self.blocked=match e{
            Expression::CallExpression(c) if matches!(c.callee_name(),
                Some("eval"|"Function"|"runInContext"|"runInNewContext"|"runInThisContext"|"compileFunction"))=>Some(c.span.start as usize),
            Expression::NewExpression(n) if n.callee.get_identifier_reference()
                .is_some_and(|v|v.name.as_str()=="Function")=>Some(n.span.start as usize),
            _=>None
        };
        self.depth+=1;
        walk::walk_expression(self,e);
        self.depth-=1;
    }
    fn visit_statement(&mut self,s:&Statement<'a>){
        if self.depth>=128{self.incomplete=true;return}
        self.depth+=1;
        walk::walk_statement(self,s);
        self.depth-=1;
    }
}

pub(super) fn language(path:&Path)->Option<oxc_span::SourceType>{
    let ext=path.extension()?.to_str()?.to_ascii_lowercase();
    if !matches!(ext.as_str(),"js"|"jsx"|"cjs"|"mjs"|"ts"|"tsx"|"cts"|"mts"){return None}
    oxc_span::SourceType::from_extension(&ext).ok()
}

pub(super) fn check(src:&str,language:oxc_span::SourceType)->Result<(),Option<usize>>{
    if src.len()>512*1024{return Err(None)}
    let allocator=oxc_allocator::Allocator::default();
    let parsed=oxc_parser::Parser::new(&allocator,src,language).parse();
    if !parsed.diagnostics.is_empty(){return Err(None)}
    let mut calls=Calls::default();
    calls.visit_program(&parsed.program);
    if let Some(at)=calls.blocked{
        return Err(Some(1+src.as_bytes()[..at].iter().filter(|&&v|v==b'\n').count()))
    }
    if calls.incomplete{return Err(None)}
    Ok(())
}

#[test]
fn distinguish_calls_from_documentation(){
    let js=language(Path::new("test.js")).unwrap();
    assert_eq!(check("/* eval(x) */ const s='new Function()';",js),Ok(()));
    assert_eq!(check("function f(){\nreturn globalThis['eval'](input)}",js),Err(Some(2)));
    assert_eq!(check("new Function(source)",js),Err(Some(1)));
    assert_eq!(check("function (",js),Err(None));
}
