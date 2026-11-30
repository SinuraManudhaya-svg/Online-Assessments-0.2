/* account.html — Settings: profile (name, picture), appearance, password, my data (all roles) */
"use strict";
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}};
const root=document.documentElement;
function resizeToJpeg(file,size=256){return new Promise((ok,no)=>{const fr=new FileReader();         // a data: URL (blob: pictures are blocked by the page's security policy)
  fr.onerror=()=>no(new Error("That file could not be read."));
  fr.onload=()=>{const img=new Image();
    img.onload=()=>{const s=Math.min(img.width,img.height),c=document.createElement("canvas");c.width=c.height=size;
      c.getContext("2d").drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,size,size);ok(c.toDataURL("image/jpeg",.85).split(",")[1])};
    img.onerror=()=>no(new Error("That file is not a picture."));img.src=fr.result};fr.readAsDataURL(file)})}
function drawAvatar(u){const a=$("#accAv");if(u.avatar)a.innerHTML=`<img src="/api/avatar/${u.id}?v=${u.avatar}" alt="">`;else{a.textContent=initials(u.name)}$("#avDel").hidden=!u.avatar}
function marks(){
  const th=LS.get("acc_theme")||"auto",sz=LS.get("acc_size")||"normal";
  $$("#segMode [data-mode]").forEach(b=>b.setAttribute("aria-checked",String(b.dataset.mode===th)));
  $("#langName").textContent=({en:"English",si:"සිංහල (Sinhala)",ta:"தமிழ் (Tamil)"})[lang]||"English";
  $$("#segSize [data-size]").forEach(b=>b.setAttribute("aria-checked",String(b.dataset.size===sz)));
  $("#tgMotion").checked=LS.get("acc_motion")==="reduce";$("#tgSplash").checked=LS.get("acc_splash")==="always";$("#tgRemind").checked=LS.get("acc_remind")!=="off";
}
const COVERS=[["Green","linear-gradient(120deg,#14683a,#2f9e5f)"],["Gold","linear-gradient(120deg,#c99a00,#f2c230)"],["Ocean","linear-gradient(120deg,#1457b8,#38bdf8)"],["Sunset","linear-gradient(120deg,#c2410c,#fbbf24)"],["Night","linear-gradient(120deg,#111827,#374151)"]];
function drawCover(u){let k=0;try{k=+localStorage.getItem("acc_cover_"+u.id)||0}catch(e){}const c=COVERS[k]||COVERS[0];$("#cover").style.background=c[1];
  $("#coverPick").innerHTML=COVERS.map((x,i)=>`<button type="button" role="radio" aria-checked="${i===k}" aria-label="${x[0]}" data-cv="${i}" style="width:28px;height:28px;border-radius:50%;border:${i===k?"3px solid currentColor":"1px solid #888"};background:${x[1]}"></button>`).join("");
  $$("[data-cv]").forEach(b=>b.onclick=()=>{try{localStorage.setItem("acc_cover_"+u.id,b.dataset.cv)}catch(e){}drawCover(u)})}
boot({run:async u=>{
  drawCover(u);if(u.role==="student")API.badges().then(b=>{const e=b.badges.filter(x=>x.earned);$("#profBadges").innerHTML=e.length?e.map(x=>`<span title="${esc(x.name)}: ${esc(x.how)}" style="font-size:1.4rem">${x.icon}</span>`).join(" ")+` <span class="muted">${e.length} badge${e.length>1?"s":""} · 🔥 ${b.streak.current}-day streak</span>`:""}).catch(()=>{});
  if(PARAMS.get("force"))$("#forceBox").hidden=false;
  drawAvatar(u);$("#nm").value=u.name;$("#accEmail").textContent=u.email;$("#accRole").textContent=t("r_"+u.role);
  $("#accClassRow").hidden=u.role!=="student";if(u.role==="student"){$("#accClass").textContent=gl(u.grade);$("#dataCard").hidden=false}
  $("#rowRemind").hidden=u.role!=="student";
  $("#avFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;
    try{const d=await resizeToJpeg(f);const r=await API.uploadAvatar(d);u.avatar=r.avatar;drawAvatar(u);toast("Picture updated")}catch(err){toast(tErr(err))}};
  $("#avDel").onclick=async()=>{try{await API.deleteAvatar();u.avatar=0;drawAvatar(u);toast("Picture removed")}catch(err){toast(tErr(err))}};
  $("#nf").onsubmit=async e=>{e.preventDefault();$("#nerr").textContent="";
    try{const r=await busy($("#nbtn"),()=>API.updateName($("#nm").value));u.name=r.name;$("#userName").textContent=r.name.split(" ")[0];if(!u.avatar)drawAvatar(u);toast("Name saved")}catch(err){$("#nerr").textContent=tErr(err)}};
  $$("#segMode [data-mode]").forEach(b=>b.onclick=()=>{const m=b.dataset.mode;if(m==="auto")delete root.dataset.theme;else root.dataset.theme=m;LS.set("acc_theme",m==="auto"?null:m);marks()});
  $$("#segSize [data-size]").forEach(b=>b.onclick=()=>{const z=b.dataset.size;if(z==="normal")delete root.dataset.size;else root.dataset.size=z;LS.set("acc_size",z==="normal"?null:z);marks()});
  $("#tgMotion").onchange=e=>{if(e.target.checked){root.dataset.motion="reduce";LS.set("acc_motion","reduce")}else{delete root.dataset.motion;LS.set("acc_motion",null)}};
  $("#tgSplash").onchange=e=>LS.set("acc_splash",e.target.checked?"always":null);
  $("#tgRemind").onchange=e=>LS.set("acc_remind",e.target.checked?null:"off");
  $("#apReset2").onclick=()=>{["acc_theme","acc_size","acc_motion","acc_splash","acc_remind"].forEach(k=>LS.set(k,null));["theme","size","motion"].forEach(k=>delete root.dataset[k]);marks();toast("Appearance reset")};
  $("#dlRes").onclick=async()=>{try{const r=await API.report(u.id);saveFile("my-results.csv",csvOf([["Date","Subject","Assessment","Type","Score","Out of","Percent"],...r.rows.map(x=>[new Date(x.at).toISOString().slice(0,10),x.subject,x.title,x.type,x.score,x.total,x.pct])]))}catch(err){toast(tErr(err))}};
  $("#outBtn").onclick=async()=>{try{await API.logout()}catch(e){}goto("login.html",true)};
  $("#pf").onsubmit=async e=>{
    e.preventDefault();$("#perr").textContent="";
    if($("#pn").value!==$("#pr").value)return $("#perr").textContent=t("pw_mismatch");
    try{await busy($("#pbtn"),()=>API.changePassword($("#pc").value,$("#pn").value));toast(t("pw_changed"),4000);e.target.reset()}
    catch(err){$("#perr").textContent=tErr(err)}
  };
  marks();
}});
