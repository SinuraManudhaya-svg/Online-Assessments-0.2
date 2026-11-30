/* calendar.html — exams, quizzes and assignment deadlines in date order */
"use strict";
boot({roles:["student","teacher","admin"],run:async u=>{
  const list=await API.assessments(),ev=[];
  list.forEach(a=>{
    if(a.type==="assignment"&&a.due)ev.push({at:a.due,a,label:"Deadline"});
    else{if(a.startAt)ev.push({at:a.startAt,a,label:"Opens"});if(a.endAt)ev.push({at:a.endAt,a,label:"Closes"})}});
  ev.sort((x,y)=>x.at-y.at);const now=Date.now(),up=ev.filter(e=>e.at>=now-864e5);
  const dayKey=ms=>new Date(ms).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  let html="",last="";
  up.forEach(e=>{const d=dayKey(e.at);if(d!==last){html+=`<div class="cal-day">${esc(d)}</div>`;last=d}
    const href=u.role==="student"?(e.a.type==="assignment"?"assignment.html?id="+e.a.id:"take.html?id="+e.a.id):"assessment-results.html?id="+e.a.id;
    html+=`<a class="card lift" href="${href}" style="display:block;margin:6px 0;text-decoration:none;color:inherit"><span class="pill gold">${esc(e.a.subject)}</span> <span class="pill">${esc(e.a.type)}</span> <b>${esc(e.a.title)}</b> <span class="muted">· ${e.label} ${new Date(e.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}${e.a.className?" · "+esc(e.a.className):""}</span></a>`});
  $("#cal").innerHTML=html||emptyHTML("📅","Nothing is scheduled. Exams and assignments with dates will appear here.");
}});
