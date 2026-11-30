/* assessment-results.js — teacher / admin: one assessment's results */
"use strict";
let R=null;
function shingles(x){const w=x.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu," ").split(/\s+/).filter(Boolean),s=new Set();for(let i=0;i<=w.length-3;i++)s.add(w.slice(i,i+3).join(" "));return s}
function similarity(a,b){if(!a.size||!b.size)return 0;let n=0;a.forEach(v=>{if(b.has(v))n++});return n/(a.size+b.size-n)}
function draw(){
  const a=R.assessment;let body="";
  $("#rhTitle").textContent=a.title;$("#csvBtn").hidden=!R.rows.length;
  if(R.kind==="assignment"){
    const sh=R.rows.map(s=>shingles(s.text));
    body=R.rows.map((s,i)=>{
      let best=0,who="";sh.forEach((x,j)=>{if(i!==j){const v=similarity(sh[i],x);if(v>best){best=v;who=R.rows[j].name}}});
      const p=Math.round(best*100),pr=s.text.length?Math.min(100,Math.round(100*s.pasted/s.text.length)):0;
      return `<div class="card" style="margin:12px 0"><div class="row"><b>${esc(s.name)}</b><span class="sp"></span>
        <span class="pill ${p>=50?"bad":p>=25?"warn":"ok"}">${t("similarity",{p})}${p>=25?" "+t("with_x",{n:esc(who)}):""}</span><span class="pill ${pr>=50?"bad":pr>=20?"warn":"ok"}">${t("pasted_pct",{p:pr})}</span></div>
        <details><summary>${t("read_sub")}</summary><p style="white-space:pre-wrap">${esc(s.text)}</p></details>
        <div class="two"><div><label for="m${s.id}">${t("marks_max",{m:a.maxMarks})}</label><input id="m${s.id}" type="number" min="0" max="${a.maxMarks}" value="${s.marks??""}"></div>
        <div><label for="f${s.id}">${t("feedback")}</label><input id="f${s.id}" value="${esc(s.feedback||"")}"></div></div>
        <button class="sm" style="margin-top:12px" data-g="${s.id}">${t("save_grade")}</button></div>`}).join("")||emptyHTML("📭",t("no_subs"));
  }else{
    body=R.rows.length?`<div class="card scroll"><table><thead><tr><th>${t("th_student")}</th><th>${t("th_score")}</th><th>${t("th_integrity")}</th><th>${t("th_events")}</th><th></th></tr></thead><tbody>${R.rows.map(x=>`<tr><td>${esc(x.name)}${x.status==="terminated"?`<br><span class="pill bad">${t("auto_ended")}</span>`:""}</td><td>${x.score}/${x.total}</td><td>${integPill(x.integrity)}</td>
      <td><details><summary>${t("n_logged",{n:x.events.length})}</summary>${evList(x.events)}</details></td><td><div class="row"><a class="btn sm" href="attempt-review.html?id=${x.id}">Review</a>${x.appeal&&!x.review?'<span class="pill warn">Appeal</span>':""}<button class="ghost sm" data-rt="${x.id}" data-n="${esc(x.name)}">${t("retake")}</button></div></td></tr>`).join("")}</tbody></table></div>`:emptyHTML("📭",t("no_attempts"));
  }
  let an="";
  try{const A2=AN;
    if(A2&&A2.mean!==null){const mx=Math.max(1,...A2.buckets);
      an=`<section class="card"><h3>How the class did</h3><p class="muted">Average <b>${A2.mean}%</b> · median ${A2.median}% · highest ${A2.high}% · lowest ${A2.low}%${A2.flagged!==undefined?` · ${A2.flagged} flagged`:""}${A2.late!==undefined?` · ${A2.late} late`:""}</p>
      <svg viewBox="0 0 300 90" width="100%" role="img" aria-label="Score distribution in ten bands">${A2.buckets.map((n,i)=>`<rect x="${i*30+3}" y="${80-70*n/mx}" width="24" height="${70*n/mx}" rx="3" fill="var(--green,#14683a)"/><text x="${i*30+15}" y="89" font-size="8" text-anchor="middle" fill="currentColor">${i*10}</text>${n?`<text x="${i*30+15}" y="${77-70*n/mx}" font-size="8" text-anchor="middle" fill="currentColor">${n}</text>`:""}`).join("")}</svg>
      ${A2.questions?`<details open><summary>Question by question</summary><table><thead><tr><th>#</th><th>Question</th><th>Answered</th><th>Correct</th></tr></thead><tbody>${A2.questions.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.q)}</td><td>${x.answered}/${x.shown}</td><td><span class="pill ${x.pctCorrect===null?"":x.pctCorrect<40?"bad":x.pctCorrect<70?"warn":"ok"}">${x.pctCorrect===null?"–":x.pctCorrect+"%"}</span></td></tr>`).join("")}</tbody></table><p class="muted">Questions with a low percentage may be too hard or badly worded.</p></details>`:""}</section>`}
  }catch(e){}
  $("#body").innerHTML=an+body;
  $$("[data-g]").forEach(b=>b.onclick=async()=>{
    const id=b.dataset.g,m=$("#m"+id).value;if(m==="")return toast(t("enter_marks"));
    try{await busy(b,()=>API.grade(id,m,$("#f"+id).value));toast(t("grade_saved"))}catch(e){toast(tErr(e))}
  });
  $$("[data-rt]").forEach(b=>b.onclick=async()=>{
    if(!confirm(t("retake_confirm",{n:b.dataset.n})))return;
    try{await API.resetAttempt(b.dataset.rt);toast(t("retake_done"));await load()}catch(e){toast(tErr(e))}
  });
}
let AN=null;
async function load(){R=await API.assessmentResults(PARAMS.get("id"));AN=await API.analytics(PARAMS.get("id")).catch(()=>null);draw()}
boot({roles:["teacher","admin"],run:async u=>{
  $("#backLink").href=u.role==="admin"?"admin-assessments.html":"teacher.html";
  $("#csvBtn").onclick=()=>{const a=R.assessment;saveFile("results.csv",csvOf(R.kind==="assignment"
    ?[["Student","Marks","Max","Feedback","Pasted characters","Submitted"],...R.rows.map(s=>[s.name,s.marks??"",a.maxMarks,s.feedback||"",s.pasted,new Date(s.at).toISOString()])]
    :[["Student","Score","Total","Status","Integrity","Events","Finished"],...R.rows.map(x=>[x.name,x.score,x.total,x.status,x.integrity,x.events.length,new Date(x.end).toISOString()])]))};
  onLang(()=>R&&draw());
  await withSkeleton($("#body"),load);
}});
