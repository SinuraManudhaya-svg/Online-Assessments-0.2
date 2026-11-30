/* result.html — score ring and summary for one finished quiz / exam */
"use strict";
let R=null;
function appealHTML(){
  const d=R.review?{upheld:"The flag was kept after review.",dismissed:"The flag was removed after review."}[R.review.decision]:"";
  if(R.review)return `<div class="card" style="margin-top:16px"><b>Teacher's decision</b><p>${esc(d)}</p>${R.review.note?`<p class="muted">${esc(R.review.note)}</p>`:""}</div>`;
  if(R.appeal)return `<div class="card" style="margin-top:16px"><b>Your appeal</b><p class="muted">${esc(R.appeal.message)}</p><p><span class="pill">Waiting for your teacher</span></p></div>`;
  if(!R.flagged)return "";
  return `<form class="card" id="apForm" style="margin-top:16px"><b>Do you think this flag is a mistake?</b><p class="muted">Tell your teacher what happened. You can send one appeal.</p>
    <label for="apMsg">What happened</label><textarea id="apMsg" rows="4" required minlength="10" maxlength="1000"></textarea><p class="err" id="apErr" role="alert"></p><button type="submit" id="apGo">Send appeal</button></form>`;
}
function draw(){
  const p=R.total>0?Math.round(100*R.score/R.total):0;
  $("#rTitle").textContent=R.title||"";
  $("#rCard").innerHTML=`<div class="ring ${pctClass(p)}" id="ring" role="img" aria-label="${p}%"><span>${p}%</span></div>
    <div class="center"><div class="score">${R.score}<span class="muted" style="font-size:1rem"> / ${R.total}</span></div>
    ${R.status==="terminated"?`<p><span class="pill bad">${t("auto_ended_banner")}</span></p>`:""}
    <p class="muted">${t("result_sub",{d:fmtDate(R.end),n:R.nEvents})}</p></div>${R.pending?`<div class="card accent" style="margin-top:16px"><b>${R.pending} essay answer(s) still to be marked.</b> Your score will go up when your teacher marks them.</div>`:""}${appealHTML()}`;
  const f=$("#apForm");if(f)f.onsubmit=async e=>{e.preventDefault();$("#apErr").textContent="";
    try{await busy($("#apGo"),()=>API.appeal(R.id,$("#apMsg").value));toast("Your appeal was sent");R=await API.attemptResult(R.id);draw()}catch(err){$("#apErr").textContent=tErr(err)}};
  if(p>=80&&!R.pending&&R.status!=="terminated"){
    $("#rCard").insertAdjacentHTML("beforeend",`<p class="no-print" style="margin-top:12px"><a class="btn gold" href="certificate.html?id=${encodeURIComponent(R.id)}">🎓 Get your certificate</a></p>`);
    try{if(!sessionStorage.getItem("acc_conf_"+R.id)){sessionStorage.setItem("acc_conf_"+R.id,"1");setTimeout(()=>window.confetti&&confetti(),600)}}catch(e){}}
  requestAnimationFrame(()=>requestAnimationFrame(()=>{const r=$("#ring");if(r)r.style.setProperty("--p",p)}));
}
boot({roles:"student",run:async()=>{R=await API.attemptResult(PARAMS.get("id"));draw();onLang(draw)}});
