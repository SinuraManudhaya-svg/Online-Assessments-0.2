/* assignment.html — read the task, write the answer, submit */
"use strict";
let A=null,SUB=null;
function draw(){
  $("#aTitle").textContent=A.title;
  $("#aMeta").textContent=`${A.subject} · ${t("due_marks",{d:fmtDate(A.due),m:A.maxMarks})}`;
  $("#aInstr").textContent=A.instructions;
  if(SUB){
    $("#work").innerHTML=`<span class="pill ok">${t("submitted_on",{d:fmtDate(SUB.at)})}</span>${SUB.marks!=null?`<div class="score">${SUB.marks}/${A.maxMarks}</div><p>${esc(SUB.feedback||"")}</p>`:`<p class="muted">${t("wait_teacher")}</p>`}<p style="white-space:pre-wrap">${esc(SUB.text)}</p>`;
    return;
  }
  if(!A.open){$("#work").innerHTML=`<span class="pill">${t("closed")}</span>`;return}
  $("#work").innerHTML=`<label for="at">${t("your_answer")}</label><textarea id="at" style="min-height:240px"></textarea>
    <p class="muted" id="wc">${t("words",{n:0})}</p><p class="muted">${t("own_words")}</p><button id="subm">${t("submit_assign")}</button>`;
  let pasted=0;const ta=$("#at");
  ta.addEventListener("paste",e=>{pasted+=((e.clipboardData&&e.clipboardData.getData("text"))||"").length});
  ta.addEventListener("input",()=>{$("#wc").textContent=t("words",{n:ta.value.trim().split(/\s+/).filter(Boolean).length})});
  $("#subm").onclick=async()=>{
    if(ta.value.trim().split(/\s+/).length<10)return toast(t("min10"));
    if(!confirm(t("confirm_sub_assign")))return;
    try{await busy($("#subm"),()=>API.submitAssignment(A.id,ta.value.trim(),pasted));toast(t("toast_submitted"));SUB=await API.getSubmission(A.id);draw()}catch(e){toast(tErr(e))}
  };
}
boot({roles:"student",run:async()=>{
  A=(await API.assessments()).find(a=>a.id===PARAMS.get("id")&&a.type==="assignment");
  if(!A)return showError(new Error("Not found"));
  SUB=await API.getSubmission(A.id);draw();onLang(draw);
}});
