/* attendance.html — class teacher / administrator takes attendance */
"use strict";
const ST=[["present","Present"],["absent","Absent"],["late","Late"],["excused","Excused"]];
async function load(){$("#ae").textContent="";const r=await API.attendanceClass($("#ac").value,$("#ad").value);
  $("#al").innerHTML=r.students.length?`<table><thead><tr><th>Student</th><th>Status</th></tr></thead><tbody>${r.students.map(s=>`<tr><td>${esc(s.name)}</td><td><select data-s="${esc(s.id)}" aria-label="Status for ${esc(s.name)}"><option value="">–</option>${ST.map(([v,l])=>`<option value="${v}"${s.status===v?" selected":""}>${l}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table>`:emptyHTML("🗓️","No students in this class yet.")}
boot({roles:["teacher","admin"],run:async u=>{
  const cls=await API.classes();
  if(!cls.length){$("#al").innerHTML=emptyHTML("🗓️","You are not the class teacher of a class yet.");$("#asv").hidden=true;$("#aall").hidden=true;return}
  $("#ac").innerHTML=cls.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  const today=new Date(Date.now()+5.5*36e5).toISOString().slice(0,10);$("#ad").value=today;$("#ad").max=today;
  $("#ac").onchange=$("#ad").onchange=()=>load().catch(showError);
  $("#aall").onclick=()=>$$("[data-s]").forEach(s=>s.value="present");
  $("#asv").onclick=async()=>{const marks={};$$("[data-s]").forEach(s=>{if(s.value)marks[s.dataset.s]=s.value});
    try{await busy($("#asv"),()=>API.attendanceSave($("#ac").value,$("#ad").value,marks));toast("Attendance saved")}catch(e){$("#ae").textContent=tErr(e)}};
  await load();
}});
