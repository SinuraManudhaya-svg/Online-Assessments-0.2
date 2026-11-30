/* admin-audit.html — who did what, plus the archive of removed attempts */
"use strict";
let ROWS=[],tm=null;
async function load(){
  const r=await API.auditLog({q:$("#aq").value.trim(),action:$("#aa").value});ROWS=r.rows;
  $("#al").innerHTML=ROWS.length?`<table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>${ROWS.map(x=>`<tr><td>${fmtDate(x.at)}</td><td>${esc(x.name||"–")} <span class="muted">${esc(x.role||"")}</span></td><td><code>${esc(x.action)}</code></td><td>${esc([x.target,x.detail].filter(Boolean).join(" · "))}</td></tr>`).join("")}</tbody></table>`:emptyHTML("📜","Nothing matches.");
}
boot({roles:"admin",run:async()=>{
  $("#aq").oninput=()=>{clearTimeout(tm);tm=setTimeout(load,300)};$("#aa").onchange=load;
  $("#csvA").onclick=()=>saveFile("audit-log.csv",csvOf([["When","Who","Role","Action","Target","Detail"],...ROWS.map(x=>[new Date(x.at).toISOString(),x.name,x.role,x.action,x.target,x.detail])]));
  await withSkeleton($("#al"),load);
  try{const a=await API.archiveList();$("#arch").innerHTML=a.length?`<table><thead><tr><th>When</th><th>Kind</th><th>Student</th><th>Title</th><th>Reason</th><th>By</th></tr></thead><tbody>${a.map(x=>`<tr><td>${fmtDate(x.at)}</td><td>${esc(x.kind)}</td><td>${esc(x.student||"")}</td><td>${esc(x.title||"")}</td><td>${esc(x.reason||"")}</td><td>${esc(x.by_name||"")}</td></tr>`).join("")}</tbody></table>`:emptyHTML("🗄️","The archive is empty.")}catch(e){}
}});
