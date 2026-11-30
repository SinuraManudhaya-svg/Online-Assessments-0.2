/* study.html — planner + flashcards from the questions the student missed */
"use strict";
let CARDS=[],I=0,FLIP=false;
function card(){const c=CARDS[I];if(!c){$("#fc").innerHTML=emptyHTML("🎉","No missed questions to review. Great work!");return}
  $("#fc").innerHTML=`<p class="muted">Card ${I+1} of ${CARDS.length} · ${esc(c.subject)} · ${esc(c.title)}</p>
  <button type="button" class="flash" id="fl" aria-live="polite" style="width:100%;min-height:150px;text-align:left;padding:16px;border-radius:14px">${FLIP?`<b>Answer:</b> ${esc(c.key)}<br><span class="muted">You wrote: ${esc(c.yours||"(blank)")}</span>${c.e?`<br>${esc(c.e)}`:""}`:`<b>${esc(c.q)}</b>${c.options?`<br>${c.options.map((o,i)=>String.fromCharCode(65+i)+") "+esc(o)).join("<br>")}`:""}<br><span class="muted">Tap to see the answer</span>`}</button>
  <div class="row"><button type="button" class="ghost" id="pv"${I?"":" disabled"}>Previous</button><button type="button" id="nx"${I<CARDS.length-1?"":" disabled"}>Next</button></div>`;
  $("#fl").onclick=()=>{FLIP=!FLIP;card();$("#fl").focus()};$("#pv").onclick=()=>{I--;FLIP=false;card()};$("#nx").onclick=()=>{I++;FLIP=false;card()}}
boot({roles:"student",run:async u=>{
  const r=await API.mistakes();CARDS=r.cards;
  $("#pl").innerHTML=r.plan.length?`<ul>${r.plan.map(p=>`<li><b>${esc(p.subject)}</b>: ${p.mistakes} missed question${p.mistakes>1?"s":""} to review${p.next?` — next: ${esc(p.next.title)} on ${new Date(p.next.at).toLocaleDateString()}`:""}</li>`).join("")}</ul>`:'<p class="muted">Nothing to revise yet. Finish a quiz or exam and your plan appears here.</p>';
  card();
}});
