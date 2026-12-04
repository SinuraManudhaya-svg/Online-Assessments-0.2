/* messages.html — teachers/administrator <-> students */
"use strict";
let WITH=null,PEOPLE=[];
async function threads(){const t=await API.msgThreads();
  $("#mt").innerHTML=t.length?t.map(x=>`<button type="button" class="ghost" style="display:block;width:100%;text-align:left;margin:4px 0" data-u="${esc(x.uid)}"><b>${esc(x.name)}</b> ${x.unread?`<span class="pill warn">${x.unread} new</span>`:""}<br><span class="muted">${esc(x.last)}</span></button>`).join(""):'<p class="muted">No conversations yet.</p>';
  $$("[data-u]").forEach(b=>b.onclick=()=>open(b.dataset.u))}
async function open(id){WITH=id;const r=await API.msgWith(id);$("#mh").textContent=r.with.name;$("#mf").hidden=false;
  $("#mm").innerHTML=r.messages.length?r.messages.map(m=>`<div class="qb" style="${m.mine?"margin-left:20%":"margin-right:20%"}"><span style="white-space:pre-wrap">${esc(m.body)}</span><br><span class="muted">${m.mine?"You":esc(r.with.name)} · ${fmtDate(m.at)}</span></div>`).join(""):'<p class="muted">Say hello.</p>';
  $("#mm").scrollTop=1e9;threads()}
async function people(q){PEOPLE=await API.msgPeople(q);$("#mp").innerHTML=PEOPLE.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} — ${esc(p.role==="student"?(p.grade||"student"):p.role)}</option>`).join("")}
boot({roles:["student","teacher","admin","parent"],run:async u=>{
  await people("");await threads();
  $("#mq").oninput=()=>{clearTimeout($("#mq")._t);$("#mq")._t=setTimeout(()=>people($("#mq").value),300)};
  $("#mp").onchange=()=>open($("#mp").value);
  const id=new URLSearchParams(location.search).get("to");if(id)open(id);
  $("#mf").onsubmit=async e=>{e.preventDefault();$("#me").textContent="";try{await busy($("#mg"),()=>API.msgSend(WITH,$("#mb").value));$("#mb").value="";open(WITH)}catch(x){$("#me").textContent=tErr(x)}};
  setInterval(()=>{if(!document.hidden){threads().catch(()=>{});if(WITH)open(WITH).catch(()=>{})}},15000);
}});



