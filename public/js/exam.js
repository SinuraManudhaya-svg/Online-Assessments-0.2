/* ==========================================================================
   exam.js — the exam room (used by take.html)
   Anti-cheating guards, camera check, timer, answer saving and submission.
   The server is the authority: it grades, keeps the clock and ends the exam
   when the warning limit is reached. This file only watches and reports.
   ========================================================================== */
"use strict";
let exam=null;
const showLayer=h=>{$("#layer").innerHTML=h}, hideLayer=()=>{$("#layer").innerHTML=""};

function cleanupMedia(stream){
  if(stream)stream.getTracks().forEach(x=>x.stop());
  try{if(document.fullscreenElement)document.exitFullscreen()}catch(e){}
}

/* ---- 5a. "getting your exam ready" overlay ---- */
function prepOverlay(a){
  const steps=[...(a.camera?["prep_cam"]:[]),"prep_fs","prep_q"];let cur=0;
  const draw=()=>showLayer(`<div class="overlay" role="alertdialog" aria-modal="true" aria-busy="true"><div class="box prep"><h2>${t("prep_title",{x:tt(a.type)})}</h2>
    <ul class="steps">${steps.map((k,i)=>`<li class="${i<cur?"done":i===cur?"now":""}"><span class="mk">${i<cur?"✓":""}</span>${t(k)}</li>`).join("")}</ul><p class="muted">${t("please_wait")}</p></div></div>`);
  draw();return{next(){cur++;draw()},close(){hideLayer()}};
}

async function startExam(a,resuming){
  const setErr=m=>{const e=$("#introErr");if(e)e.textContent=m};
  setErr("");
  const prep=prepOverlay(a);let stream=null;
  if(a.camera){
    try{stream=await navigator.mediaDevices.getUserMedia({video:{width:320,height:240},audio:false})}
    catch(e){prep.close();setErr(t(resuming?"cam_resume":"cam_required"));return}
    prep.next();
  }
  try{if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch(e){}
  prep.next();
  try{
    const r=await API.startAttempt(a.id);prep.close();
    if(r.finished){cleanupMedia(stream);return goto("result.html?id="+r.attemptId,true)}
    runExam(r.assessment,r.attempt,stream);
  }catch(e){prep.close();cleanupMedia(stream);setErr(tErr(e))}
}

function runExam(a,att,stream){
  exam={a,att,i:0,stream,timers:[],cleanup:[],pending:{},saveT:null,skew:(att.now||Date.now())-Date.now()};
  $("#intro").hidden=true;$("#examview").hidden=false;document.body.classList.add("in-exam");window.scrollTo(0,0);
  $("#pv").onclick=()=>{exam.i--;renderExam()};
  $("#nx").onclick=()=>{exam.i++;renderExam()};
  $("#fin").onclick=()=>{
    const un=att.order.filter(i=>!hasAnswer(i)).length;
    if(confirm(un?t("unans_confirm",{n:un}):t("submit_confirm")))finishExam("submitted");
  };
  renderExam();armGuards();
  exam.timers.push(setInterval(tick,1000));
  if(stream)startCamera();
}
const hasAnswer=i=>{const v=exam.att.answers[i];return Array.isArray(v)?v.some(x=>x):v!=null&&v!==""};
const examLeft=()=>exam.att.endsAt-(Date.now()+exam.skew);
function tick(){
  if(!exam)return;const left=examLeft();
  const el=$("#tm");if(el){const s=Math.max(0,Math.ceil(left/1000));el.textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");el.classList.toggle("low",s<=60)}
  if(left<=0&&!exam.finishing){toast(t("time_up"));finishExam("submitted")}
}

/* ---- integrity guards: report to the server, warn the student ---- */
async function flag(type,detail){
  const ex=exam;if(!ex||ex.finishing)return;
  const now=Date.now(),grp=["tab","blur","fs"];
  if(ex.last&&now-ex.last.t<1200&&grp.includes(type)&&grp.includes(ex.last.type))return;   // one leave = one warning
  ex.last={type,t:now};
  const w=WEIGHT[type]||5;ex.att.violations.push({type,at:now,w,detail:detail||""});
  let strong=ex.att.violations.filter(v=>v.w>=8).length,done=strong>=ex.a.maxViolations;
  updateBar();
  try{const r=await API.logEvent(ex.att.id,type,detail);strong=r.strong;done=r.terminated}catch(e){}
  if(exam!==ex||ex.finishing)return;
  const max=ex.a.maxViolations,x=tt(ex.a.type);
  if(done){
    showLayer(`<div class="overlay" role="alertdialog" aria-modal="true"><div class="box"><h2>${t("exam_ended")}</h2><p>${t("ended_text",{n:max,x})}</p></div></div>`);
    setTimeout(()=>finishExam("terminated",true),1800);return;
  }
  if(w>=8){
    showLayer(`<div class="overlay" role="alertdialog" aria-modal="true" aria-labelledby="wt"><div class="box"><h2 id="wt">${t("warn_title",{s:strong,m:max})}</h2><p><b>${esc(t("ev_"+type))}.</b> ${t("recorded")}</p><p>${t("more_end",{n:max-strong,x})}</p><button class="gold" id="ret">${t("return_to",{x})}</button></div></div>`);
    $("#ret").onclick=async()=>{hideLayer();try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch(e){}};
    $("#ret").focus();
  }else toast(t("noted",{e:t("ev_"+type)}));
}
function on(tg,ev,fn,opt){tg.addEventListener(ev,fn,opt);exam.cleanup.push(()=>tg.removeEventListener(ev,fn,opt))}

function armGuards(){
  on(document,"visibilitychange",()=>{if(document.hidden)flag("tab")});
  on(window,"blur",()=>setTimeout(()=>{if(exam&&!document.hasFocus()&&!document.hidden)flag("blur")},250));
  on(document,"fullscreenchange",()=>{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)flag("fs")});
  on(document,"contextmenu",e=>{e.preventDefault();flag("ctx")});
  on(document,"copy",e=>{e.preventDefault();flag("copy")});
  on(document,"cut",e=>{e.preventDefault();flag("copy")});
  on(document,"paste",e=>{e.preventDefault();flag("paste",((e.clipboardData&&e.clipboardData.getData("text"))||"").length+" characters blocked")});
  on(document,"dragstart",e=>e.preventDefault());
  on(document,"drop",e=>{e.preventDefault();flag("paste","drag-and-drop blocked")});
  on(document,"keydown",e=>{
    const k=e.key.toLowerCase(),c=e.ctrlKey||e.metaKey;
    if(k==="printscreen"){flag("key","PrintScreen");try{navigator.clipboard.writeText("")}catch(_){}e.preventDefault();return}
    if(k==="f12"||(c&&e.shiftKey&&["i","j","c"].includes(k))||(c&&["u","s","p","c","v","x","f"].includes(k))){e.preventDefault();flag("key",(c?"Ctrl+":"")+(e.shiftKey?"Shift+":"")+e.key)}
    else if(e.altKey&&k==="tab")flag("key","Alt+Tab");
  },true);
  on(document,"input",e=>{                                   // big text that was not typed = pasted/auto-filled
    if(!e.target.matches||!e.target.matches("textarea,input[type=text]"))return;
    const len=e.target.value.length,prev=+e.target.dataset.len||0;
    if(len-prev>25&&e.inputType!=="insertText")flag("bulk",(len-prev)+" characters at once");
    e.target.dataset.len=len;
  });
  on(window,"offline",()=>flag("offline"));
  on(window,"beforeunload",e=>{e.preventDefault();e.returnValue=""});
  exam.timers.push(setInterval(()=>{                          // docked developer-tools heuristic
    if(!exam)return;const dw=window.outerWidth-window.innerWidth,dh=window.outerHeight-window.innerHeight;
    if(!document.fullscreenElement&&(dw>260||dh>320)&&Date.now()-(exam.devAt||0)>30000){exam.devAt=Date.now();flag("dev",`gap ${dw}×${dh}px`)}
  },2000));
}
function startCamera(){
  const v=document.createElement("video");v.className="cam";v.muted=true;v.playsInline=true;v.srcObject=exam.stream;v.setAttribute("aria-label","Camera preview");v.play().catch(()=>{});
  document.body.appendChild(v);exam.cleanup.push(()=>v.remove());
  let det=null;try{det=("FaceDetector" in window)?new FaceDetector({fastMode:true,maxDetectedFaces:3}):null}catch(e){}
  const cv=document.createElement("canvas");cv.width=240;cv.height=180;
  const snap=()=>{try{if(!exam||v.readyState<2)return;cv.getContext("2d").drawImage(v,0,0,240,180);
    const d=cv.toDataURL("image/jpeg",.5).split(",")[1];API.sendSnap(exam.att.id,d).catch(()=>{})}catch(e){}};
  exam.cleanup.push(LIVE.student(exam.att.id,exam.stream));
  setTimeout(snap,1500);exam.timers.push(setInterval(snap,12000));      // a small picture every 12 seconds for the teacher's live monitor
  let miss=0;
  exam.timers.push(setInterval(async()=>{
    if(!exam)return;
    if(!exam.stream.getVideoTracks().some(x=>x.readyState==="live"&&x.enabled)){flag("noface","camera turned off");return}
    if(!det||v.readyState<2)return;
    try{const f=await det.detect(v);if(f.length===0){if(++miss>=2){flag("noface");miss=0}}else{miss=0;if(f.length>1)flag("multiface",f.length+" faces")}}catch(e){}
  },3000));
}

/* ---- answers are saved to the server while the student works ---- */
function saveInd(state){
  let el=document.getElementById("saveInd");
  if(!el){el=document.createElement("div");el.id="saveInd";el.setAttribute("role","status");el.setAttribute("aria-live","polite");
    el.style.cssText="position:fixed;left:12px;bottom:12px;z-index:50;padding:6px 12px;border-radius:99px;font:500 .8rem var(--small);background:#0b0f0c;color:#fff;border:1px solid rgba(255,255,255,.25)";document.body.appendChild(el)}
  el.textContent={saved:"✓ Answers saved",saving:"Saving…",offline:"⚠ Offline – your answers are kept here and will be sent when the connection returns"}[state];
  el.style.background=state==="offline"?"#8a1f11":"#0b0f0c";
}
/* answers are kept in a queue; failed saves are retried until they go through (the exam page stays usable offline) */
function queueSave(qi,value,now){
  const ex=exam;ex.pending[qi]=value;ex.unsent=ex.unsent||{};ex.unsent[qi]=value;clearTimeout(ex.saveT);saveInd("saving");
  if(now)flushSaves();else ex.saveT=setTimeout(flushSaves,500);
}
async function flushSaves(){
  const ex=exam;if(!ex||ex.flushing)return;ex.flushing=true;let retry=false;
  try{
    while(exam===ex&&ex.unsent&&Object.keys(ex.unsent).length){
      const k=Object.keys(ex.unsent)[0],v=ex.unsent[k];
      try{await API.saveAnswer(ex.att.id,+k,v);if(ex.unsent[k]===v)delete ex.unsent[k]}
      catch(e){if(e&&e.status&&e.status<500&&e.status!==429){delete ex.unsent[k];continue}      // the server refused it (e.g. time is up): do not retry forever
        saveInd("offline");retry=true;clearTimeout(ex.retryT);ex.retryT=setTimeout(()=>{ex.flushing=false;flushSaves()},4000);return}
    }
    if(exam===ex)saveInd("saved");
  }finally{if(!retry)ex.flushing=false}
}
window.addEventListener("online",()=>{if(exam){exam.flushing=false;flushSaves()}});

async function finishExam(status,serverDone){
  const ex=exam;if(!ex||ex.finishing)return;ex.finishing=true;
  ex.timers.forEach(clearInterval);ex.cleanup.forEach(f=>f());cleanupMedia(ex.stream);
  clearTimeout(ex.saveT);
  showLayer(`<div class="overlay" role="alertdialog" aria-modal="true" aria-busy="true"><div class="box prep" style="text-align:center"><span class="spin" aria-hidden="true"></span><h2 style="margin-top:14px">${t("submitting")}</h2><p class="muted">${t("please_wait")}</p></div></div>`);
  try{
    await Promise.all(Object.keys(ex.pending).map(k=>API.saveAnswer(ex.att.id,+k,ex.pending[k]).catch(()=>{})));
    if(!serverDone){await flushSaves().catch(()=>{});await API.submit(ex.att.id)}
  }catch(e){}
  goto("result.html?id="+ex.att.id,true);
}

/* ---- drawing the exam ---- */
function updateBar(){
  const el=$("#wn");if(!el||!exam)return;
  const s=exam.att.violations.filter(v=>v.w>=8).length,m=exam.a.maxViolations;
  el.textContent=t("warn_bar",{s,m});el.className="pill "+(s===0?"ok":s>=m-1?"bad":"warn");
}
function renderExam(){
  const {a,att}=exam,qi=att.order[exam.i],q=a.questions[qi],last=exam.i===att.order.length-1;
  const answered=att.order.filter(hasAnswer).length;
  $("#examTitle").textContent=a.title;
  $("#ansCount").textContent=t("answered",{a:answered,n:att.order.length});
  $("#qprog").style.width=Math.round(100*answered/att.order.length)+"%";
  $("#qnav").innerHTML=att.order.map((i,n)=>`<button data-n="${n}" class="${n===exam.i?"cur":""} ${hasAnswer(i)?"done":""}" aria-label="${t("question")} ${n+1}">${n+1}</button>`).join("");
  $("#qbox").innerHTML=`<div class="row"><b>${t("q_of",{i:exam.i+1,n:att.order.length})}</b><span class="sp"></span>${"speechSynthesis" in window?'<button type="button" class="ghost sm" id="ra" aria-label="Read the question aloud">🔊</button>':""}<span class="pill">${t("marks_n",{n:q.m})}</span></div>
    <p style="font-size:1.1rem;margin:.9em 0">${esc(q.q)}</p>
    ${q.img?`<img src="/api/images/${esc(q.img)}" alt="Picture for this question" style="max-width:100%;max-height:360px;border-radius:10px;margin:0 0 1em">`:""}
        ${q.t==="tf"?[[true,"True"],[false,"False"]].map(([v,l])=>`<label class="opt"><input type="radio" name="tf" value="${v}" ${att.answers[qi]===v?"checked":""}><span>${l}</span></label>`).join(""):
    q.t==="match"?`<div class="match-box">${q.left.map((l,k)=>`<div class="match-row"><label for="mt${k}">${esc(l)}</label><select id="mt${k}" data-mi="${k}"><option value="">Choose…</option>${q.right.map(r=>`<option value="${esc(r)}" ${(att.answers[qi]||[])[k]===r?"selected":""}>${esc(r)}</option>`).join("")}</select></div>`).join("")}</div>`:
    q.t==="essay"?`${q.rubric&&q.rubric.length?`<p class="muted">Marks: ${q.rubric.map(r=>esc(r.c)+" ("+r.m+")").join(" · ")}</p>`:""}<textarea id="es" rows="9" maxlength="8000" aria-label="Your answer" placeholder="Write your answer here">${esc(att.answers[qi]??"")}</textarea><div class="muted" id="esc" role="status"></div>`:
    q.t==="num"?`<input type="text" inputmode="decimal" id="sa" autocomplete="off" placeholder="Type a number" value="${esc(att.answers[qi]??"")}">`:
    q.t==="mcq"?att.opt[qi].map(j=>`<label class="opt"><input type="radio" name="o" value="${j}" ${att.answers[qi]===j?"checked":""}><span>${esc(q.o[j])}</span></label>`).join("")
      :`<input type="text" id="sa" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${esc(t("type_answer"))}" value="${esc(att.answers[qi]??"")}">`}`;
  $("#pv").disabled=exam.i===0;$("#nx").hidden=last;$("#fin").hidden=!last;
  $("#fin").textContent=t("submit_x",{x:tt(a.type)});
  updateBar();tick();
  $$("#qnav [data-n]").forEach(b=>b.onclick=()=>{exam.i=+b.dataset.n;renderExam()});
  const ra=$("#ra");if(ra)ra.onclick=()=>window.readAloud&&readAloud(q.q+". "+(q.o?q.o.map((o,k)=>String.fromCharCode(65+k)+". "+o).join(". "):""));
  $$('input[name="tf"]').forEach(r=>r.onchange=()=>{const v=r.value==="true";att.answers[qi]=v;queueSave(qi,v,true);renderExam()});
  $$('input[name="o"]').forEach(r=>r.onchange=()=>{att.answers[qi]=+r.value;queueSave(qi,+r.value,true);renderExam()});
  $$("[data-mi]").forEach(sel=>sel.onchange=()=>{const cur=Array.isArray(att.answers[qi])?att.answers[qi].slice():q.left.map(()=>null);cur[+sel.dataset.mi]=sel.value||null;att.answers[qi]=cur;queueSave(qi,cur,true);
    $$("#qnav [data-n]").forEach((b,n)=>b.classList.toggle("done",hasAnswer(att.order[n])))});
  const es=$("#es");
  if(es){const cnt=()=>{const w=es.value.trim()?es.value.trim().split(/\s+/).length:0;$("#esc").textContent=w+" words"+(q.words?" · aim for about "+q.words:"")};cnt();
    es.oninput=()=>{att.answers[qi]=es.value;queueSave(qi,es.value);cnt()};es.onblur=()=>{$$("#qnav [data-n]").forEach((b,n)=>b.classList.toggle("done",hasAnswer(att.order[n])))}}
  const sa=$("#sa");
  if(sa){sa.dataset.len=sa.value.length;sa.oninput=()=>{att.answers[qi]=sa.value;queueSave(qi,sa.value)};
    sa.onblur=()=>{$$("#qnav [data-n]").forEach((b,n)=>b.classList.toggle("done",hasAnswer(att.order[n])));$("#qprog").style.width=Math.round(100*att.order.filter(hasAnswer).length/att.order.length)+"%"}}
}
