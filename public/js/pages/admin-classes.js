/* admin-classes.html — classes, class teachers, students in classes, one teacher per grade+subject */
"use strict";
let CL=[],USERS=[],TC=[];
const opt=(v,l,sel)=>`<option value="${esc(v)}" ${sel?"selected":""}>${esc(l)}</option>`;
const teachers=()=>USERS.filter(u=>u.role==="teacher"&&!u.disabled);
function draw(){
  $("#clList").innerHTML=CL.length?`<table><thead><tr><th>Class</th><th>Grade</th><th>Class teacher</th><th>Students</th><th></th></tr></thead><tbody>${CL.map(c=>`<tr>
    <td><b>${esc(c.name)}</b>${c.kind==="al"?' <span class="pill">A-Level</span>':""}</td><td>${esc(c.grade)}</td>
    <td><select data-ct="${c.id}" aria-label="Class teacher for ${esc(c.name)}"><option value="">— none —</option>${teachers().map(u=>opt(u.id,u.name,u.id===c.teacher)).join("")}</select></td>
    <td>${c.students}</td><td><div class="row"><a class="btn ghost sm" href="class-results.html?id=${c.id}">Results</a><button class="danger sm" data-del="${c.id}">Delete</button></div></td></tr>`).join("")}</tbody></table>`:emptyHTML("🏫","No classes yet. Add the first one above.");
  $("#mc").innerHTML=CL.map(c=>opt(c.id,c.name+" ("+c.grade+")")).join("");
  const f=$("#mf").value,cn=Object.fromEntries(CL.map(c=>[c.id,c.name]));
  const st=USERS.filter(u=>u.role==="student"&&(f!=="none"||!u.classId));
  $("#stList").innerHTML=st.length?`<table><thead><tr><th></th><th>Student</th><th>Grade</th><th>Class</th></tr></thead><tbody>${st.map(u=>`<tr><td><input type="checkbox" data-st="${u.id}" aria-label="Select ${esc(u.name)}"></td><td>${esc(u.name)}</td><td>${esc(u.grade||"–")}</td><td>${esc(cn[u.classId]||"–")}</td></tr>`).join("")}</tbody></table>`:emptyHTML("👥","No students to show.");
  $("#tt").innerHTML=teachers().map(u=>opt(u.id,u.name)).join("");
  $("#tcList").innerHTML=TC.length?`<table><thead><tr><th>Grade</th><th>Subject</th><th>Teacher</th><th></th></tr></thead><tbody>${TC.map(x=>`<tr><td>${esc(x.grade)}</td><td>${esc(x.subject)}</td><td>${esc(x.teacherName)}</td><td><button class="danger sm" data-rt="${esc(x.grade)}|${esc(x.subject)}">Remove</button></td></tr>`).join("")}</tbody></table>`:emptyHTML("📚","No subject teachers assigned yet.");
  $("#subjList").innerHTML=[...new Set(TC.map(x=>x.subject))].map(s=>`<option value="${esc(s)}">`).join("");
}
async function load(){[CL,USERS,TC]=await Promise.all([API.classes(),API.users(),API.teaching()]);draw()}
boot({roles:"admin",run:async()=>{
  $("#cg").innerHTML=$("#tg").innerHTML=GRADES.map(g=>opt(g,g)).join("");
  $("#cg").onchange=()=>{$("#alWrap").hidden=!["Grade 12","Grade 13"].includes($("#cg").value)};
  $("#clForm").onsubmit=async e=>{e.preventDefault();$("#clErr").textContent="";
    try{await busy($("#clGo"),()=>API.createClass({name:$("#cn").value,grade:$("#cg").value,kind:$("#cal").checked?"al":"school"}));$("#cn").value="";toast("Class added");await load()}catch(err){$("#clErr").textContent=tErr(err)}};
  $("#tcForm").onsubmit=async e=>{e.preventDefault();$("#tcErr").textContent="";
    const o={grade:$("#tg").value,subject:$("#ts").value,teacher:$("#tt").value};
    try{await busy($("#tcGo"),()=>API.assignTeaching(o));toast("Teacher assigned");$("#ts").value="";await load()}
    catch(err){if(err.status===409&&confirm(err.message+"\n\nReplace the current teacher?")){try{await API.assignTeaching({...o,replace:true});toast("Teacher replaced");await load()}catch(e2){$("#tcErr").textContent=tErr(e2)}}else $("#tcErr").textContent=tErr(err)}};
  $("#mf").onchange=draw;
  $("#mvGo").onclick=async()=>{const ids=$$("#stList [data-st]:checked").map(x=>x.dataset.st);if(!ids.length)return toast("Tick at least one student");
    try{const r=await busy($("#mvGo"),()=>API.assignStudents($("#mc").value,ids));toast(r.moved+" student(s) moved");await load()}catch(err){toast(tErr(err))}};
  document.addEventListener("change",async e=>{const s=e.target.closest("[data-ct]");if(!s)return;try{await API.updateClass(s.dataset.ct,{teacher:s.value||null});toast("Saved");await load()}catch(err){toast(tErr(err))}});
  document.addEventListener("click",async e=>{
    const d=e.target.closest("[data-del]");if(d&&confirm("Delete this class? Its students stay, but leave the class.")){try{await API.deleteClass(d.dataset.del);await load()}catch(err){toast(tErr(err))}}
    const r=e.target.closest("[data-rt]");if(r){const[g,s]=r.dataset.rt.split("|");try{await API.removeTeaching(g,s);await load()}catch(err){toast(tErr(err))}}});
  await withSkeleton($("#clList"),load);
}});
