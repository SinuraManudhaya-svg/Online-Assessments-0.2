/* ==========================================================================
   core.js — helpers and page shell shared by every page
   (utilities, header buttons, toast, loaders, sign-in guard, page boot)
   ========================================================================== */
"use strict";
/* ---------- utilities ---------- */
const $ = (s,r=document)=>r.querySelector(s);
const $$ = (s,r=document)=>[...r.querySelectorAll(s)];
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const fail = m => { throw new Error(m) };
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
const hash = (str,seed=0)=>{let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;for(let i=0;i<str.length;i++){const c=str.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (4294967296*(2097151&h2)+(h1>>>0)).toString(36)};
const shuffle = a => {a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const GRADES=["Grade 6","Grade 7","Grade 8","Grade 9","Grade 10","Grade 11","Grade 12","Grade 13"];
const WEIGHT={tab:15,blur:8,fs:15,paste:15,copy:10,ctx:3,key:5,dev:15,noface:10,multiface:20,reload:2,bulk:15,offline:5};
const integrityOf = evs => Math.max(0,100-(evs||[]).reduce((s,v)=>s+v.w,0));


/* ---------- globals filled in by boot() ---------- */
let API=null, U=null;
const ROLE_HOME={student:"dashboard.html",teacher:"teacher.html",admin:"admin.html",parent:"parent.html"};
const initials=n=>String(n||"").replace(/\(.*?\)/g,"").trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase()||"?";
const pageName=()=>location.pathname.split("/").pop()||"index.html";
const PARAMS=new URLSearchParams(location.search);

/* ---------- toast ---------- */
function toast(msg,ms=2800){
  const x=document.createElement("div");x.className="toast";x.setAttribute("role","status");x.textContent=msg;
  document.body.appendChild(x);setTimeout(()=>x.remove(),ms);
}

/* ---------- CSV download (works on any host; adds the BOM Excel needs for non-English names) ---------- */
async function saveFile(name,text){
  if(!text.startsWith("\ufeff"))text="\ufeff"+text;
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
  a.download=name;document.body.appendChild(a);a.click();a.remove();
}
const csvOf=rows=>{const safe=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};return rows.map(r=>r.map(safe).join(",")).join("\r\n")};

/* ---------- 4. button loader ---------- */
async function busy(btn,fn){
  if(!btn)return fn();
  btn.disabled=true;btn.classList.add("busy");
  try{return await fn()}finally{if(btn.isConnected){btn.disabled=false;btn.classList.remove("busy")}}
}

/* ---------- 3. skeleton loader ---------- */
const skeletonHTML=(n=4)=>`<div class="grid" aria-hidden="true">${Array.from({length:n},()=>'<div class="skel skel-card"></div>').join("")}</div><span class="sr">${t("loading")}</span>`;
async function withSkeleton(el,fn,delay=120){
  const tm=setTimeout(()=>{el.innerHTML=skeletonHTML();el.setAttribute("aria-busy","true")},delay);
  try{return await fn()}finally{clearTimeout(tm);el.removeAttribute("aria-busy")}
}

/* ---------- 2. page loader: shown while the browser moves to another page ---------- */
let navTimer=null,navGuard=null;
function showNavLoader(){
  const el=$("#subload");if(!el)return;
  el.classList.add("on","bar-only");el.setAttribute("aria-hidden","false");
  const txt=$("#slText");if(txt)txt.textContent=t("loading");
  clearTimeout(navTimer);navTimer=setTimeout(()=>el.classList.remove("bar-only"),250);  // spinner card only if it takes a while
  clearTimeout(navGuard);navGuard=setTimeout(hideNavLoader,9000);
}
function hideNavLoader(){
  const el=$("#subload");if(!el)return;clearTimeout(navTimer);clearTimeout(navGuard);
  el.classList.remove("on","bar-only");el.setAttribute("aria-hidden","true");
}
function goto(url,replace){showNavLoader();replace?location.replace(url):location.href=url}
function initLinkLoader(){
  document.addEventListener("click",e=>{
    const a=e.target.closest&&e.target.closest("a[href]");
    if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const h=a.getAttribute("href");
    if(!h||h.startsWith("#")||/^(mailto:|tel:|javascript:)/i.test(h)||a.hasAttribute("download")||(a.target&&a.target!=="_self"))return;
    if(/^[a-z][a-z0-9+.-]*:/i.test(h)&&!h.startsWith(location.origin))return;
    showNavLoader();
  });
  window.addEventListener("pageshow",e=>{if(e.persisted)hideNavLoader()});
}

/* ---------- 1. main loading screen: first visit of a browser session only ---------- */
let splashDone=null;
function startSplash(){
  const sp=$("#splash");if(!sp||!document.documentElement.classList.contains("show-splash")||splashDone)return;
  const pct=$("#spPct"),pg=$("#spPg"),mo=$("#spMotto"),word="Hearken · Memorize · Act",t0=performance.now(),DUR=1900;
  const reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
  splashDone=new Promise(res=>{
    const step=now=>{const k=Math.min(1,(now-t0)/DUR),e=1-Math.pow(1-k,2.2),v=Math.round(e*100);
      pct.textContent=String(v).padStart(2,"0")+"%";pg.style.strokeDashoffset=352*(1-e);
      mo.textContent=word.slice(0,Math.ceil(word.length*Math.min(1,k*1.15)));
      if(k<1)requestAnimationFrame(step);else res()};
    if(reduce){pct.textContent="100%";pg.style.strokeDashoffset=0;mo.textContent=word;setTimeout(res,400)}else requestAnimationFrame(step)});
}
async function endSplash(){
  const sp=$("#splash");
  if(sp&&document.documentElement.classList.contains("show-splash")){
    startSplash();await splashDone;await sleep(250);          // the counter always reaches 100% before the curtain opens
    sp.classList.add("go");
    setTimeout(()=>{document.documentElement.classList.remove("show-splash");sp.classList.remove("go")},900);
  }
  try{sessionStorage.setItem("acc_seen","1")}catch(e){}
}
if(document.readyState!=="loading")startSplash();else document.addEventListener("DOMContentLoaded",startSplash);

/* ---------- appearance: light / dark / auto + colour theme (saved in this browser) ---------- */
const ACCENTS=[["school","#14683a","#f2c230"],["ocean","#1457b8","#38bdf8"],["royal","#5b2fb0","#f2c230"],["sunset","#c2410c","#fbbf24"],["rose","#b0173f","#f2c230"]];
function initAppearance(btn){
  const root=document.documentElement,get=k=>{try{return localStorage.getItem(k)}catch(e){return null}},put=(k,v)=>{try{v?localStorage.setItem(k,v):localStorage.removeItem(k)}catch(e){}};
  const mode=()=>root.dataset.theme||"auto",accent=()=>root.dataset.accent||"school";
  const setMode=m=>{if(m==="auto")delete root.dataset.theme;else root.dataset.theme=m;put("acc_theme",m==="auto"?"":m);sync()};
  const setAccent=a=>{if(a==="school")delete root.dataset.accent;else root.dataset.accent=a;put("acc_accent",a==="school"?"":a);sync()};
  let panel=null;
  const build=()=>{
    panel=document.createElement("div");panel.className="ap-panel";panel.id="apPanel";panel.setAttribute("role","dialog");panel.setAttribute("aria-label",t("appearance"));panel.hidden=true;
    panel.innerHTML=`<h3>${esc(t("appearance"))}</h3>
      <div class="ap-sec"><b id="apModeL">${esc(t("ap_mode"))}</b><div class="ap-modes" role="radiogroup" aria-labelledby="apModeL">${[["light","☀️"],["dark","🌙"],["auto","🖥️"]].map(([m,i])=>`<button type="button" role="radio" data-mode="${m}">${i} ${esc(t("ap_"+m))}</button>`).join("")}</div></div>
      <button type="button" class="ghost sm" id="apReset">${esc(t("ap_reset"))}</button>`;
    document.body.appendChild(panel);
    panel.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
    panel.querySelector("#apReset").onclick=()=>{setMode("auto")};
  };
  function sync(){
    const m=mode(),a=accent();
    if(panel){panel.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-checked",String(b.dataset.mode===m)));}
    const bg=getComputedStyle(root).getPropertyValue("--black").trim(),mt=document.querySelector('meta[name="theme-color"]');if(mt&&bg)mt.content=bg;
  }
  const close=()=>{if(panel){panel.hidden=true;btn.setAttribute("aria-expanded","false")}};
  btn.onclick=e=>{e.stopPropagation();if(!panel)build();const open=panel.hidden;panel.hidden=!open;btn.setAttribute("aria-expanded",String(open));sync();if(open)panel.querySelector('[aria-checked="true"]').focus()};
  document.addEventListener("click",e=>{if(panel&&!panel.hidden&&!panel.contains(e.target)&&e.target!==btn)close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&panel&&!panel.hidden){close();btn.focus()}});
  delete root.dataset.accent;put("acc_accent","");   // the school colours (green and yellow) are fixed
  matchMedia("(prefers-color-scheme:dark)").addEventListener&&matchMedia("(prefers-color-scheme:dark)").addEventListener("change",sync);
  onLang(()=>{if(panel){panel.remove();panel=null}});sync();
}

/* ---------- header: appearance, user, navigation ---------- */
function bindChrome(){
  initAppearance(document.createElement("button"));   // theme, text size etc. are chosen in Settings (account.html); this only keeps the theme in sync
  const lo=$("#logoutBtn");
  if(lo)lo.onclick=async()=>{try{await API.logout()}catch(e){}goto("login.html",true)};
}
function fillChrome(u){
  const nm=$("#userName"),av=$("#userAv"),chip=$("#userChip"),lo=$("#logoutBtn");
  if(u){
    if(nm)nm.textContent=u.name.split(" ")[0];if(av){if(u.avatar)av.innerHTML=`<img src="/api/avatar/${u.id}?v=${u.avatar}" alt="">`;else av.textContent=initials(u.name)}
    if(chip)chip.hidden=false;if(lo)lo.hidden=false;
  }
  const navs=$$(".subnav[data-role]");let shown=false;
  navs.forEach(n=>{const on=u&&n.dataset.role.split(" ").includes(u.role);n.hidden=!on;if(on)shown=true;
    n.querySelectorAll("a").forEach(a=>{const h=(a.getAttribute("href")||"").split("?")[0];if(h===pageName()||(a.dataset.also||"").split(" ").includes(pageName()))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")})});
  if(shown)document.body.classList.add("has-subnav");
  /* too many pages for one row: the ones that do not fit go into a "More" menu */
  function compactNav(){
    const nav=$$(".subnav[data-role]").find(n=>!n.hidden);if(!nav)return;const row=nav.querySelector(".subnav-in");
    const old=row.querySelector(".more");if(old)old.remove();const op=$("#morePanel");if(op)op.remove();
    const links=[...row.querySelectorAll("a")];links.forEach(a=>a.style.display="");
    if(row.scrollWidth<=row.clientWidth+1)return;
    const more=document.createElement("button");more.type="button";more.className="more";more.setAttribute("aria-haspopup","true");more.setAttribute("aria-expanded","false");
    more.innerHTML='<span class="ic" aria-hidden="true">⋯</span><span>'+esc(t("more"))+'</span>';row.appendChild(more);
    const hid=[];
    while(row.scrollWidth>row.clientWidth+1){const vis=links.filter(a=>a.style.display!=="none"&&a.getAttribute("aria-current")!=="page");if(!vis.length)break;const a=vis[vis.length-1];a.style.display="none";hid.unshift(a)}
    const pan=document.createElement("div");pan.id="morePanel";pan.className="ap-panel";pan.hidden=true;pan.setAttribute("role","group");pan.setAttribute("aria-label",t("more"));
    pan.innerHTML=hid.map(a=>`<a href="${esc(a.getAttribute("href"))}" style="display:flex;gap:10px;align-items:center;padding:10px 8px;text-decoration:none;color:inherit;font-weight:600">${a.innerHTML}</a>`).join("");
    document.body.appendChild(pan);
    const close=()=>{pan.hidden=true;more.setAttribute("aria-expanded","false")};
    more.onclick=e=>{e.stopPropagation();const o=pan.hidden;pan.hidden=!o;more.setAttribute("aria-expanded",String(o));if(o){const r=more.getBoundingClientRect();pan.style.left="auto";pan.style.right=Math.max(8,innerWidth-r.right)+"px";if(innerWidth<=760){pan.style.top="auto";pan.style.bottom=(innerHeight-r.top+6)+"px"}else{pan.style.bottom="auto";pan.style.top=r.bottom+4+"px"}}};
    document.addEventListener("click",e=>{if(!pan.hidden&&!pan.contains(e.target)&&e.target!==more)close()});
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!pan.hidden){close();more.focus()}});
  }
  if(shown){compactNav();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(compactNav);let rz;addEventListener("resize",()=>{clearTimeout(rz);rz=setTimeout(compactNav,150)})}
  const db=$("#demoBar");if(db)db.hidden=!(API&&API.mode==="demo");
}
function showError(e){
  const msg=tErr(e);toast(msg,4000);
  const m=$("#main");if(m&&!m.dataset.keep)m.insertAdjacentHTML("afterbegin",`<div class="card accent" role="alert"><p class="err">${esc(msg)}</p></div>`);
}

/* ---------- boot: every page calls this once ----------
   opts.guest     public page (no sign-in needed)
   opts.redirect  with guest: send signed-in users to their dashboard
   opts.roles     roles allowed on this page (otherwise sent to their own home)
   opts.run(u)    the page's own code, called once the user is known            */
async function boot(opts={}){
  document.documentElement.lang=lang;
  applyI18n();bindChrome();
  if(!opts.noLinkLoader)initLinkLoader();
  API=await pickAPI();
  try{U=await API.me()}catch(e){U=null}
  if(opts.guest){
    if(U&&opts.redirect)return goto(PARAMS.get("next")&&/^[\w-]+\.html/.test(PARAMS.get("next"))?PARAMS.get("next"):ROLE_HOME[U.role],true);
  }else{
    if(!U)return goto("login.html?next="+encodeURIComponent(pageName()+location.search),true);
    const roles=[].concat(opts.roles||[]);
    if(roles.length&&!roles.includes(U.role))return goto(ROLE_HOME[U.role],true);
  }
  fillChrome(U);
  if(U&&!opts.guest){const x=document.createElement('script');x.src='js/extras.js';document.head.appendChild(x);await new Promise(r=>{x.onload=x.onerror=r});const pc=document.createElement('link');pc.rel='stylesheet';pc.href='css/polish.css';document.head.appendChild(pc);const px=document.createElement('script');px.src='js/polish.js';document.head.appendChild(px)}
  try{if(opts.run)await opts.run(U)}catch(e){showError(e)}
  await endSplash();
}