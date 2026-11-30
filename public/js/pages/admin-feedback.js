/* admin-feedback.html — read and resolve feedback */
"use strict";
let ROWS=[],filter="all";
function draw(){
  const items=ROWS.filter(f=>filter==="all"||(filter==="done")===!!f.resolved);
  $("#fbList").innerHTML=items.length?items.map(f=>`<article class="card" style="margin:12px 0"><div class="row"><span class="pill gold">${esc(t("fb_c_"+f.category))}</span><span class="pill">${esc(t("r_"+f.role))}</span>${f.rating?`<span class="pill" aria-label="${f.rating}/5">${"★".repeat(f.rating)}</span>`:""}<span class="sp"></span><span class="muted">${esc(fmtDate(f.at))}</span></div>
    <p style="margin:10px 0 4px"><b>${esc(f.name)}</b></p><p style="white-space:pre-wrap">${esc(f.message)}</p>
    <button class="ghost sm" data-id="${esc(f.id)}" data-r="${f.resolved?0:1}">${f.resolved?t("fb_reopen"):t("fb_mark_done")}</button></article>`).join(""):emptyHTML("💬",t("fb_empty"));
  $$("#fbList [data-id]").forEach(b=>b.onclick=async()=>{try{await API.resolveFeedback(b.dataset.id,b.dataset.r==="1");ROWS=await API.feedbackList();draw()}catch(e){toast(tErr(e))}});
}
boot({roles:"admin",run:async()=>{
  $$("#fbFilter .chip").forEach(c=>c.onclick=()=>{filter=c.dataset.f;$$("#fbFilter .chip").forEach(x=>x.setAttribute("aria-pressed",String(x===c)));draw()});
  onLang(draw);
  await withSkeleton($("#fbList"),async()=>{ROWS=await API.feedbackList()});
  draw();
}});
