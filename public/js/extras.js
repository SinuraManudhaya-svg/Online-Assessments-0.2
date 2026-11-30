/* extras.js — shared extras loaded on every signed-in page: notification bell, "/" search, confetti, read-aloud, heatmap, countdown */
"use strict";
/* ---- confetti (respects "reduce motion") ---- */
window.confetti=function(){
  if(matchMedia("(prefers-reduced-motion:reduce)").matches||document.documentElement.dataset.motion==="off")return;
  const c=document.createElement("canvas");c.setAttribute("aria-hidden","true");c.style.cssText="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999";
  c.width=innerWidth;c.height=innerHeight;document.body.appendChild(c);const x=c.getContext("2d"),cols=["#14683a","#f2c230","#2f6f9f","#c0392b","#ffffff"],P=[];
  for(let i=0;i<110;i++)P.push({x:Math.random()*c.width,y:-20-Math.random()*c.height*.4,vx:(Math.random()-.5)*4,vy:2+Math.random()*4,s:5+Math.random()*6,r:Math.random()*6,vr:(Math.random()-.5)*.3,c:cols[i%cols.length]});
  const t0=performance.now();(function f(t){x.clearRect(0,0,c.width,c.height);P.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.05;p.r+=p.vr;x.save();x.translate(p.x,p.y);x.rotate(p.r);x.fillStyle=p.c;x.fillRect(-p.s/2,-p.s/3,p.s,p.s*.6);x.restore()});
    if(t-t0<2600)requestAnimationFrame(f);else c.remove()})(t0);
};
/* ---- read aloud ---- */
window.readAloud=function(text){
  if(!("speechSynthesis" in window))return false;speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(String(text));u.lang=({si:"si-LK",ta:"ta-LK"})[document.documentElement.lang]||"en-GB";u.rate=.95;speechSynthesis.speak(u);return true};
/* ---- heatmap: subject x month, average % ---- */
window.heatmap=function(el,res){
  const mons=[],now=new Date();for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);mons.push(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"))}
  const g={};res.forEach(r=>{const p=pct(r);if(p==null||!r.subject||!r.when)return;const d=new Date(r.when),m=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");((g[r.subject]||={})[m]||=[]).push(p)});
  const subs=Object.keys(g).sort();if(!subs.length){el.innerHTML='<p class="muted">Your strengths map appears after your first results.</p>';return}
  const col=v=>v>=75?["#14683a","#fff"]:v>=50?["#f2c230","#1a1a1a"]:["#c0392b","#fff"];
  el.innerHTML=`<div style="overflow-x:auto"><table class="heat"><caption class="sr-only">Average percentage by subject and month</caption><thead><tr><th scope="col">Subject</th>${mons.map(m=>`<th scope="col">${m.slice(5)}/${m.slice(2,4)}</th>`).join("")}</tr></thead><tbody>${subs.map(s=>`<tr><th scope="row">${esc(s)}</th>${mons.map(m=>{const v=g[s][m];if(!v)return'<td aria-label="no result">·</td>';const a=Math.round(v.reduce((x,y)=>x+y,0)/v.length),[b,f]=col(a);return`<td style="background:${b};color:${f};text-align:center;border-radius:6px" title="${esc(s)} ${m}: ${a}%">${a}%</td>`}).join("")}</tr>`).join("")}</tbody></table></div>`};
/* ---- countdown to the next exam/quiz that has not started ---- */
window.nextCountdown=function(el,list){
  const n=list.filter(a=>a.type!=="assignment"&&a.startAt&&a.startAt>Date.now()&&!(a.mine&&a.mine.attempt)).sort((a,b)=>a.startAt-b.startAt)[0];
  if(!n){el.innerHTML="";return}
  const draw=()=>{let s=Math.max(0,Math.floor((n.startAt-Date.now())/1000)),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);
    el.innerHTML=`<div class="banner"><b>⏳ Next: ${esc(n.title)}</b><span class="sp"></span><span aria-live="off">${d?d+" d ":""}${h} h ${m} min${d?"":" "+(s%60)+" s"}</span></div>`;};
  draw();clearInterval(el._t);el._t=setInterval(()=>{if(!document.hidden)draw()},1000)};

/* ---- bell + search in the header ---- */
(function(){
  if(typeof U==="undefined"||!U||!document.getElementById("userChip"))return;
  const tb=$("#userChip"),LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
  const mk=(id,label,txt)=>{const b=document.createElement("button");b.className="icon-btn";b.id=id;b.type="button";b.setAttribute("aria-label",label);b.innerHTML=txt;tb.parentNode.insertBefore(b,tb);return b};
  /* search */
  const sb=mk("srchBtn","Search (press /)","🔍");
  const dlg=document.createElement("dialog");dlg.id="srchDlg";dlg.style.cssText="max-width:520px;width:94vw;border-radius:14px;padding:14px;margin-top:8vh";
  dlg.innerHTML='<label for="srchQ"><b>Search pages, students and exams</b></label><input id="srchQ" autocomplete="off" placeholder="Type to search…"><ul id="srchR" role="listbox" style="list-style:none;padding:0;margin:8px 0 0;max-height:50vh;overflow:auto"></ul><p class="muted">Enter opens the top result · Esc closes</p>';
  document.body.appendChild(dlg);let items=[],sel=0,timer=null;
  const pages=()=>$$(".subnav:not([hidden]) a").map(a=>({icon:a.querySelector(".ic")?a.querySelector(".ic").textContent:"📄",text:a.textContent.replace(/\s+/g," ").trim(),href:a.getAttribute("href")}));
  const show=()=>{$("#srchR").innerHTML=items.length?items.map((r,i)=>`<li role="option" aria-selected="${i===sel}"><a href="${esc(r.href)}" style="display:block;padding:8px;border-radius:8px;${i===sel?"background:rgba(20,104,58,.15)":""}">${esc(r.icon)} ${esc(r.text)}</a></li>`).join(""):'<li class="muted" style="padding:8px">No matches</li>'};
  const find=async()=>{const k=$("#srchQ").value.trim().toLowerCase();let p=pages().filter(x=>!k||x.text.toLowerCase().includes(k));let s=[];if(k.length>=2&&U.role!=="parent")try{s=await API.search(k)}catch(e){}items=[...p,...s].slice(0,14);sel=0;show()};
  const open=()=>{dlg.showModal();$("#srchQ").value="";find();$("#srchQ").focus()};
  sb.onclick=open;$("#srchQ").oninput=()=>{clearTimeout(timer);timer=setTimeout(find,200)};
  $("#srchQ").onkeydown=e=>{if(e.key==="ArrowDown"){sel=Math.min(items.length-1,sel+1);show();e.preventDefault()}else if(e.key==="ArrowUp"){sel=Math.max(0,sel-1);show();e.preventDefault()}else if(e.key==="Enter"&&items[sel])location.href=items[sel].href};
  document.addEventListener("keydown",e=>{if(e.key==="/"&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||"")&&!dlg.open&&!e.ctrlKey&&!e.metaKey){e.preventDefault();open()}});
  /* bell */
  const bb=mk("bellBtn","Notifications","🔔<span id='bellN' class='pill bad' style='position:absolute;transform:translate(10px,-12px);min-width:16px;padding:0 4px;font-size:.65rem' hidden></span>");bb.style.position="relative";bb.setAttribute("aria-haspopup","dialog");bb.setAttribute("aria-expanded","false");
  const pan=document.createElement("div");pan.className="ap-panel";pan.id="bellPanel";pan.hidden=true;pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Notifications");document.body.appendChild(pan);
  let list=[];const seen=()=>+LS("acc_bell_"+U.id)||0;
  const paint=()=>{const n=list.filter(x=>x.at>seen()).length,b=$("#bellN");b.hidden=!n;b.textContent=n>9?"9+":n;bb.setAttribute("aria-label","Notifications"+(n?`, ${n} new`:""));
    pan.innerHTML=`<h3>Notifications</h3>${list.length?`<ul style="list-style:none;padding:0;margin:0">${list.map(x=>`<li><a href="${esc(x.href)}" style="display:block;padding:8px 4px;border-bottom:1px solid rgba(128,128,128,.25);${x.at>seen()?"font-weight:700":""}">${esc(x.icon)} ${esc(x.text)}</a></li>`).join("")}</ul>`:'<p class="muted">You are all caught up.</p>'}`};
  const poll=async()=>{try{list=await API.notifications();paint()}catch(e){}};
  bb.onclick=e=>{e.stopPropagation();const o=pan.hidden;pan.hidden=!o;bb.setAttribute("aria-expanded",String(o));if(o){const r=bb.getBoundingClientRect();pan.style.top=r.bottom+6+"px";pan.style.right="12px";pan.style.left="auto";poll().then(()=>{LS("acc_bell_"+U.id,String(Date.now()));setTimeout(()=>{$("#bellN").hidden=true},400)})}};
  document.addEventListener("click",e=>{if(!pan.hidden&&!pan.contains(e.target)&&e.target!==bb){pan.hidden=true;bb.setAttribute("aria-expanded","false")}});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!pan.hidden){pan.hidden=true;bb.setAttribute("aria-expanded","false");bb.focus()}});
  poll();setInterval(()=>{if(!document.hidden)poll()},60000);
})();
