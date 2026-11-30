/* admin.html — school-wide numbers */
"use strict";
let S_=null;
function draw(){
  const s=S_,u=s.users||{},tot=Object.values(s.assessments||{}).reduce((a,b)=>a+b,0);
  const vals={"#stStudents":[u.student||0],"#stTeachers":[u.teacher||0],"#stAssess":[tot],"#stDone":[s.attempts],"#stFlag":[s.flagged],"#stEnded":[s.terminated],"#stUngraded":[s.ungraded],"#stAvg":[s.avgPct,"%"]};
  Object.entries(vals).forEach(([id,[v,suf]])=>{const el=$(id);if(v==null){el.removeAttribute("data-count");el.textContent="–"}else{el.dataset.count=v;el.dataset.suffix=suf||""}});
  animateCounts($("#stats"));
  const classes=GRADES.filter(g=>s.byGrade&&s.byGrade[g]),mx=Math.max(1,...classes.map(g=>s.byGrade[g]));
  $("#byClass").innerHTML=classes.length?classes.map(g=>`<div class="bar"><span>${esc(gl(g))}</span><div class="meter" style="margin:0"><i class="hi" data-w="${Math.round(100*s.byGrade[g]/mx)}" style="width:0"></i></div><b>${s.byGrade[g]}</b></div>`).join(""):`<span class="muted">–</span>`;
  growMeters();
  const gr=Object.entries(s.avgByGrade||{}).sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true}));
  chartLine($("#chAct"),s.usage.days,[{name:"Sign-ins",values:s.usage.logins,color:CH.green},{name:"Exams and quizzes handed in",values:s.usage.exams,color:CH.gold}],{label:"Activity over 14 days"});
  chartBars($("#chGrade"),gr.map(([g,v])=>({label:gl(g),value:v.avg})),{label:"Average score by grade"});
  chartBars($("#chSubj"),Object.entries(s.avgBySubject||{}).sort((a,b)=>b[1].avg-a[1].avg).slice(0,8).map(([k,v])=>({label:k,value:v.avg,color:CH.gold})),{label:"Average score by subject"});
  const clear=Math.max(0,s.attempts-s.flagged-s.terminated);
  chartDonut($("#chInt"),[{label:"Looks fine",value:clear,color:CH.green},{label:"Flagged",value:s.flagged,color:CH.gold},{label:"Auto-ended",value:s.terminated,color:CH.red}],{centre:s.attempts,label:"Integrity of results"});
  chartDonut($("#chUsers"),[{label:"Students",value:u.student||0,color:CH.green},{label:"Teachers",value:u.teacher||0,color:CH.gold},{label:"Admins",value:u.admin||0,color:CH.grey}],{label:"People"});
  chartDonut($("#chTypes"),[{label:"Exams",value:(s.assessments||{}).exam||0,color:CH.green},{label:"Quizzes",value:(s.assessments||{}).quiz||0,color:CH.gold},{label:"Assignments",value:(s.assessments||{}).assignment||0,color:CH.blue}],{centre:tot,label:"Assessments by type"});
  const age=s.lastBackup?Math.round((Date.now()-s.lastBackup)/36e5):null,tile=(n,txt,href,hot)=>`<a class="alert-t ${hot&&n?"hot":""}" href="${href}"><b>${n}</b> ${txt}</a>`;
  $("#aAlerts").innerHTML=tile(s.pendingApprovals,"accounts to approve","admin-users.html",1)+tile(s.resetRequests,"password requests","admin-users.html",1)+tile(s.openAppeals,"open appeals","admin-integrity.html",1)+tile(s.ungraded,"assignments to mark","admin-assessments.html",0)
    +`<a class="alert-t ${age===null||age>48?"hot":""}" href="admin-settings.html">💾 ${age===null?"No backup yet":"Last backup "+(age<1?"under an hour":age+" h")+" ago"}</a>`;
}
boot({roles:"admin",run:async()=>{
  $("#csv").onclick=()=>busy($("#csv"),async()=>{try{await saveFile("acc-results.csv",await API.exportCsv())}catch(e){toast(tErr(e))}});
  S_=await API.stats();draw();onLang(draw);
  try{const r=await API.schoolResults(),pc=v=>v==null?"–":v+"%";
    $("#schClasses").innerHTML=r.classes.length?`<table><thead><tr><th>Class</th><th>Class teacher</th><th>Students</th><th>Average</th><th></th></tr></thead><tbody>${r.classes.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.teacher||"–")}</td><td>${c.students}</td><td>${pc(c.avg)}</td><td><a class="btn ghost sm" href="class-results.html?id=${c.id}">Open</a></td></tr>`).join("")}</tbody></table>${r.unassigned?`<p class="muted">${r.unassigned} student(s) are not in a class yet.</p>`:""}`:emptyHTML("🏫","No classes yet.");
    $("#schSubjects").innerHTML=r.subjects.length?`<table><thead><tr><th>Grade</th><th>Subject</th><th>Results</th><th>Average</th></tr></thead><tbody>${r.subjects.map(x=>`<tr><td>${esc(x.grade||"–")}</td><td>${esc(x.subject)}</td><td>${x.n}</td><td>${pc(x.avg)}</td></tr>`).join("")}</tbody></table>`:emptyHTML("📊","No results yet.");
    $("#schRecent").innerHTML=r.recent.length?`<table><thead><tr><th>Student</th><th>Assessment</th><th>Subject</th><th>Score</th><th>When</th></tr></thead><tbody>${r.recent.map(x=>`<tr><td>${esc(x.student)}</td><td>${esc(x.title)}</td><td>${esc(x.subject)}</td><td>${x.score}/${x.total}</td><td>${fmtDate(x.end)}</td></tr>`).join("")}</tbody></table>`:emptyHTML("📊","No results yet.");
  }catch(e){toast(tErr(e))}
}});
