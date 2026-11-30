/* monitor.html — live camera pictures of students who are sitting an exam */
"use strict";
const AID=PARAMS.get("id");let first=true,timer=null;
function draw(r){
  $("#mt").textContent="Live monitor · "+r.assessment.title;
  if(!r.assessment.camera){$("#grid").innerHTML=emptyHTML("📷","This exam does not use the camera.");return}
  const live=r.students.filter(s=>s.status==="in-progress");
  $("#mnote").textContent=live.length+" sitting now · updated "+new Date().toLocaleTimeString();
  $("#grid").innerHTML=r.students.length?r.students.map(s=>{
    const age=s.snapTs?Math.round((r.now-s.snapTs)/1000):null,stale=s.status==="in-progress"&&(age===null||age>40);
    return `<div class="mon-tile ${s.status==="in-progress"?"":"done"}">${s.snapTs?`<img src="/api/snaps/${esc(s.attempt)}/latest?t=${s.snapTs}" alt="Camera picture of ${esc(s.name)}">`:'<div class="noimg">No picture yet</div>'}
      <div class="meta"><b>${esc(s.name)}</b> ${s.className?`<span class="pill">${esc(s.className)}</span>`:""}<br>
      ${s.status==="in-progress"?`<button type="button" class="sm" data-live="${esc(s.attempt)}" data-n="${esc(s.name)}">Watch live video</button> `:""}${s.status==="in-progress"?(stale?'<span class="pill bad">No picture for '+(age===null?"a while":age+"s")+"</span>":'<span class="pill ok">Live</span>'):'<span class="pill">Finished</span>'}
      <span class="pill ${s.integrity<60?"bad":s.integrity<85?"warn":"ok"}">Integrity ${s.integrity}</span></div></div>`}).join(""):emptyHTML("📷","No one is sitting this exam right now.");
}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-live]");if(b)LIVE.watch(b.dataset.live,b.dataset.n)});
async function tick(){try{draw(await API.monitor(AID,first));first=false}catch(e){$("#mnote").textContent=tErr(e)}}
boot({roles:["teacher","admin"],run:async()=>{if(!AID){$("#grid").innerHTML=emptyHTML("📷","Open this page from an exam card.");return}
  await tick();timer=setInterval(()=>{if(!document.hidden)tick()},5000)}});
