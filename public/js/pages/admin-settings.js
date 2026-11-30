/* admin-settings.html — sign-up rules, idle time, integrity thresholds, subjects, backups, school-year rollover */
"use strict";
let ST=null;
const kb=n=>n>1048576?(n/1048576).toFixed(1)+" MB":Math.round(n/1024)+" KB";
async function backups(){const o=await API.offsiteStatus().catch(()=>null);if($("#bkOff"))$("#bkOff").textContent=!o?"":!o.configured?"Off-site copy: not set up (see HOSTING.md: BACKUP_COPY_DIR / BACKUP_UPLOAD_URL).":"Off-site copy: "+(o.last?(o.last.ok?"last sent "+new Date(o.last.at).toLocaleString()+" ("+o.last.done.join(", ")+")":"last attempt FAILED: "+o.last.errs.join("; ")):"waiting for the next backup")+(o.encrypted?" · encrypted":" · NOT encrypted (set BACKUP_ENCRYPT_KEY)");const b=await API.backups();$("#bkList").innerHTML=b.length?`<table><thead><tr><th>File</th><th>Made</th><th>Size</th></tr></thead><tbody>${b.map(x=>`<tr><td>${esc(x.file)}</td><td>${fmtDate(x.at)}</td><td>${kb(x.size)}</td></tr>`).join("")}</tbody></table>`:emptyHTML("💾","No backups yet.")}
async function rollover(){const r=await API.rolloverPreview();$("#roPrev").innerHTML="<p>"+Object.entries(r.counts).filter(([,n])=>n).map(([g,n])=>`${esc(g)}: <b>${n}</b>`).join(" · ")+"</p>"}
boot({roles:"admin",run:async()=>{
  ST=await API.adminSettings();
  $("#schLang").value=ST.language||"en";$("#allowReg").checked=ST.allowRegistration;$("#reqAppr").checked=ST.requireApproval;$("#idle").value=ST.idleMinutes;$("#snapD").value=ST.snapRetainDays;
  $("#thClear").value=ST.integrityClear;$("#thRev").value=ST.integrityReview;$("#subj").value=ST.subjects.join("\n");
  $("#wts").innerHTML=Object.keys(ST.defaultWeights).map(k=>`<div><label for="w_${k}">${esc(k)}</label><input id="w_${k}" type="number" min="0" max="100" value="${ST.weights[k]}" style="width:80px"></div>`).join("");
  $("#saveS").onclick=async()=>{$("#sErr").textContent="";
    const weights={};Object.keys(ST.defaultWeights).forEach(k=>weights[k]=+$("#w_"+k).value);
    try{await busy($("#saveS"),()=>API.setSettings({language:$("#schLang").value,allowRegistration:$("#allowReg").checked,requireApproval:$("#reqAppr").checked,idleMinutes:+$("#idle").value,snapRetainDays:+$("#snapD").value,integrityClear:+$("#thClear").value,integrityReview:+$("#thRev").value,weights,subjects:$("#subj").value.split("\n")}));toast("Settings saved");if($("#schLang").value!==lang){try{$("#schLang").value==="en"?localStorage.removeItem("acc_lang"):localStorage.setItem("acc_lang",$("#schLang").value)}catch(e){}setTimeout(()=>location.reload(),600)}}catch(e){$("#sErr").textContent=tErr(e)}};
  $("#bkGo").onclick=async()=>{try{await busy($("#bkGo"),()=>API.createBackup());toast("Backup made");await backups()}catch(e){toast(tErr(e))}};
  $("#roGo").onclick=async()=>{$("#roErr").textContent="";if(!confirm("Move every student up one grade now?"))return;
    try{const r=await busy($("#roGo"),()=>API.rollover($("#roC").value));toast(r.promoted+" students moved up");$("#roC").value="";await rollover()}catch(e){$("#roErr").textContent=tErr(e)}};
  await Promise.all([backups().catch(()=>{}),rollover().catch(()=>{})]);
}});
