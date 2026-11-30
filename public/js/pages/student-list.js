/* quizzes.html / exams.html / assignments.html — one script, the page says which type */
"use strict";
const TYPE=document.body.dataset.type;
let LIST=[],filter="all",query="";
const isDone=a=>!!(a.mine&&(a.mine.submission||(a.mine.attempt&&a.mine.attempt.status!=="in-progress")));
function draw(){
  const items=LIST.filter(a=>(filter==="all"||(filter==="done")===isDone(a))&&(!query||(a.title+" "+a.subject).toLowerCase().includes(query)));
  $("#count").textContent=items.length;
  $("#list").innerHTML=items.length?`<div class="grid">${items.map(studentCard).join("")}</div>`
    :emptyHTML("📭",LIST.length?t("no_match"):t("none_published",{x:t("tp_"+TYPE)}));
}
boot({roles:"student",run:async()=>{
  $$(".chip").forEach(c=>c.onclick=()=>{filter=c.dataset.f;$$(".chip").forEach(x=>x.setAttribute("aria-pressed",String(x===c)));draw()});
  $("#q").oninput=e=>{query=e.target.value.trim().toLowerCase();draw()};
  onLang(draw);
  await withSkeleton($("#list"),async()=>{LIST=(await API.assessments()).filter(a=>a.type===TYPE)});
  draw();
}});
