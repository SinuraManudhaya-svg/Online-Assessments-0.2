/* admin-integrity.html — attempts across the whole school that need a teacher's review */
"use strict";
let L=[];
function draw(){
  $("#list").innerHTML=L.length?L.map(x=>`<div class="card" style="margin:12px 0"><div class="row"><b>${esc(x.name)}</b><span class="muted">${esc(gl(x.grade))}</span><span class="sp"></span>${integPill(x.integrity)}${x.status==="terminated"?`<span class="pill bad">${t("auto_ended")}</span>`:""}</div>
    <p class="muted">${esc(x.title)} · ${esc(tt(x.type))} · ${x.score}/${x.total} · ${fmtDate(x.end)}</p><details><summary>${t("n_logged",{n:x.events.length})}</summary>${evList(x.events)}</details></div>`).join(""):emptyHTML("✅",t("none_flagged"));
}
boot({roles:"admin",run:async()=>{onLang(draw);await withSkeleton($("#list"),async()=>{L=await API.flagged()});draw()}});
