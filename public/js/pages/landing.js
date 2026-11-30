/* index.html — public home page: menu, role tabs, live integrity demo, counters */
"use strict";

/* ---- live integrity demo: click a "cheating" action and watch the score drop ---- */
const SIM={score:100,strong:0,max:3,over:false,log:[]};
const SIM_EVENTS={tab:15,paste:15,fs:15,ctx:3,key:5};
function simDraw(){
  $("#simNum").textContent=SIM.score;
  const m=$("#simMeter i");m.style.width=SIM.score+"%";m.className=SIM.score>=85?"hi":SIM.score>=60?"mid":"lo";
  $("#simWarn").textContent=t("warn_bar",{s:SIM.strong,m:SIM.max});
  $("#simWarn").className="pill "+(SIM.strong===0?"ok":SIM.strong>=SIM.max-1?"bad":"warn");
  $("#simLog").innerHTML=SIM.log.length?SIM.log.map(e=>`<li><span aria-hidden="true">${e.strong?"⚠️":"ℹ️"}</span><span>${esc(t("ev_"+e.k))} <span class="muted">(−${e.w})</span></span></li>`).join(""):`<li class="muted">${t("sim_empty")}</li>`;
  $("#simEnd").hidden=!SIM.over;
  $$("#simBtns [data-ev]").forEach(b=>b.disabled=SIM.over);
}
function simHit(k){
  if(SIM.over)return;
  const w=SIM_EVENTS[k],strong=w>=8;
  SIM.score=Math.max(0,SIM.score-w);if(strong)SIM.strong++;SIM.log.unshift({k,w,strong});SIM.log=SIM.log.slice(0,6);
  if(SIM.strong>=SIM.max)SIM.over=true;
  simDraw();
}
function simReset(){SIM.score=100;SIM.strong=0;SIM.over=false;SIM.log=[];simDraw()}

/* ---- role tabs ---- */
function roleTab(name){
  $$("#roleTabs [role=tab]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.role===name)));
  $$("[data-panel]").forEach(p=>{p.hidden=p.dataset.panel!==name});
}

/* ---- ticking clock in the hero card ---- */
function startMockClock(){
  let s=24*60+59;const el=$("#mockTm");
  setInterval(()=>{s=s>0?s-1:24*60+59;el.textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")},1000);
}

boot({guest:true,run:async u=>{
  initReveal();startMockClock();
  $("#menuBtn").onclick=()=>{const o=$("#lpNav").classList.toggle("open");$("#menuBtn").setAttribute("aria-expanded",String(o))};
  $$("#lpNav a").forEach(a=>a.addEventListener("click",()=>$("#lpNav").classList.remove("open")));
  $$("#roleTabs [role=tab]").forEach(b=>b.onclick=()=>roleTab(b.dataset.role));roleTab("student");
  $$("#simBtns [data-ev]").forEach(b=>b.onclick=()=>simHit(b.dataset.ev));$("#simReset").onclick=simReset;
  simDraw();onLang(simDraw);
  if(u){ // already signed in: swap the sign-in buttons for a dashboard link
    $$("[data-guest]").forEach(e=>e.hidden=true);$$("[data-authed]").forEach(e=>{e.hidden=false;e.href=ROLE_HOME[u.role]});
  }
  const strip=$("#strip");
  if("IntersectionObserver" in window){const io=new IntersectionObserver(es=>{if(es[0].isIntersecting){animateCounts(strip);io.disconnect()}},{threshold:.4});io.observe(strip)}
  else animateCounts(strip);
}});

/* live school numbers and public news (no sign-in needed) */
(async()=>{try{
  const st=await (await fetch("/api/public/stats")).json();
  if(st&&st.students!=null){[["psS",st.students],["psT",st.teachers],["psA",st.assessments],["psR",st.attempts]].forEach(([i,v])=>{const e=document.getElementById(i);if(e)e.dataset.count=v});
    const sec=document.getElementById("schoolStrip");sec.hidden=false;if(window.animateCounts)animateCounts(sec)}
  const nw=await (await fetch("/api/public/news")).json();
  if(Array.isArray(nw)&&nw.length){document.getElementById("newsSec").hidden=false;document.getElementById("newsList").innerHTML=nw.map(n=>`<article class="card"><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p><p class="muted">${new Date(n.created).toLocaleDateString()}</p></article>`).join("")}
}catch(e){}})();
