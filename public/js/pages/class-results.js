/* class-results.html — a class teacher sees their own class; the administrator can open any class */
"use strict";
let CUR=null;
const pcv=v=>v==null?"–":v+"%";
function draw(r){
  CUR=r;$("#xlC").href="/api/classes/"+encodeURIComponent(r.class.id)+"/results-xlsx";
  $("#body").innerHTML=`<section class="stats"><div class="stat"><div class="num">${r.students.length}</div><div class="lbl">Students</div></div>
    <div class="stat"><div class="num">${pcv(r.avg)}</div><div class="lbl">Class average</div></div>
    <div class="stat"><div class="num">${r.assessments.length}</div><div class="lbl">Assessments</div></div></section>
    <section class="card"><h2>Average by subject</h2>${r.subjects.length?r.subjects.map(s=>`<div class="bar"><span>${esc(s.subject)}</span><div class="meter" style="margin:0"><i class="hi" style="width:${Math.min(100,s.avg)}%"></i></div><b>${s.avg}%</b></div>`).join(""):'<p class="muted">No results yet.</p>'}</section>
    <section class="card"><h2>Students</h2><div class="table-wrap"><table><thead><tr><th>Student</th>${r.assessments.map(a=>`<th title="${esc(a.title)}">${esc(a.subject)}<br><span class="muted">${esc(a.title.slice(0,18))}</span></th>`).join("")}<th>Average</th></tr></thead><tbody>${
    r.students.map(s=>`<tr><td><b>${esc(s.name)}</b> <a class="muted" href="report.html?sid=${s.id}">report</a></td>${r.assessments.map(a=>`<td>${pcv(s.marks[a.id])}</td>`).join("")}<td><b>${pcv(s.avg)}</b></td></tr>`).join("")||'<tr><td colspan="9">No students in this class yet.</td></tr>'}</tbody></table></div></section>`;
}
async function show(id){draw(await API.classResults(id));history.replaceState(null,"","?id="+id)}
boot({roles:["teacher","admin"],run:async()=>{
  const cl=(await API.classes()).filter(c=>U.role==="admin"||c.teacher===U.id);
  if(!cl.length){$("#pick").hidden=true;$("#csvC").hidden=true;$("#body").innerHTML=emptyHTML("🏫",U.role==="admin"?"No classes yet.":"You are not set as the class teacher of any class yet. Ask the administrator.");return}
  $("#pick").innerHTML=cl.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("");
  const want=PARAMS.get("id");if(want&&cl.some(c=>c.id===want))$("#pick").value=want;
  $("#pick").onchange=()=>show($("#pick").value);
  $("#csvC").onclick=()=>{if(!CUR)return;const as=CUR.assessments;
    saveFile("class-"+CUR.class.name+".csv",csvOf([["Student","Email",...as.map(a=>a.subject+": "+a.title),"Average"],...CUR.students.map(s=>[s.name,s.email,...as.map(a=>s.marks[a.id]??""),s.avg??""])]))};
  await show($("#pick").value);
}});
