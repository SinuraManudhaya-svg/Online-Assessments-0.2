/* achievements.html — badges, streak, class leaderboard (opt-in) */
"use strict";
async function board(){const r=await API.leaderboard();$("#lbOn").checked=r.on;
  $("#lb").innerHTML=!r.on?'<p class="muted">Turn this on to see how you compare with your classmates who also joined.</p>':r.rows.length?`<p class="muted">Average of the last 90 days · ${esc(r.scope)}</p><ol>${r.rows.map(x=>`<li${x.me?' style="font-weight:700"':""}>${esc(x.name)} — ${x.avg}% <span class="muted">(${x.n} results)</span></li>`).join("")}</ol>`:'<p class="muted">Nobody has results yet.</p>'}
boot({roles:"student",run:async u=>{
  const b=await API.badges();
  $("#st").innerHTML=`<p style="font-size:1.4rem">🔥 <b>${b.streak.current}</b>-day streak <span class="muted">· best ${b.streak.best} · ${b.done} finished · average ${b.avg==null?"–":b.avg+"%"}</span></p><p class="muted">Finish a quiz or exam each day to keep your streak going.</p>`;
  $("#bd").innerHTML=b.badges.map(x=>`<article class="card badge${x.earned?" got":""}" style="text-align:center;${x.earned?"":"opacity:.45;filter:grayscale(1)"}"><div style="font-size:2.4rem" aria-hidden="true">${x.icon}</div><b>${esc(x.name)}</b><p class="muted">${esc(x.how)}</p><span class="pill ${x.earned?"ok":""}">${x.earned?"Earned":"Locked"}</span></article>`).join("");
  if(b.badges.some(x=>x.earned)&&window.confetti&&!sessionStorage.getItem("acc_conf_ach")){confetti();try{sessionStorage.setItem("acc_conf_ach","1")}catch(e){}}
  $("#lbOn").onchange=async()=>{await API.setLeaderboard($("#lbOn").checked);board()};await board();
}});
