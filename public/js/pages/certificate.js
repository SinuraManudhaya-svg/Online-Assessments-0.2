/* certificate.html?id=<attempt> — printable certificate for a good result */
"use strict";
boot({roles:"student",run:async u=>{
  let c;try{c=await API.certificate(PARAMS.get("id")||"")}catch(e){$("#cert").innerHTML=`<div class="card"><h3>No certificate yet</h3><p>${esc(tErr(e))}</p><a class="btn" href="results.html">My results</a></div>`;$("#prt").hidden=true;return}
  $("#cert").innerHTML=`<div class="cert-in"><img src="img/logo.png" alt="" width="90" height="90"><h2>${esc(c.school)}</h2><p class="muted">Certificate of achievement</p><p>This is awarded to</p><h1>${esc(c.student)}</h1><p>for scoring <b>${c.pct}%</b> (${c.score} / ${c.total}) in</p><h3>${esc(c.title)} — ${esc(c.subject)}</h3><p class="muted">${new Date(c.date).toLocaleDateString()}</p></div>`;
  $("#prt").onclick=()=>window.print();if(window.confetti)confetti();
}});
