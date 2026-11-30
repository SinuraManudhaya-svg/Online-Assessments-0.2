/* dashboard.html — student home */
"use strict";
let DATA=null;
function draw(){
  const [list,res]=DATA,now=Date.now(),m=a=>a.mine||{};
  list.forEach(a=>{});
  const prog=list.filter(a=>a.type!=="assignment"&&m(a).attempt&&m(a).attempt.status==="in-progress");
  const todo=list.filter(a=>!m(a).attempt&&!m(a).submission&&a.open&&!(a.startAt&&now<a.startAt)&&!(a.endAt&&now>a.endAt)).sort((x,y)=>(x.due||9e15)-(y.due||9e15));
  const ps=res.map(pct).filter(p=>p!=null),av=avg(ps);

  $("#banners").innerHTML=prog.map(a=>`<div class="banner"><b>${t("in_progress",{x:tt(a.type)})}: ${esc(a.title)}</b><span class="sp"></span><a class="btn gold sm" href="take.html?id=${a.id}">${t("resume")}</a></div>`).join("");

  const setStat=(id,v,suf)=>{const el=$(id);if(v==null){el.removeAttribute("data-count");el.textContent="–"}else{el.dataset.count=v;el.dataset.suffix=suf||""}};
  setStat("#stDone",res.length);setStat("#stAvg",av,"%");setStat("#stBest",ps.length?Math.max(...ps):null,"%");setStat("#stTodo",todo.length);
  animateCounts($("#stats"));

  $("#upnext").innerHTML=todo.length?`<div class="grid">${todo.slice(0,4).map(studentCard).join("")}</div>`:emptyHTML("🎉",t("all_caught_up"));

  const subj={};res.forEach(r=>{const p=pct(r);if(r.subject&&p!=null)(subj[r.subject]=subj[r.subject]||[]).push(p)});
  const subs=Object.entries(subj).map(([k,v])=>[k,avg(v)]).sort((x,y)=>y[1]-x[1]);
  $("#subjectsSec").hidden=!subs.length;
  $("#subjects").innerHTML=subs.map(([k,v])=>`<div class="bar"><span>${esc(k)}</span><div class="meter" style="margin:0"><i class="${pctClass(v)}" data-w="${v}" style="width:0"></i></div><b>${v}%</b></div>`).join("");

  $("#recentSec").hidden=!res.length;
  $("#recent").innerHTML=`<div class="grid">${res.slice(0,3).map(resultCard).join("")}</div>`;
  growMeters();
  if(window.heatmap)heatmap($("#heat"),res);if(window.nextCountdown)nextCountdown($("#countdown"),list);
}
boot({roles:"student",run:async u=>{
  $("#avatar").textContent=initials(u.name);
  const hi=()=>{$("#hello").textContent=t("hello",{n:u.name.split(" ")[0]});$("#klass").textContent=gl(u.grade)};
  hi();onLang(()=>{hi();if(DATA)draw()});
  await withSkeleton($("#upnext"),async()=>{DATA=await Promise.all([API.assessments(),API.myResults()])});
  draw();extras(u);
}});
async function extras(u){
  try{if(localStorage.getItem('acc_remind')==='off')return;
    const [list,res,news]=await Promise.all([API.assessments(),API.myResults(),API.announcements().catch(()=>[])]),now=Date.now(),soon=now+3*864e5;
    const due=list.filter(a=>a.open!==false&&!(a.mine&&(a.mine.submission||(a.mine.attempt&&a.mine.attempt.status!=="in-progress")))).map(a=>({a,at:a.type==="assignment"?a.due:a.endAt})).filter(x=>x.at&&x.at>now&&x.at<soon).sort((x,y)=>x.at-y.at);
    const fresh=res.filter(r=>now-r.when<2*864e5);
    const ban=[];
    due.forEach(x=>ban.push(`<div class="banner"><b>⏰ Due soon: ${esc(x.a.title)}</b> <span class="muted">${esc(x.a.subject)} · ${fmtDate(x.at)}</span><span class="sp"></span><a class="btn gold sm" href="${x.a.type==="assignment"?"assignment":"take"}.html?id=${x.a.id}">Open</a></div>`));
    fresh.slice(0,3).forEach(r=>ban.push(`<div class="banner"><b>🎉 New result: ${esc(r.title)}</b><span class="sp"></span><a class="btn ghost sm" href="results.html">See</a></div>`));
    news.slice(0,2).forEach(n=>ban.push(`<div class="banner"><b>📣 ${esc(n.title)}</b> <span class="muted">${esc(n.body.slice(0,90))}${n.body.length>90?"…":""}</span><span class="sp"></span><a class="btn ghost sm" href="announcements.html">Read</a></div>`));
    $("#banners").insertAdjacentHTML("beforeend",ban.join(""));
    const pts=res.filter(r=>r.kind==="attempt"&&r.total>0).sort((a,b)=>a.when-b.when).slice(-12).map(r=>Math.round(100*r.score/r.total));
    if(pts.length>=2){const W=300,H=70,xs=i=>10+i*(W-20)/(pts.length-1),ys=v=>H-8-(v/100)*(H-16);
      const sec=document.createElement("div");sec.innerHTML=`<div class="sec"><h2>Your score trend</h2><span class="sp"></span><a class="btn ghost sm" href="report.html">Report card</a></div><div class="card"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Your last ${pts.length} scores: ${pts.join(", ")} percent"><polyline fill="none" stroke="var(--green,#14683a)" stroke-width="2.5" points="${pts.map((v,i)=>xs(i)+","+ys(v)).join(" ")}"/>${pts.map((v,i)=>`<circle cx="${xs(i)}" cy="${ys(v)}" r="3.5" fill="var(--gold,#f2c230)" stroke="var(--green,#14683a)"/>`).join("")}</svg><p class="muted">Last ${pts.length} results, oldest to newest: ${pts.join("% → ")}%</p></div>`;
      $("#upnext").parentElement.insertBefore(sec,$("#upnext").previousElementSibling)}
  }catch(e){}
}
