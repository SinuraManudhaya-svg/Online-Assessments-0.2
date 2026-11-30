/* take.html — rules screen, then the exam room (exam.js does the heavy lifting) */
"use strict";
let A=null;
function fillIntro(){
  const x=tt(A.type),fsOK=!!document.documentElement.requestFullscreen,at=A.mine&&A.mine.attempt;
  $("#introTitle").textContent=A.title;
  $("#introMeta").textContent=`${A.subject} · ${t("dur_q",{d:A.duration,n:A.nQuestions})}`;
  $("#rulesTitle").textContent=t("rules_h",{x});
  $("#ruleFs").hidden=!fsOK;$("#ruleCam").hidden=!A.camera;
  $("#ruleLimit").textContent=t("r_limit",{n:A.maxViolations,x});
  $("#goBtn").textContent=at?t("resume"):t("start_x",{x});
}
boot({roles:"student",noLinkLoader:true,run:async()=>{
  A=(await API.assessments()).find(a=>a.id===PARAMS.get("id")&&a.type!=="assignment");
  if(!A)return showError(new Error("Not found"));
  if(A.practice)return goto("practice.html?id="+A.id,true);
  const at=A.mine&&A.mine.attempt;
  if(at&&at.status!=="in-progress")return goto("result.html?id="+at.id,true);
  if(!at&&(!A.open||(A.startAt&&Date.now()<A.startAt)||(A.endAt&&Date.now()>A.endAt))){$("#intro").hidden=true;return showError(new Error(A.startAt&&Date.now()<A.startAt?"This has not opened yet.":"This is closed."))}
  fillIntro();$("#intro").hidden=false;
  $("#agree").onchange=e=>$("#goBtn").disabled=!e.target.checked;
  $("#goBtn").onclick=()=>startExam(A,!!at);
  onLang(()=>{if(exam){renderExam()}else fillIntro()});
}});
