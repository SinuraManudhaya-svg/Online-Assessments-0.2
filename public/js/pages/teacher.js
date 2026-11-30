/* teacher.html (teacher's own assessments) and admin-assessments.html (everyone's) */
"use strict";
const ADMIN_VIEW=document.body.dataset.admin==="1";
let LIST=[];
function draw(){
  if($("#stAssess")){
    const n=LIST.length,open=LIST.filter(a=>a.open).length,work=LIST.reduce((s,a)=>s+(a.count||0),0);
    [["#stAssess",n],["#stOpen",open],["#stWork",work]].forEach(([id,v])=>{$(id).dataset.count=v});animateCounts($("#stats"));
  }
  $("#list").innerHTML=LIST.length?`<div class="grid">${LIST.map(a=>assessCard(a,ADMIN_VIEW)).join("")}</div>`:emptyHTML("🗂️",t("no_assess"));
}
async function load(){LIST=await API.assessments();draw()}
async function charts(){
  try{const o=await API.teacherOverview(),t0=(n,txt,href,hot)=>`<a class="alert-t ${hot&&n?"hot":""}" href="${href}"><b>${n}</b> ${txt}</a>`;
    chartBars($("#chAvg"),o.perAssessment.map(x=>({label:x.title,value:x.avg})),{label:"Average score by assessment"});
    chartLine($("#chDays"),o.days,[{name:"Handed in",values:o.perDay,color:CH.green}],{label:"Results handed in over 14 days"});
    chartDonut($("#chInt"),[{label:"Looks fine",value:o.integrity.clear,color:CH.green},{label:"Worth a look",value:o.integrity.review,color:CH.gold},{label:"Flagged",value:o.integrity.flagged,color:CH.red}],{centre:o.results,label:"Integrity of results"});
    $("#tAlerts").innerHTML=t0(o.sittingNow,"sitting an exam now","teacher.html",0)+t0(o.ungraded,"assignments to mark","teacher.html",1)+t0(o.openAppeals,"appeals to decide","teacher.html",1)+o.myClasses.map(c=>`<a class="alert-t" href="class-results.html?id=${c.id}">🏫 Class ${esc(c.name)}</a>`).join("")}catch(e){}
}
boot({roles:ADMIN_VIEW?"admin":["teacher","admin"],run:async u=>{
  if(u&&u.role==="admin"&&!ADMIN_VIEW){location.replace("admin.html");return}
  onLang(draw);if(!ADMIN_VIEW){charts();API.helpers().then(h=>{
    const L=(a,f,none)=>a.length?`<ul>${a.map(f).join("")}</ul>`:`<p class="muted">${none}</p>`,fd=ms=>new Date(ms).toLocaleDateString();
    $("#tHelp").innerHTML=`<section class="card"><h3>Students who may need help</h3>${L(h.needs,x=>`<li><a href="messages.html?to=${encodeURIComponent(x.id)}">${esc(x.name)}</a> — ${x.avg}% average (${esc(x.why)})</li>`,"No one is flagged. 🎉")}</section>
      <section class="card"><h3>Questions many students got wrong</h3>${L(h.weak,x=>`<li>${esc(x.q)} <span class="muted">— ${x.pct}% correct · ${esc(x.title)}</span></li>`,"Not enough results yet.")}</section>
      <section class="card"><h3>Upcoming deadlines</h3>${L(h.deadlines,x=>`<li>${esc(x.title)} — ${fd(x.at)}</li>`,"Nothing closes in the next 7 days.")}</section>
      ${h.klass?`<section class="card"><h3>My class: ${esc(h.klass.name)}</h3><p><b>${h.klass.students}</b> students · average <b>${h.klass.avg==null?"–":h.klass.avg+"%"}</b> · present today <b>${h.klass.presentToday}</b></p><a class="btn sm" href="class-results.html?id=${encodeURIComponent(h.klass.id)}">Open class</a> <a class="btn ghost sm" href="attendance.html">Attendance</a></section>`:""}`}).catch(()=>{})}
  $("#list").addEventListener("click",async e=>{
    const b=e.target.closest("button[data-act]");if(!b)return;
    const id=b.closest("[data-id]").dataset.id;
    try{
      if(b.dataset.act==="toggle"){await busy(b,()=>API.setOpen(id,b.dataset.open!=="1"));await load()}
      else if(b.dataset.act==="del"&&confirm(t("confirm_delete"))){await busy(b,()=>API.removeAssessment(id));await load()}
    }catch(err){toast(tErr(err))}
  });
  await withSkeleton($("#list"),load);
}});
