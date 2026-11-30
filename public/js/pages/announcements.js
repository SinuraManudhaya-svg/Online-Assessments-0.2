/* announcements.html — everyone reads; teachers and the administrator write */
"use strict";
async function load(){
  const rows=await API.announcements();
  $("#anL").innerHTML=rows.length?rows.map(r=>`<article class="card"><div class="row"><b>${esc(r.title)}</b><span class="sp"></span><span class="pill">${esc(r.className||r.grade||"Whole school")}</span></div>
    <p style="white-space:pre-wrap">${esc(r.body)}</p><div class="row"><span class="muted">${esc(r.by||"")} · ${fmtDate(r.at)}</span><span class="sp"></span>${r.mine?`<button class="danger sm" data-del="${r.id}">Delete</button>`:""}</div></article>`).join(""):emptyHTML("📣","No announcements yet.");
  $$("[data-del]").forEach(b=>b.onclick=async()=>{if(!confirm("Delete this announcement?"))return;try{await API.deleteAnnouncement(b.dataset.del);load()}catch(e){toast(tErr(e))}});
}
boot({run:async u=>{
  if(u.role!=="student"){$("#anF").hidden=false;
    const cl=u.role==="parent"?[]:await API.classes().catch(()=>[]),mine=u.role==="teacher"?await API.myTeaching().catch(()=>[]):[];
    const grades=[...new Set(u.role==="admin"?GRADES:mine.map(x=>x.grade))];
    $("#anW").innerHTML=(u.role==="admin"?'<option value="">Whole school</option>':"")+grades.map(g=>`<option value="g:${esc(g)}">All of ${esc(g)}</option>`).join("")+cl.map(c=>`<option value="c:${esc(c.id)}">Class ${esc(c.name)}</option>`).join("");
    $("#anPubL").hidden=u.role!=="admin";
    $("#anF").onsubmit=async e=>{e.preventDefault();$("#anE").textContent="";const w=$("#anW").value,o={title:$("#anT").value,body:$("#anB").value};
      if($("#anPub").checked&&!w)o.public=true;
      if(w.startsWith("g:"))o.grade=w.slice(2);else if(w.startsWith("c:"))o.classId=w.slice(2);
      try{await busy($("#anGo"),()=>API.postAnnouncement(o));$("#anT").value=$("#anB").value="";toast("Posted");load()}catch(err){$("#anE").textContent=tErr(err)}}}
  await load();
}});
