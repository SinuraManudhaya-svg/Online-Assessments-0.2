/* ==========================================================================
   ui.js — small rendering helpers used by several pages
   (cards, meters, pills, count-up numbers, scroll reveal)
   ========================================================================== */
"use strict";

const pct=r=>r.kind==="attempt"?(r.total>0?Math.round(100*r.score/r.total):null)
  :(r.marks!=null&&r.maxMarks?Math.round(100*r.marks/r.maxMarks):null);
const pctClass=p=>p>=75?"hi":p>=50?"mid":"lo";
const meter=p=>p==null?"":`<div class="meter" role="img" aria-label="${p}%"><i class="${pctClass(p)}" data-w="${p}" style="width:0"></i></div>`;
const avg=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):null;

/* meters grow from 0 to their value once they are on screen */
function growMeters(root=document){
  requestAnimationFrame(()=>requestAnimationFrame(()=>root.querySelectorAll(".meter i[data-w]").forEach(i=>{i.style.width=i.dataset.w+"%"})));
}
/* numbers count up:  <span data-count="86" data-suffix="%"> */
function animateCounts(root=document){
  const reduce=matchMedia("(prefers-reduced-motion:reduce)").matches;
  root.querySelectorAll("[data-count]").forEach(el=>{
    const to=+el.dataset.count,suf=el.dataset.suffix||"";
    if(reduce||!isFinite(to)){el.textContent=to+suf;return}
    const t0=performance.now(),dur=900;
    const step=now=>{const k=Math.min(1,(now-t0)/dur),e=1-Math.pow(1-k,3);el.textContent=Math.round(to*e)+suf;if(k<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  });
}
/* sections fade in when scrolled to */
function initReveal(){
  const els=document.querySelectorAll(".reveal");
  if(!("IntersectionObserver" in window)){els.forEach(e=>e.classList.add("in"));return}
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}}),{threshold:.12});
  els.forEach(e=>io.observe(e));
}

const emptyHTML=(icon,msg)=>`<div class="card empty"><span class="big" aria-hidden="true">${icon}</span><p>${msg}</p></div>`;

/* ---- student cards ---- */
function studentCard(a){
  const at=a.mine&&a.mine.attempt,sub=a.mine&&a.mine.submission;let action="";
  if(a.type==="assignment")action=(!a.open&&!sub)?`<span class="pill">${t("closed")}</span>`:`<a class="btn" href="assignment.html?id=${a.id}">${sub?t("view_sub"):t("start_x",{x:tt("assignment")})}</a>`;
  else if(at&&at.status!=="in-progress")action=`<a class="btn ghost" href="result.html?id=${at.id}">${t("see_result")}</a>`;
  else if(a.practice)action=a.open?`<a class="btn gold" href="practice.html?id=${a.id}">Practice</a>`:`<span class="pill">${t("closed")}</span>`;
  else if(at)action=`<a class="btn gold" href="take.html?id=${a.id}">${t("resume")}</a>`;
  else if(a.startAt&&Date.now()<a.startAt)action=`<span class="pill warn">${t("opens_on",{d:fmtDate(a.startAt)})}</span>`;
  else if(!a.open||(a.endAt&&Date.now()>a.endAt))action=`<span class="pill">${t("closed")}</span>`;
  else action=`<a class="btn" href="take.html?id=${a.id}">${t("start_x",{x:tt(a.type)})}</a>`;
  return `<article class="card accent lift"><div class="row"><span class="pill gold">${esc(a.subject)}</span><span class="pill">${esc(tt(a.type))}</span>${a.practice?'<span class="pill ok">Practice · not marked</span>':""}<span class="sp"></span>${a.camera?`<span class="pill warn">${t("camera_on")}</span>`:""}</div>
  <h3 style="margin-top:10px">${esc(a.title)}</h3>
  <p class="muted">${a.type==="assignment"?t("due_marks",{d:fmtDate(a.due),m:a.maxMarks}):t("dur_q",{d:a.duration,n:a.nQuestions})}</p>${action}</article>`;
}
function resultCard(r){
  const p=pct(r),done=r.kind==="attempt"?`<div class="score">${r.score}<span class="muted" style="font-size:1rem"> / ${r.total}</span>${p==null?"":`<span class="pct">${p}%</span>`}</div>${meter(p)}${r.status==="terminated"?`<span class="pill bad">${t("ended_warn")}</span>`:""}`
    :(r.marks!=null?`<div class="score">${r.marks}<span class="muted" style="font-size:1rem"> / ${r.maxMarks}</span><span class="pct">${p}%</span></div>${meter(p)}<p class="muted">${esc(r.feedback||"")}</p>`:`<span class="pill warn">${t("wait_grade")}</span>`);
  return `<article class="card lift"><div class="row"><span class="pill gold">${esc(tt(r.type))}</span>${r.subject?`<span class="pill">${esc(r.subject)}</span>`:""}</div><h3 style="margin-top:10px">${esc(r.title)}</h3>${done}
  <p class="muted">${fmtDate(r.when)}</p>${r.kind==="attempt"?`<a class="btn ghost sm" href="result.html?id=${r.id}">${t("details")}</a>`:`<a class="btn ghost sm" href="assignment.html?id=${r.aid}">${t("details")}</a>`}</article>`;
}

/* ---- teacher / admin ---- */
const TH=()=>(typeof API!=="undefined"&&API&&API.cfg&&API.cfg.thresholds)||{clear:85,review:60};   // set by the school (Admin → Settings)
const integPill=n=>{const h=TH();return `<span class="pill ${n>=h.clear?"ok":n>=h.review?"warn":"bad"}">${n>=h.clear?t("clear"):n>=h.review?t("review"):t("flagged")} · ${n}</span>`};
const evList=evs=>`<ul class="log">${(evs||[]).map(v=>`<li>${new Date(v.at).toLocaleTimeString()} · ${esc(t("ev_"+v.type))}${v.detail?" ("+esc(v.detail)+")":""}</li>`).join("")||`<li>${t("no_events")}</li>`}</ul>`;
function assessCard(a,showOwner){
  return `<article class="card accent lift" data-id="${a.id}"><div class="row"><span class="pill gold">${esc(tt(a.type))}</span><span class="pill ${a.open?"ok":""}">${a.open?t("open"):t("closed")}</span></div>
  <h3 style="margin-top:10px">${esc(a.title)}</h3><p class="muted">${esc(a.subject)} · ${esc(gl(a.grade))} · ${t(a.type==="assignment"?"n_subs":"n_attempts",{n:a.count})}${showOwner&&a.owner?` · ${t("owner")}: ${esc(a.owner)}`:""}</p>
  <div class="row"><a class="btn sm" href="assessment-results.html?id=${a.id}">${t("results")}</a>${a.camera?`<a class="btn ghost sm" href="monitor.html?id=${a.id}">Live monitor</a>`:""}<button class="ghost sm" data-act="toggle" data-open="${a.open?1:0}">${a.open?t("close"):t("reopen")}</button><a class="btn ghost sm" href="create.html?copy=${a.id}">${t("duplicate")}</a><a class="btn ghost sm" href="create.html?edit=${a.id}">Edit</a><button class="danger sm" data-act="del">${t("delete")}</button></div></article>`;
}
