/* report.html — printable report card */
"use strict";
boot({run:async u=>{
  if(u.role!=="student"&&!PARAMS.get("sid")){location.replace(ROLE_HOME[u.role]||"index.html");return}
  const sid=PARAMS.get("sid")||u.id,term=PARAMS.get("term")||"",r=await API.report(sid,term),s=r.student,yr=new Date().getFullYear();
  $("#tm").innerHTML='<option value="">All results</option>'+[yr,yr-1].flatMap(y=>[1,2,3].map(n=>`<option value="${y}-${n}">Term ${n}, ${y}</option>`)).join("");$("#tm").value=term;$("#tm").onchange=()=>{location.search="?"+(PARAMS.get("sid")?"sid="+PARAMS.get("sid")+"&":"")+($("#tm").value?"term="+$("#tm").value:"")};
  $("#xl").href="/api/report-xlsx/"+encodeURIComponent(sid)+(term?"?term="+term:"");
  $("#rc").innerHTML=`<div class="rc-head"><img src="img/logo.png" alt=""><div><h2 style="margin:0">Anuradhapura Central College</h2><div class="muted">Report card · issued ${new Date(r.issued).toLocaleDateString()}</div></div></div>
    <h3>${esc(s.name)}</h3><p class="muted">${esc(s.grade||"")}${s.className?" · Class "+esc(s.className):""}${s.classTeacher?" · Class teacher: "+esc(s.classTeacher):""}</p>
    <p><b>Overall average: ${r.avg==null?"–":r.avg+"%"}</b>${r.rank?` · <b>Class rank: ${r.rank} of ${r.of}</b>`:""}</p>
    <h3>By subject</h3>${r.subjects.length?`<div class="table-wrap"><table><thead><tr><th>Subject</th><th>Results</th><th>Average</th></tr></thead><tbody>${r.subjects.map(x=>`<tr><td>${esc(x.subject)}</td><td>${x.n}</td><td>${x.avg}%</td></tr>`).join("")}</tbody></table></div>`:'<p class="muted">No results yet.</p>'}
    ${r.years.length>1?`<h3>Year by year</h3><div class="table-wrap"><table><thead><tr><th>Year</th><th>Average</th></tr></thead><tbody>${r.years.map(y=>`<tr><td>${y.year}</td><td>${y.avg}%</td></tr>`).join("")}</tbody></table></div>`:""}
    <h3>Teacher's comment</h3><p id="cmV" style="white-space:pre-wrap">${r.comment?esc(r.comment.body)+` <span class="muted">— ${esc(r.comment.by||"")}</span>`:'<span class="muted">No comment yet.</span>'}</p>${r.canComment?'<div class="no-print"><label for="cm">Write or change the comment</label><textarea id="cm" rows="3" maxlength="1000"></textarea><button type="button" id="cmS">Save comment</button></div>':""}
    <h3>All results</h3>${r.rows.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Subject</th><th>Assessment</th><th>Type</th><th>Score</th></tr></thead><tbody>${r.rows.map(x=>`<tr><td>${new Date(x.at).toLocaleDateString()}</td><td>${esc(x.subject)}</td><td>${esc(x.title)}</td><td>${esc(x.type)}</td><td>${x.score}/${x.total} (${x.pct}%)</td></tr>`).join("")}</tbody></table></div>`:""}`;
  if($("#cm")){$("#cm").value=r.comment?r.comment.body:"";$("#cmS").onclick=async()=>{try{await API.reportComment(sid,term,$("#cm").value);toast("Saved");$("#cmV").textContent=$("#cm").value||"No comment yet."}catch(e){toast(tErr(e))}}}
  $("#prt").onclick=()=>window.print();
}});
