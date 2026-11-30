/* attempt-review.html — teacher/admin view of one finished attempt: timeline, per-question marks, camera pictures, appeal and decision */
"use strict";
const ID=PARAMS.get("id");let R=null,SN=[];
const EVN={blur:"Left the page",tab:"Switched tab",copy:"Copied",paste:"Pasted",cut:"Cut",ctx:"Right-click",print:"Print",fs:"Left full screen",dev:"Developer tools",noface:"No face seen",multiface:"More than one face",reload:"Reloaded the page",keys:"Blocked shortcut"};
const mmss=s=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
function draw(){
  $("#back").href="assessment-results.html?id="+R.aid;
  const sc=R.total?Math.round(100*R.score/R.total):0;
  $("#rv").innerHTML=`<div class="page-head"><h1>${esc(R.student)}</h1><span class="sp"></span>${integPill(R.integrity)}</div>
    <p class="muted">${esc(R.title)} · ${esc(R.grade||"")} · finished ${fmtDate(R.end)} · <b>${R.score}/${R.total}</b> (${sc}%)${R.status==="terminated"?' · <span class="pill bad">Auto-ended</span>':""}</p>
    ${R.appeal?`<section class="card accent"><h3>Student's appeal</h3><p>${esc(R.appeal.message)}</p><p class="muted">${fmtDate(R.appeal.at)}</p></section>`:""}
    <section class="card"><h3>Integrity decision</h3>${R.review?`<p><span class="pill ${R.review.decision==="dismissed"?"ok":"bad"}">${R.review.decision==="dismissed"?"Flag dismissed":"Flag upheld"}</span> ${esc(R.review.note||"")} <span class="muted">by ${esc(R.review.by||"")}</span></p>`:'<p class="muted">No decision yet.</p>'}
      <form id="decF" class="row" style="flex-wrap:wrap;align-items:end"><div style="flex:1;min-width:220px"><label for="dn">Note (required)</label><input id="dn" maxlength="500"></div>
      <button type="button" class="ghost" data-dec="dismissed">Dismiss flag</button><button type="button" class="danger" data-dec="upheld">Uphold flag</button>${R.review?'<button type="button" class="ghost sm" data-dec="none">Clear decision</button>':""}</form><p class="err" id="decErr" role="alert"></p></section>
    <section class="card"><h3>Timeline</h3>${R.events.length?`<ol class="tl">${R.events.map(e=>`<li class="${e.strong?"strong":""}"><b>${mmss(e.offset)}</b> ${esc(EVN[e.type]||e.type)}${e.detail?` <span class="muted">(${esc(e.detail)})</span>`:""} <span class="pill ${e.strong?"bad":""}">−${e.w}</span></li>`).join("")}</ol>`:'<p class="muted">Nothing unusual was recorded.</p>'}</section>
    ${SN.length?`<section class="card"><h3>Camera pictures</h3><div class="mon-grid">${SN.map(s=>`<figure class="mon-tile"><img loading="lazy" src="/api/snaps/${esc(R.id)}/${s.n}" alt="Camera picture"><figcaption class="meta">${new Date(s.ts).toLocaleTimeString()}</figcaption></figure>`).join("")}</div></section>`:""}
    <section class="card"><h3>Answers and marks</h3>${R.questions.map((x,i)=>`<div class="qb"><b>${i+1}. ${esc(x.q)}</b> <span class="pill">${x.marks}/${x.max}</span>
      <p>Answer: <b>${esc(x.answer||"— none —")}</b><br><span class="muted">Correct: ${esc(x.key||"")}</span></p>
      ${x.rubric&&x.rubric.length?`<div class="row" style="align-items:end;flex-wrap:wrap">${x.rubric.map((r,k)=>`<div><label for="rb${i}_${k}">${esc(r.c)} (0–${r.m})</label><input id="rb${i}_${k}" type="number" min="0" max="${r.m}" value="${x.parts?x.parts[k]:""}" style="width:90px"></div>`).join("")}<div style="flex:1;min-width:160px"><label for="mn${i}">Note</label><input id="mn${i}" value="${esc(x.note||"")}" maxlength="300"></div><button type="button" class="sm" data-rub="${x.qi}" data-i="${i}">Save rubric marks</button>${x.needsMarking?'<span class="pill warn">Needs marking</span>':""}</div>`:`
      <div class="row" style="align-items:end;flex-wrap:wrap"><div><label for="mk${i}">Marks (0–${x.max})</label><input id="mk${i}" type="number" min="0" max="${x.max}" value="${x.adjusted??""}" placeholder="${x.auto}" style="width:90px"></div>
      <div style="flex:1;min-width:180px"><label for="mn${i}">Note</label><input id="mn${i}" value="${esc(x.note||"")}" maxlength="300"></div>
      <button type="button" class="ghost sm" data-mk="${x.qi}" data-i="${i}">Save mark</button>${x.needsMarking?'<span class="pill warn">Needs marking</span>':""}</div>`}</div>`).join("")}</section>`;
  $$("[data-rub]").forEach(b=>b.onclick=async()=>{const i=+b.dataset.i,x=R.questions[i];try{await API.markRubric(ID,+b.dataset.rub,x.rubric.map((r,k)=>+$("#rb"+i+"_"+k).value||0),$("#mn"+i).value);toast("Rubric marks saved");await load()}catch(e){toast(tErr(e))}});
  $$("[data-dec]").forEach(b=>b.onclick=async()=>{try{await API.reviewAttempt(ID,b.dataset.dec,$("#dn").value);toast("Saved");await load()}catch(e){$("#decErr").textContent=tErr(e)}});
  $$("[data-mk]").forEach(b=>b.onclick=async()=>{const i=b.dataset.i,v=$("#mk"+i).value;try{await API.markQuestion(ID,+b.dataset.mk,v===""?null:+v,$("#mn"+i).value);toast("Mark saved");await load()}catch(e){toast(tErr(e))}});
}
async function load(){R=await API.attemptReview(ID);SN=await API.snaps(ID).catch(()=>[]);draw()}
boot({roles:["teacher","admin"],run:load});
