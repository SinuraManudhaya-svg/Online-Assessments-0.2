/* admin-users.html — accounts: add, bulk add, change role/class, reset password, disable, delete */
"use strict";
let USERS=[],query="",roleF="";
function draw(){
  const q=query.toLowerCase(),rows=USERS.filter(u=>(!roleF||u.role===roleF)&&(!q||u.name.toLowerCase().includes(q)||u.email.toLowerCase().includes(q)));
  $("#ut").innerHTML=rows.length?`<table><thead><tr><th>${t("name")}</th><th>${t("role")}</th><th>${t("class")}</th><th>${t("status")}</th><th></th></tr></thead><tbody>${rows.map(u=>{const me=u.id===U.id;return `<tr>
    <td><b>${esc(u.name)}</b><br><span class="muted">${esc(u.email)}</span></td>
    <td><select data-f="role" data-id="${u.id}" ${me?"disabled":""} aria-label="${esc(t("role"))}">${["student","teacher","admin","parent"].map(r=>`<option value="${r}" ${u.role===r?"selected":""}>${r==="parent"?"Parent":t("r_"+r)}</option>`).join("")}</select></td>
    <td>${u.role==="student"?`<select data-f="grade" data-id="${u.id}" aria-label="${esc(t("class"))}">${GRADES.map(g=>`<option value="${g}" ${u.grade===g?"selected":""}>${esc(gl(g))}</option>`).join("")}</select>`:"–"}</td>
    <td><span class="pill ${u.disabled?"bad":"ok"}">${u.disabled?t("disabled"):t("active")}</span></td>
    <td><div class="row"><button class="ghost sm" data-ua="pw" data-id="${u.id}">${t("reset_pw")}</button>${me?"":`<button class="ghost sm" data-ua="dis" data-id="${u.id}">${u.disabled?t("enable"):t("disable")}</button><button class="danger sm" data-ua="del" data-id="${u.id}">${t("delete")}</button>`}</div></td></tr>`}).join("")}</tbody></table>`:emptyHTML("🔎",t("no_users"));
  $$("#ut [data-f]").forEach(s=>s.onchange=async()=>{
    try{await API.updateUser(s.dataset.id,{[s.dataset.f]:s.value});toast(t("saved"))}catch(e){toast(tErr(e))}
    USERS=await API.users();draw();
  });
  $$("#ut [data-ua]").forEach(b=>b.onclick=async()=>{
    const u=USERS.find(x=>x.id===b.dataset.id);
    try{
      if(b.dataset.ua==="pw"){const p=prompt(t("new_pw_prompt",{n:u.name}));if(!p)return;await API.resetPassword(u.id,p);toast(t("pw_done"))}
      else if(b.dataset.ua==="dis")await API.updateUser(u.id,{disabled:!u.disabled});
      else if(b.dataset.ua==="del"){if(!confirm(t("del_user_confirm",{n:u.name})))return;await API.deleteUser(u.id)}
      USERS=await API.users();draw();
    }catch(e){toast(tErr(e))}
  });
}
/* waiting for approval + password-reset requests */
async function queues(){
  let box=$("#queues");if(!box){box=document.createElement("section");box.id="queues";box.className="card";$("#main").insertBefore(box,$("#main").children[1])}
  const [pend,reqs]=[USERS.filter(u=>u.pending),await API.resetRequests().catch(()=>[])];
  box.hidden=!pend.length&&!reqs.length&&!box.dataset.temp;
  box.innerHTML=(box.dataset.temp?`<div class="card accent" role="status"><b>Temporary password for ${esc(box.dataset.who)}:</b> <code style="font-size:1.1rem">${esc(box.dataset.temp)}</code><p class="muted">Shown once. They must choose a new password when they sign in.</p></div>`:"")
   +(pend.length?`<h3>Waiting for approval (${pend.length})</h3>${pend.map(u=>`<div class="row" style="align-items:center"><span><b>${esc(u.name)}</b> <span class="muted">${esc(u.email)} · ${esc(u.grade||"")}</span></span><span class="sp"></span><button class="sm" data-ap="${u.id}">Approve</button><button class="danger sm" data-rj="${u.id}">Reject</button></div>`).join("")}`:"")
   +(reqs.length?`<h3>Password reset requests (${reqs.length})</h3>${reqs.map(r=>`<div class="row" style="align-items:center"><span><b>${esc(r.name)}</b> <span class="muted">${esc(r.email)} · ${esc(r.role)} · ${fmtDate(r.at)}</span></span><span class="sp"></span><button class="sm" data-tp="${r.uid}" data-rid="${r.id}" data-nm="${esc(r.name)}">Give temporary password</button><button class="ghost sm" data-dm="${r.id}">Dismiss</button></div>`).join("")}`:"");
  box.querySelectorAll("[data-ap]").forEach(b=>b.onclick=async()=>{try{await API.updateUser(b.dataset.ap,{approve:true});USERS=await API.users();draw();queues()}catch(e){toast(tErr(e))}});
  box.querySelectorAll("[data-rj]").forEach(b=>b.onclick=async()=>{if(!confirm("Reject and delete this account?"))return;try{await API.deleteUser(b.dataset.rj);USERS=await API.users();draw();queues()}catch(e){toast(tErr(e))}});
  box.querySelectorAll("[data-dm]").forEach(b=>b.onclick=async()=>{try{await API.dismissReset(b.dataset.dm);queues()}catch(e){toast(tErr(e))}});
  box.querySelectorAll("[data-tp]").forEach(b=>b.onclick=async()=>{try{const r=await API.resetPassword(b.dataset.tp);await API.dismissReset(b.dataset.rid);box.dataset.temp=r.temp;box.dataset.who=b.dataset.nm;await queues()}catch(e){toast(tErr(e))}});
}
async function links(){const l=await API.parentLinks();$("#pl_l").innerHTML=l.length?`<ul>${l.map(x=>`<li>${esc(x.pn)} (${esc(x.pe)}) → ${esc(x.sn)} (${esc(x.se)})</li>`).join("")}</ul>`:'<p class="muted">No links yet.</p>'}
boot({roles:"admin",run:async()=>{
  $("#pl_go").onclick=async()=>{$("#pl_e").textContent="";try{await API.parentLink($("#pl_p").value,$("#pl_s").value);toast("Linked");$("#pl_s").value="";links()}catch(e){$("#pl_e").textContent=tErr(e)}};links().catch(()=>{});
  const sync=()=>{$("#nu_gw").hidden=$("#nu_r").value!=="student"};$("#nu_r").onchange=sync;sync();
  $("#uq").oninput=e=>{query=e.target.value.trim();draw()};$("#ur").onchange=e=>{roleF=e.target.value;draw()};
  $("#nu_go").onclick=async()=>{
    $("#nu_er").textContent="";
    try{await busy($("#nu_go"),()=>API.createUser({role:$("#nu_r").value,name:$("#nu_n").value,email:$("#nu_e").value,password:$("#nu_p").value,grade:$("#nu_g").value}));
      toast(t("user_added"));["nu_n","nu_e","nu_p"].forEach(id=>$("#"+id).value="");USERS=await API.users();draw()}
    catch(e){$("#nu_er").textContent=tErr(e)}
  };
  $("#bk_go").onclick=()=>busy($("#bk_go"),async()=>{
    let a=0,s=0;const lines=$("#bulk").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    for(const ln of lines){
      const [name,email,g,password]=ln.split(",").map(x=>x.trim()),grade=GRADES.find(x=>x===g||x==="Grade "+g);
      if(!name||!email||!grade||!password){s++;continue}
      try{await API.createUser({role:"student",name,email,grade,password});a++}catch(e){s++}
    }
    $("#bk_er").textContent=t("bulk_result",{a,s});if(a){USERS=await API.users();draw()}
  });
  onLang(draw);
  await withSkeleton($("#ut"),async()=>{USERS=await API.users()});
  draw();queues();
}});
