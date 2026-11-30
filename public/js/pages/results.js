/* results.html — every result of the signed-in student */
"use strict";
let ROWS=[],filter="all";
function draw(){
  const ps=ROWS.map(pct).filter(p=>p!=null);
  $("#sum").textContent=ps.length?t("my_avg",{p:avg(ps)}):"";
  const items=ROWS.filter(r=>filter==="all"||r.type===filter);
  $("#list").innerHTML=items.length?`<div class="grid">${items.map(resultCard).join("")}</div>`:emptyHTML("📊",ROWS.length?t("no_match"):t("no_results"));
  growMeters();
}
boot({roles:"student",run:async()=>{
  $$(".chip").forEach(c=>c.onclick=()=>{filter=c.dataset.f;$$(".chip").forEach(x=>x.setAttribute("aria-pressed",String(x===c)));draw()});
  onLang(draw);
  await withSkeleton($("#list"),async()=>{ROWS=await API.myResults()});
  draw();
}});
