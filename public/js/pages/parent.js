/* parent.html — a parent sees their linked children */
"use strict";
boot({roles:"parent",run:async u=>{
  const kids=await API.parentChildren();
  $("#kids").innerHTML=kids.length?kids.map(k=>`<article class="card"><h3>${esc(k.name)}</h3><p class="muted">${esc(k.className||gl(k.grade))}</p>
    <p><b>${k.avg==null?"–":k.avg+"%"}</b> average · ${k.done} results · 🔥 ${k.streak}-day streak · 🏅 ${k.badges} badges</p><p id="at${esc(k.id)}" class="muted"></p>
    <a class="btn" href="report.html?sid=${encodeURIComponent(k.id)}">Report card</a></article>`).join(""):emptyHTML("👪","No children are linked to your account yet. Please ask the school office.");
  for(const k of kids)API.attendanceOf(k.id).then(a=>{const el=$("#at"+k.id);if(el)el.textContent=a.days?`Attendance: ${a.percent}% (${a.present} present, ${a.absent} absent, ${a.late} late)`:"No attendance recorded yet."}).catch(()=>{});
}});
