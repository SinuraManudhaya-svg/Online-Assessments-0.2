/* login.html — sign in / create student account */
"use strict";
const dest=u=>{const n=PARAMS.get("next");return n&&/^[\w-]+\.html/.test(n)?n:ROLE_HOME[u.role]};
function showTab(which){
  const reg=which==="reg";
  $("#tabLogin").setAttribute("aria-selected",String(!reg));$("#tabReg").setAttribute("aria-selected",String(reg));
  $("#formLogin").hidden=reg;$("#formReg").hidden=!reg;
  $("#formTitle").dataset.i18n=reg?"create_student_acct":"signin";$("#formTitle").textContent=t(reg?"create_student_acct":"signin");
}
function initForgot(){
  const f=$("#formForgot");
  $("#forgotBtn").onclick=()=>{$("#formLogin").hidden=true;f.hidden=false;$("#fe").value=$("#le").value;$("#fe").focus()};
  $("#forgotBack").onclick=()=>{f.hidden=true;$("#formLogin").hidden=false};
  f.onsubmit=async e=>{e.preventDefault();$("#errForgot").textContent="";$("#okForgot").textContent="";
    try{await busy($("#forgotGo"),()=>API.requestPasswordReset($("#fe").value));$("#okForgot").textContent="If that email has an account, the administrator has been told. Please ask them for your temporary password."}catch(err){$("#errForgot").textContent=tErr(err)}};
  if(PARAMS.get("expired"))$("#errLogin").textContent="You were signed out because you were away for a while. Please sign in again.";
}
async function submit(form,btn,errEl,call){
  errEl.textContent="";
  try{await busy(btn,async()=>{const u=await call();goto(dest(u))})}catch(e){errEl.textContent=tErr(e)}
}
boot({guest:true,redirect:true,run:async()=>{initForgot();
  const cfg=await API.config();
  if(!cfg.allowRegistration){$("#tabReg").hidden=true;$("#regClosed").hidden=false}
  showTab(PARAMS.get("tab")==="register"&&cfg.allowRegistration?"reg":"login");
  $("#tabLogin").onclick=()=>showTab("login");$("#tabReg").onclick=()=>showTab("reg");
  $("#formLogin").onsubmit=e=>{e.preventDefault();submit(e.target,$("#loginBtn"),$("#errLogin"),()=>API.login($("#le").value,$("#lp").value))};
  API.publicClasses().then(cl=>{if(!cl.length)return;const sel=$("#rg");
    sel.innerHTML=cl.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");sel.dataset.cls="1"}).catch(()=>{});
  $("#formReg").onsubmit=e=>{e.preventDefault();submit(e.target,$("#regBtn"),$("#errReg"),()=>API.register({name:$("#rn").value,email:$("#re").value,password:$("#rp").value,...($("#rg").dataset.cls?{classId:$("#rg").value}:{grade:$("#rg").value})}))};
  if(API.mode==="demo"){
    $("#demoBox").hidden=false;
    $$("#demoBox [data-email]").forEach(b=>b.onclick=()=>{showTab("login");$("#le").value=b.dataset.email;$("#lp").value=b.dataset.pw;$("#formLogin").requestSubmit()});
  }
}});
