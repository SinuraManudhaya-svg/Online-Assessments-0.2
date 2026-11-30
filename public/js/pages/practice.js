/* practice.html — unmarked practice with instant feedback; nothing is sent to the teacher */
"use strict";
let A=null,i=0,right=0,checked=false;
const TXT=q=>q.t==="tf"?"True or false":q.t==="num"?"Type a number":q.t==="short"?"Type your answer":"Choose one";
function draw(){
  if(i>=A.order.length){$("#pq").innerHTML=`<div class="center"><div class="score">${right}<span class="muted" style="font-size:1rem"> / ${A.order.length}</span></div><p>Practice finished. Nothing was recorded.</p><p><button type="button" id="again">Practice again</button> <a class="btn ghost" href="quizzes.html">Back</a></p></div>`;
    $("#again").onclick=async()=>{await load()};return}
  const q=A.questions[A.order[i]];checked=false;
  $("#pq").innerHTML=`<p class="muted">Question ${i+1} of ${A.order.length} · ${TXT(q)}</p><p style="font-size:1.1rem"><b>${esc(q.q)}</b></p>
    ${q.img?`<img src="/api/images/${esc(q.img)}" alt="Picture for this question" style="max-width:100%;max-height:340px;border-radius:10px">`:""}
    <div id="ans">${q.t==="mcq"?q.o.map((o,k)=>`<label class="opt"><input type="radio" name="p" value="${k}"><span>${esc(o)}</span></label>`).join(""):
      q.t==="match"?`<div class="match-box">${q.left.map((l,k)=>`<div class="match-row"><label for="pm${k}">${esc(l)}</label><select id="pm${k}" data-pm="${k}"><option value="">Choose…</option>${q.right.map(r=>`<option value="${esc(r)}">${esc(r)}</option>`).join("")}</select></div>`).join("")}</div>`:
      q.t==="essay"?`<textarea id="pv" rows="7" aria-label="Your answer" placeholder="Write your answer. Practice essays are not marked."></textarea>`:
      q.t==="tf"?[["true","True"],["false","False"]].map(([v,l])=>`<label class="opt"><input type="radio" name="p" value="${v}"><span>${l}</span></label>`).join(""):
      `<input id="pv" type="text" ${q.t==="num"?'inputmode="decimal"':""} autocomplete="off" aria-label="Your answer">`}</div>
    <div id="fb" role="status" aria-live="polite"></div><p><button type="button" id="chk">Check answer</button> <button type="button" class="ghost" id="nxt" hidden>Next</button></p>`;
  $("#chk").onclick=async()=>{
    let v;if(q.t==="mcq"){const r=document.querySelector('input[name="p"]:checked');if(!r)return toast("Choose an answer first");v=+r.value}
    else if(q.t==="tf"){const r=document.querySelector('input[name="p"]:checked');if(!r)return toast("Choose an answer first");v=r.value==="true"}
    else if(q.t==="match")v=$$("[data-pm]").map(x=>x.value||null);
    else v=$("#pv").value;
    try{const r=await API.practiceCheck(A.id,A.order[i],v);if(r.correct===true)right++;
      $("#fb").innerHTML=`<div class="card ${r.correct?"accent":""}" style="margin:12px 0"><b>${r.correct===null?"Essay noted":r.correct?"✓ Correct":r.partial>0?"Partly right ("+Math.round(r.partial*100)+"%)":"✗ Not quite"}</b>${r.correct===true?"":`<p>Right answer: <b>${esc(r.answer)}</b></p>`}${r.explanation?`<p class="muted">${esc(r.explanation)}</p>`:""}</div>`;
      $("#chk").hidden=true;$("#nxt").hidden=false;$("#nxt").focus();$$("#ans input").forEach(x=>x.disabled=true)}catch(e){toast(tErr(e))}};
  $("#nxt").onclick=()=>{i++;draw()};
}
async function load(){A=await API.practice(PARAMS.get("id"));A.id=PARAMS.get("id");i=0;right=0;$("#pt").textContent="Practice: "+A.title;draw()}
boot({roles:"student",run:async()=>{try{await load()}catch(e){$("#pq").innerHTML=emptyHTML("📝",tErr(e))}}});
