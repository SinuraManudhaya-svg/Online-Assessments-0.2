/* create.html — build a quiz, exam or assignment (also "Duplicate" via ?copy=ID) */
"use strict";
const QS=[],EDIT=PARAMS.get("edit");
const dt=ms=>new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16);
function showCfg(){
  const assign=$("#ty").value==="assignment";
  $("#cfgAssign").hidden=!assign;$("#cfgQuiz").hidden=assign;$("#qsec").hidden=assign;
  if(!assign){$("#dur").value=$("#dur").dataset.touched?$("#dur").value:($("#ty").value==="exam"?45:15);
    if(!$("#mv").dataset.touched)$("#mv").value=$("#ty").value==="exam"?3:5;
    if(!$("#cam").dataset.touched)$("#cam").checked=$("#ty").value==="exam";
    if(!QS.length)QS.push({t:"mcq",a:0,m:1});drawQ()}
}
const TN={mcq:"Multiple choice",short:"Short answer",tf:"True / false",num:"Number",match:"Matching",essay:"Essay"};
function drawQ(){
  $("#ql").innerHTML=QS.map((q,i)=>`<div class="qb" data-i="${i}"><div class="row"><b>${i+1} · ${TN[q.t]||q.t}</b><span class="sp"></span><button type="button" class="ghost sm" data-bk="${i}">Save to bank</button><button type="button" class="danger sm" data-rm="${i}">${t("remove")}</button></div>
    <label for="qq${i}">${t("question")}</label><input id="qq${i}" value="${esc(q.q||"")}" data-k="q">
    <div class="row" style="align-items:center;margin:.4em 0">${q.img?`<img src="/api/images/${esc(q.img)}" alt="Question picture" style="max-height:80px;border-radius:8px"><button type="button" class="ghost sm" data-noimg="${i}">Remove picture</button>`:""}
      <label class="btn ghost sm" style="cursor:pointer">${q.img?"Change picture":"Add a picture"}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" data-img="${i}" hidden></label></div>
    ${q.t==="mcq"?[0,1,2,3].map(j=>`<label for="qo${i}${j}">${t("option_n",{n:j+1})}</label><input id="qo${i}${j}" value="${esc((q.o||[])[j]||"")}" data-k="o${j}">`).join("")
      +`<label for="qa${i}">${t("correct_opt")}</label><select id="qa${i}" data-k="a">${[0,1,2,3].map(j=>`<option value="${j}" ${q.a===j?"selected":""}>${t("option_n",{n:j+1})}</option>`).join("")}</select>`
      :q.t==="match"?`<p class="muted">Write each left item and its correct partner. Students see the right-hand items shuffled.</p>${(q.pairs||[]).map((p,k)=>`<div class="match-row"><input aria-label="Left item ${k+1}" value="${esc(p.l)}" data-pl="${i}:${k}"><input aria-label="Matching item ${k+1}" value="${esc(p.r)}" data-pr="${i}:${k}"></div>`).join("")}<div class="row"><button type="button" class="ghost sm" data-addp="${i}">+ Add pair</button><button type="button" class="ghost sm" data-delp="${i}">− Remove last pair</button></div>`
      :q.t==="essay"?`<label for="qw${i}">Suggested length in words (optional)</label><input id="qw${i}" type="number" min="10" max="2000" value="${q.words||""}" data-k="words">
        <p class="muted">Marking rubric (optional): the criteria must add up to the question marks.</p>${(q.rubric||[]).map((r,k)=>`<div class="match-row"><input aria-label="Criterion ${k+1}" value="${esc(r.c)}" data-rc="${i}:${k}" placeholder="e.g. Content"><input aria-label="Marks for criterion ${k+1}" type="number" min="1" value="${r.m}" data-rm2="${i}:${k}"></div>`).join("")}<div class="row"><button type="button" class="ghost sm" data-addr="${i}">+ Add criterion</button><button type="button" class="ghost sm" data-delr="${i}">− Remove last</button></div>
        <label for="qa${i}">Model answer for the teacher (optional)</label><textarea id="qa${i}" rows="3" data-k="a">${esc(q.a||"")}</textarea>`
      :q.t==="tf"?`<label for="qa${i}">Correct answer</label><select id="qa${i}" data-k="a"><option value="true" ${q.a===true?"selected":""}>True</option><option value="false" ${q.a===false?"selected":""}>False</option></select>`
      :q.t==="num"?`<label for="qa${i}">Correct number</label><input id="qa${i}" type="number" step="any" value="${q.a??""}" data-k="a"><label for="qt${i}">Allowed difference (±)</label><input id="qt${i}" type="number" step="any" min="0" value="${q.tol??0}" data-k="tol">`
      :`<label for="qa${i}">${t("accepted")}</label><input id="qa${i}" value="${esc(q.a||"")}" data-k="a">`}
    <label for="qm${i}">${t("marks")}</label><input id="qm${i}" type="number" min="1" value="${q.m||1}" data-k="m">
    <label for="qe${i}">Explanation shown after practice (optional)</label><input id="qe${i}" value="${esc(q.e||"")}" data-k="e"></div>`).join("");
  $$("[data-rm]").forEach(b=>b.onclick=()=>{QS.splice(+b.dataset.rm,1);drawQ()});
  $$("[data-bk]").forEach(b=>b.onclick=async()=>{const q=QS[+b.dataset.bk],su=$("#su").value.trim();if(!su)return toast("Type the subject first");try{await API.bankAdd({question:q,subject:su,topic:""});toast("Saved to your question bank")}catch(e){toast(tErr(e))}});
  const pr=(el,fn)=>{const [i,k]=el.dataset[Object.keys(el.dataset)[0]].split(":").map(Number);fn(QS[i],k)};
  $$("[data-pl]").forEach(e=>e.oninput=()=>pr(e,(q,k)=>q.pairs[k].l=e.value));$$("[data-pr]").forEach(e=>e.oninput=()=>pr(e,(q,k)=>q.pairs[k].r=e.value));
  $$("[data-addp]").forEach(b=>b.onclick=()=>{const q=QS[+b.dataset.addp];if((q.pairs||[]).length<8){q.pairs.push({l:"",r:""});drawQ()}});
  $$("[data-delp]").forEach(b=>b.onclick=()=>{const q=QS[+b.dataset.delp];if(q.pairs.length>2){q.pairs.pop();drawQ()}});
  $$("[data-rc]").forEach(e=>e.oninput=()=>pr(e,(q,k)=>q.rubric[k].c=e.value));$$("[data-rm2]").forEach(e=>e.oninput=()=>pr(e,(q,k)=>{q.rubric[k].m=+e.value||1;q.m=q.rubric.reduce((a,r)=>a+r.m,0);const mi=e.closest(".qb").querySelector('[data-k="m"]');if(mi)mi.value=q.m}));
  $$("[data-addr]").forEach(b=>b.onclick=()=>{const q=QS[+b.dataset.addr];q.rubric=q.rubric||[];if(q.rubric.length<8){q.rubric.push({c:"",m:1});q.m=q.rubric.reduce((a,r)=>a+r.m,0);drawQ()}});
  $$("[data-delr]").forEach(b=>b.onclick=()=>{const q=QS[+b.dataset.delr];if(q.rubric&&q.rubric.length){q.rubric.pop();if(q.rubric.length)q.m=q.rubric.reduce((a,r)=>a+r.m,0);drawQ()}});
  $$("[data-noimg]").forEach(b=>b.onclick=()=>{delete QS[+b.dataset.noimg].img;drawQ()});
  $$("[data-img]").forEach(inp=>inp.onchange=async()=>{
    const f=inp.files[0];if(!f)return;if(f.size>1.5*1024*1024)return toast("Pictures must be under 1.5 MB");
    const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(",")[1]);r.onerror=no;r.readAsDataURL(f)});
    try{QS[+inp.dataset.img].img=(await API.uploadImage(data)).id;drawQ();toast("Picture added")}catch(e){toast(tErr(e))}});
  $$(".qb [data-k]").forEach(el=>el.oninput=el.onchange=()=>{
    const q=QS[+el.closest(".qb").dataset.i],k=el.dataset.k;
    if(k==="q")q.q=el.value;else if(k==="m")q.m=+el.value||1;else if(k==="e")q.e=el.value;else if(k==="tol")q.tol=el.value===""?0:+el.value;else if(k==="words")q.words=+el.value||0;
    else if(k==="a")q.a=q.t==="mcq"?+el.value:q.t==="tf"?el.value==="true":q.t==="num"?(el.value===""?"":+el.value):el.value;
    else{q.o=q.o||["","","",""];q.o[+k[1]]=el.value}
  });
  QS.forEach(q=>{if(!q.m)q.m=1});
}
async function publish(u){
  const ty=$("#ty").value,title=$("#ti").value.trim(),subject=$("#su").value.trim(),er=$("#er");er.textContent="";
  if(!title||!subject)return er.textContent=t("err_title");
  const o={type:ty,title,subject,grade:$("#gr").value};if($("#cl").value)o.classId=$("#cl").value;
  if(ty==="assignment"){
    const ins=$("#ins").value.trim(),du=$("#du").value;if(!ins||!du)return er.textContent=t("err_assign");
    Object.assign(o,{instructions:ins,due:new Date(du).getTime(),maxMarks:+$("#mm").value||20,latePolicy:$("#lp").value,latePct:+$("#lpc").value||10,allowFile:$("#af").checked});
  }else{
    const ok=QS.length&&QS.every(q=>q.q&&q.m&&(q.t==="mcq"?(q.o||[]).filter(Boolean).length===4:q.t==="tf"?typeof q.a==="boolean":q.t==="match"?(q.pairs||[]).length>=2&&q.pairs.every(p=>p.l.trim()&&p.r.trim()):q.t==="essay"?true:q.t==="num"?(q.a!==""&&q.a!=null):q.a));
    if(!ok)return er.textContent=t("err_q");
    Object.assign(o,{duration:+$("#dur").value||15,maxViolations:+$("#mv").value||3,camera:$("#cam").checked,
      startAt:$("#st").value?new Date($("#st").value).getTime():null,endAt:$("#en").value?new Date($("#en").value).getTime():null,
      pickN:$("#pn").value?Math.floor(+$("#pn").value):null,retakePct:$("#rt").value?Math.floor(+$("#rt").value):null,questions:QS.map(q=>({...q}))});
  }
  try{await busy($("#pub"),()=>EDIT?API.updateAssessment(EDIT,o):API.createAssessment(o));toast(EDIT?"Saved":t("published"));goto(u.role==="admin"?"admin-assessments.html":"teacher.html")}
  catch(e){er.textContent=tErr(e)}
}
/* ---- question bank + CSV import ---- */
function csvParse(txt){const rows=[];let row=[],f="",q=false;txt=txt.replace(/^\uFEFF/,"");
  for(let i=0;i<txt.length;i++){const c=txt[i];
    if(q){if(c==='"'){if(txt[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===","){row.push(f);f=""}else if(c==="\n"||c==="\r"){if(c==="\r"&&txt[i+1]==="\n")i++;row.push(f);f="";if(row.some(x=>x.trim()))rows.push(row);row=[]}else f+=c}
  row.push(f);if(row.some(x=>x.trim()))rows.push(row);return rows}
function fromCsv(txt){
  const rows=csvParse(txt),out=[],errs=[];
  rows.forEach((r,n)=>{if(n===0&&/^type$/i.test(r[0].trim()))return;const [ty,qq,a,b,c,d,ans,m,e,rub]=r.map(x=>(x||"").trim()),T=ty.toLowerCase(),line=n+1;
    if(!qq){errs.push(`Row ${line}: the question is empty`);return}
    const base={q:qq,m:Math.max(1,parseInt(m)||1)};if(e)base.e=e;
    if(T==="mcq"){const i="ABCD".indexOf(ans.toUpperCase());if(!(a&&b&&c&&d)||i<0){errs.push(`Row ${line}: an MCQ needs four options and the answer A, B, C or D`);return}out.push({...base,t:"mcq",o:[a,b,c,d],a:i})}
    else if(T==="tf"){if(!/^(true|false)$/i.test(ans)){errs.push(`Row ${line}: the answer must be true or false`);return}out.push({...base,t:"tf",a:ans.toLowerCase()==="true"})}
    else if(T==="num"){if(ans===""||isNaN(+ans)){errs.push(`Row ${line}: the answer must be a number`);return}out.push({...base,t:"num",a:+ans,tol:0})}
    else if(T==="short"){if(!ans){errs.push(`Row ${line}: the answer is empty`);return}out.push({...base,t:"short",a:ans})}
    else if(T==="match"){const pairs=ans.split("|").map(x=>{const i=x.indexOf("=");return {l:x.slice(0,i).trim(),r:x.slice(i+1).trim()}}).filter(x=>x.l&&x.r);
      if(pairs.length<2||pairs.length>8){errs.push(`Row ${line}: a matching question needs 2 to 8 pairs in the answer column, like Heart=Pumps blood|Lung=Breathing`);return}out.push({...base,t:"match",pairs})}
    else if(T==="essay"){const q={...base,t:"essay"};if(ans)q.a=ans;
      if(rub){const rb=rub.split("|").map(x=>{const i=x.lastIndexOf("=");return {c:x.slice(0,i).trim(),m:parseInt(x.slice(i+1))||0}}).filter(x=>x.c&&x.m>0);const sum=rb.reduce((t,x)=>t+x.m,0);
        if(!rb.length||sum!==base.m){errs.push(`Row ${line}: the rubric (last column, like Content=3|Style=2) must add up to the marks (${base.m})`);return}q.rubric=rb}out.push(q)}
    else errs.push(`Row ${line}: the type must be mcq, tf, num, short, match or essay`)});
  return {out,errs}}
function dlg(html){const d=document.createElement("dialog");d.style.cssText="max-width:680px;width:92vw;border-radius:14px;border:1px solid var(--line,#ccc);padding:18px";d.innerHTML=html;document.body.appendChild(d);d.addEventListener("close",()=>d.remove());d.showModal();return d}
function initBankCsv(){
  const host=$("#atf").parentElement;
  host.insertAdjacentHTML("beforeend",'<button type="button" class="ghost sm" id="abk">From question bank</button><button type="button" class="ghost sm" id="acsv">Import CSV</button><button type="button" class="ghost sm" id="adoc">Import Word (.docx)</button>');
  $("#abk").onclick=async()=>{
    const d=dlg('<h3>Question bank</h3><div class="row"><input id="bkq" placeholder="Search" style="flex:1"><button type="button" class="ghost sm" id="bkx">Close</button></div><div id="bkl" style="max-height:50vh;overflow:auto"></div>');
    d.querySelector("#bkx").onclick=()=>d.close();
    const show=async()=>{const rows=await API.bankList({subject:$("#su").value.trim(),q:d.querySelector("#bkq").value.trim()});
      d.querySelector("#bkl").innerHTML=rows.length?rows.map(r=>`<div class="qb"><b>${esc(r.question.q)}</b> <span class="pill">${esc(r.question.t)}</span> <span class="muted">${esc(r.subject)}${r.topic?" · "+esc(r.topic):""}</span>
        <div class="row"><button type="button" class="sm" data-use="${r.id}">Add to this exam</button>${r.mine?`<button type="button" class="danger sm" data-del="${r.id}">Delete</button>`:""}</div></div>`).join(""):'<p class="muted">Nothing here yet. Use "Save to bank" on a question you like.</p>';
      d.querySelectorAll("[data-use]").forEach(b=>b.onclick=()=>{const r=rows.find(x=>x.id===b.dataset.use);QS.push(JSON.parse(JSON.stringify(r.question)));drawQ();toast("Added");});
      d.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this question from the bank?")){await API.bankDelete(b.dataset.del);show()}})};
    d.querySelector("#bkq").oninput=()=>{clearTimeout(d._t);d._t=setTimeout(show,300)};show().catch(e=>toast(tErr(e)));
  };
  $("#adoc").onclick=()=>{
    const d=dlg('<h3>Import a question paper from Word (.docx)</h3><p class="muted">Number each question (<code>1. ...</code>), give options <code>A) ..</code> to <code>D) ..</code>, then a line <code>Answer: B</code>. Optional: <code>Marks: 2</code>, <code>Explanation: ...</code>. With no options, <code>Answer: true</code> makes a true/false, a number makes a number question and any other text a short answer.</p><input type="file" id="df" accept=".docx"><div id="dr" role="status"></div><div class="row"><button type="button" id="dgo" disabled>Add the questions</button><button type="button" class="ghost" id="dx">Cancel</button></div>');
    let got=[];d.querySelector("#dx").onclick=()=>d.close();
    d.querySelector("#df").onchange=e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=async()=>{try{const r=await API.importDocx(String(fr.result).split(",")[1]||"");got=r.questions;
      d.querySelector("#dr").innerHTML=`<p><b>${r.questions.length}</b> question(s) are ready.</p>${r.errors.length?`<p class="err">${r.errors.slice(0,8).map(esc).join("<br>")}</p>`:""}`;d.querySelector("#dgo").disabled=!got.length}catch(x){d.querySelector("#dr").innerHTML='<p class="err">'+esc(tErr(x))+'</p>'}};fr.readAsDataURL(f)};
    d.querySelector("#dgo").onclick=()=>{if(QS.length===1&&!QS[0].q)QS.length=0;got.forEach(q=>QS.push(q));drawQ();toast(got.length+" questions added");d.close()};
  };
  $("#acsv").onclick=()=>{
    const d=dlg('<h3>Import questions from a spreadsheet (CSV)</h3><p class="muted">Columns: <code>type, question, A, B, C, D, answer, marks, explanation, rubric</code>. Types: mcq, tf, num, short, match (answer: <code>Heart=Pumps|Lung=Breathes</code>), essay (answer = model answer; optional rubric <code>Content=3|Style=2</code> adding up to the marks). Save your Excel sheet as CSV.</p><p><button type="button" class="ghost sm" id="tpl">Download template</button></p><input type="file" id="cf" accept=".csv,text/csv"><div id="cr" role="status"></div><div class="row"><button type="button" id="cgo" disabled>Add the questions</button><button type="button" class="ghost" id="cx">Cancel</button></div>');
    let got=[];d.querySelector("#cx").onclick=()=>d.close();
    d.querySelector("#tpl").onclick=()=>saveFile("questions-template.csv",csvOf([["type","question","A","B","C","D","answer","marks","explanation","rubric"],["mcq","Which planet is closest to the Sun?","Mercury","Venus","Earth","Mars","A","1","Mercury is the closest."],["tf","Plants make food using sunlight","","","","","true","1",""],["num","How many days in a week?","","","","","7","1",""],["short","Capital of Sri Lanka","","","","","Colombo","1",""]]));
    d.querySelector("#cf").onchange=async e=>{const f=e.target.files[0];if(!f)return;const r=fromCsv(await f.text());got=r.out;
      d.querySelector("#cr").innerHTML=`<p><b>${r.out.length}</b> question(s) are ready.</p>${r.errs.length?`<p class="err">${r.errs.slice(0,8).map(esc).join("<br>")}${r.errs.length>8?"<br>…":""}</p>`:""}`;d.querySelector("#cgo").disabled=!r.out.length};
    d.querySelector("#cgo").onclick=()=>{if(QS.length===1&&!QS[0].q)QS.length=0;got.forEach(q=>QS.push(q));drawQ();toast(got.length+" questions added");d.close()};
  };
}

boot({roles:["teacher","admin"],run:async u=>{
  ["dur","mv","cam"].forEach(id=>$("#"+id).addEventListener("input",()=>{$("#"+id).dataset.touched="1"}));
  $("#ty").onchange=()=>{QS.length=0;showCfg()};
  $("#am").onclick=()=>{QS.push({t:"mcq",a:0,m:1});drawQ()};
  $("#amt").onclick=()=>{QS.push({t:"match",pairs:[{l:"",r:""},{l:"",r:""}],m:2});drawQ()};
  $("#aes").onclick=()=>{QS.push({t:"essay",rubric:[{c:"Content",m:4},{c:"Language",m:2}],m:6,words:150,a:""});drawQ()};
  $("#atf").onclick=()=>{QS.push({t:"tf",a:true,m:1});drawQ()};
  $("#anu").onclick=()=>{QS.push({t:"num",a:"",tol:0,m:1});drawQ()};
  $("#as").onclick=()=>{QS.push({t:"short",m:1});drawQ()};
  $("#pub").onclick=()=>publish(u);
  $("#cancel").href=u.role==="admin"?"admin-assessments.html":"teacher.html";
  initBankCsv();
  const chk=async()=>{const el=$("#clash");if(!el)return;el.textContent="";const st=$("#st").value?new Date($("#st").value).getTime():0;if(!st)return;
    try{const en=$("#en").value?new Date($("#en").value).getTime():0,r=await API.clashes({grade:$("#gr").value||"",classId:$("#cl")?$("#cl").value:"",start:st,end:en,skip:new URLSearchParams(location.search).get("id")||""});
      if(r.length)el.textContent="Timetable clash: "+r.map(x=>x.title+" ("+x.subject+", "+new Date(x.startAt).toLocaleString()+")").join("; ")+" overlaps with this. You can still publish."}catch(e){}};
  ["st","en","gr","cl"].forEach(id=>{const e=$("#"+id);if(e)e.addEventListener("change",chk)});
  let mine=null;
  if(u.role==="teacher"){mine=await API.myTeaching();
    if(!mine.length){$("#tcNote").hidden=false;$("#tcNote").textContent="The administrator has not assigned you a subject and grade yet, so you cannot create assessments. Please ask them.";$("#pub").disabled=true}
    else $("#gr").innerHTML=[...new Set(mine.map(x=>x.grade))].map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join("")}
  const classes=await API.classes().catch(()=>[]);
  const fillDeps=()=>{const g=$("#gr").value;
    $("#cl").innerHTML='<option value="">Whole grade</option>'+classes.filter(c=>c.grade===g).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    if(mine)$("#suList").innerHTML=mine.filter(x=>x.grade===g).map(x=>`<option value="${esc(x.subject)}">`).join("")};
  $("#gr").onchange=fillDeps;fillDeps();
  const copy=PARAMS.get("copy")||EDIT;
  if(copy){
    const pf=await API.fullAssessment(copy);
    $("#ty").value=pf.type;if(pf.grade&&![...$("#gr").options].some(o=>o.value===pf.grade))$("#gr").add(new Option(pf.grade,pf.grade));$("#gr").value=pf.grade||$("#gr").value;fillDeps();if(pf.classId)$("#cl").value=pf.classId;$("#ti").value=EDIT?pf.title:pf.title+" (copy)";if(EDIT){$("#ty").disabled=true;document.title="Edit – ACC Online Assessments";$("#pub").textContent="Save changes";if(pf.locked)toast("Students have started, so questions, time and camera are locked.",6000)}$("#su").value=pf.subject;
    if(pf.type==="assignment"){$("#ins").value=pf.instructions||"";$("#du").value=dt(Math.max(pf.due||0,Date.now()));$("#mm").value=pf.maxMarks||20;$("#lp").value=pf.latePolicy||"block";$("#lpc").value=pf.latePct||10;$("#af").checked=!!pf.allowFile}
    else{(pf.questions||[]).forEach(q=>QS.push({...q,o:q.o?[...q.o]:undefined}));
      $("#dur").value=pf.duration;$("#mv").value=pf.maxViolations;$("#cam").checked=!!pf.camera;if(pf.pickN)$("#pn").value=pf.pickN;if(pf.retakePct)$("#rt").value=pf.retakePct;
      ["dur","mv","cam"].forEach(id=>$("#"+id).dataset.touched="1")}
  }
  showCfg();onLang(()=>{if(!$("#qsec").hidden)drawQ()});
}});



