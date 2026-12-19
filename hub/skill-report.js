'use strict';
module.exports=function report(data){
  const harness=data.results.find(r=>r.validator==='Harness Compatibility');
  const profiles=harness?.success_details?.find(d=>d.metadata?.harnesses)?.metadata.harnesses||[];
  const issues=data.results.flatMap(r=>r.findings||[]);
  return {
    status:data.overall_status, score:data.quality_summary?.[0]?.overall_score,
    errors:data.total_errors,warnings:data.total_warnings,missing:data.incomplete_scans||[],
    checks:data.results.map(r=>({name:r.validator,status:r.status})),
    profiles:profiles.map(name=>({name,notes:issues.filter(i=>i.metadata?.harness===name)
      .map(i=>i.metadata.effect).filter(Boolean)})),
    issues:issues.filter(i=>!i.metadata?.harness).map(i=>({
      level:i.severity,rule:i.check_name||i.category,line:i.line_number||null,
      hint:/^(QUALITY|SCHEMA)$/i.test(i.category)?String(i.suggestion||'').slice(0,200):''
    }))
  };
};
