/* ==========================================================================
   api-local.js — DEMO engine. Same methods as the real server, but the data
   lives in this browser (localStorage). Used automatically when no server is
   found, so the site can be shown without installing anything.
   ========================================================================== */
"use strict";
const LocalAPI = (()=>{
  const KEY="acc_lms_v2"; let mem=null, DB;
  const seed=()=>{
    const A=uid(),T=uid(),S1=uid(),S2=uid();
    return {settings:{allowRegistration:true},
    users:[
      {id:A,role:"admin",name:"School Administrator (Demo)",email:"admin@acc.lk",pw:hash("admin123"),grade:"",disabled:false,created:Date.now()},
      {id:T,role:"teacher",name:"Mrs. Perera (Demo Teacher)",email:"teacher@acc.lk",pw:hash("teacher123"),grade:"",disabled:false,created:Date.now()},
      {id:S1,role:"student",name:"Kasun Silva (Demo)",email:"student@acc.lk",pw:hash("student123"),grade:"Grade 11",disabled:false,created:Date.now()},
      {id:S2,role:"student",name:"Nimali Jayasinghe (Demo)",email:"student2@acc.lk",pw:hash("student123"),grade:"Grade 11",disabled:false,created:Date.now()}],
    assessments:[
      {id:uid(),type:"quiz",title:"Science – Quick Quiz: Matter",subject:"Science",grade:"Grade 11",duration:10,maxViolations:5,camera:false,open:true,by:T,created:Date.now(),
       questions:[{t:"mcq",q:"Which state of matter has a fixed volume but no fixed shape?",o:["Solid","Liquid","Gas","Plasma"],a:1,m:1},{t:"mcq",q:"What is the chemical symbol for sodium?",o:["So","Sd","Na","S"],a:2,m:1},{t:"short",q:"Name the process by which a liquid turns into a gas at its surface.",a:"evaporation",m:2}]},
      {id:uid(),type:"exam",title:"Mathematics – Term Test",subject:"Mathematics",grade:"Grade 11",duration:30,maxViolations:3,camera:false,open:true,by:T,created:Date.now(),
       questions:[{t:"mcq",q:"Solve: 3x + 5 = 20. What is x?",o:["3","5","15","25"],a:1,m:2},{t:"mcq",q:"What is the area of a circle with radius 7 cm? (π = 22/7)",o:["44 cm²","154 cm²","49 cm²","308 cm²"],a:1,m:2},{t:"mcq",q:"The sum of the angles in a triangle is:",o:["90°","180°","270°","360°"],a:1,m:1},{t:"short",q:"What is the square root of 144?",a:"12, twelve",m:2}]},
      {id:uid(),type:"assignment",title:"History – Essay: Anuradhapura Kingdom",subject:"History",grade:"Grade 11",due:Date.now()+7*864e5,maxMarks:20,instructions:"Write 150–300 words in your own words about the importance of irrigation in the Anuradhapura Kingdom.",open:true,by:T,created:Date.now()}],
    attempts:[],submissions:[]};
  };
  const load=()=>{try{const r=localStorage.getItem(KEY);return r?JSON.parse(r):mem}catch(e){return mem}};
  const save=()=>{mem=DB;try{localStorage.setItem(KEY,JSON.stringify(DB))}catch(e){}};
  let sess=null;
  const getS=()=>{try{return sessionStorage.getItem("acc_sess2")||sess}catch(e){return sess}};
  const setS=v=>{sess=v;try{v?sessionStorage.setItem("acc_sess2",v):sessionStorage.removeItem("acc_sess2")}catch(e){}};
  const cur=()=>DB.users.find(u=>u.id===getS()&&!u.disabled)||null;
  const clean=u=>u&&({id:u.id,role:u.role,name:u.name,email:u.email,grade:u.grade,disabled:!!u.disabled});
  const need=(...roles)=>{const u=cur();if(!u)fail("Please sign in.");if(roles.length&&!roles.includes(u.role))fail("Not allowed");return u};
  const norm=s=>String(s||"").trim().toLowerCase().replace(/\s+/g," ");
  const pub=a=>{const o={id:a.id,type:a.type,title:a.title,subject:a.subject,grade:a.grade,open:!!a.open,by:a.by,created:a.created};
    if(a.type==="assignment")Object.assign(o,{due:a.due,maxMarks:a.maxMarks,instructions:a.instructions});
    else Object.assign(o,{duration:a.duration,maxViolations:a.maxViolations,camera:!!a.camera,startAt:a.startAt||null,endAt:a.endAt||null,pickN:a.pickN||null,questions:a.questions.map(x=>x.t==="mcq"?{t:"mcq",q:x.q,o:x.o,m:x.m}:{t:"short",q:x.q,m:x.m})});
    return o};
  const light=a=>{const o=pub(a);delete o.questions;o.nQuestions=a.questions?Math.min(a.pickN||1e9,a.questions.length):0;return o};
  const asg=id=>DB.assessments.find(x=>x.id===id);
  const own=(u,id)=>{const a=asg(id);if(!a)fail("Not found");if(u.role!=="admin"&&a.by!==u.id)fail("Not allowed");return a};
  const uname=id=>(DB.users.find(u=>u.id===id)||{}).name||"?";
  const strong=att=>att.events.filter(e=>e.w>=8).length;
  const grade=(a,att)=>{let score=0,total=0;att.order.forEach(i=>{const q=a.questions[i];total+=q.m;const v=att.answers[i];if(v==null)return;if(q.t==="mcq"){if(v===q.a)score+=q.m}else if(String(q.a).split(",").map(norm).includes(norm(v)))score+=q.m});return{score,total}};
  const finish=(att,status)=>{if(att.status!=="in-progress")return att;const g=grade(asg(att.aid),att);Object.assign(att,{status,score:g.score,total:g.total,end:Date.now()});save();return att};
  const addEv=(att,type,detail)=>{att.events.push({type,at:Date.now(),w:WEIGHT[type]||5,detail:detail||""});const a=asg(att.aid);const s=strong(att);save();if(s>=a.maxViolations){finish(att,"terminated");return{strong:s,terminated:true}}return{strong:s,terminated:false}};
  const payload=att=>({id:att.id,aid:att.aid,now:Date.now(),endsAt:att.endsAt,status:att.status,order:att.order,opt:att.opt,answers:att.answers,violations:att.events.slice()});
  const ownAtt=(u,id)=>{const x=DB.attempts.find(y=>y.id===id);if(!x||x.sid!==u.id)fail("Not found");return x};
  const API={
    mode:"demo",
    init(){DB=load()||seed();save()},
    config:async()=>({allowRegistration:DB.settings.allowRegistration}),
    async me(){return clean(cur())},
    async login(email,password){const u=DB.users.find(x=>x.email===String(email).trim().toLowerCase()&&x.pw===hash(password)&&!x.disabled);if(!u)fail("Email or password is incorrect.");setS(u.id);return clean(u)},
    async register(o){
      if(!DB.settings.allowRegistration)fail("Registration is closed. Ask the school office for an account.");
      if(!o.name||o.name.trim().length<2)fail("Enter your full name.");
      if(!/^\S+@\S+\.\S+$/.test(o.email||""))fail("Enter a valid email.");
      if(!o.password||o.password.length<8)fail("Password must be at least 8 characters.");
      if(!GRADES.includes(o.grade))fail("Choose your class.");
      const email=o.email.toLowerCase();if(DB.users.some(x=>x.email===email))fail("That email is already registered.");
      const u={id:uid(),role:"student",name:o.name.trim(),email,pw:hash(o.password),grade:o.grade,disabled:false,created:Date.now()};DB.users.push(u);save();setS(u.id);return clean(u)},
    async logout(){setS(null)},
    async assessments(){
      const u=need();
      if(u.role==="student")return DB.assessments.filter(a=>!a.grade||a.grade===u.grade).sort((x,y)=>y.created-x.created).map(a=>{const o=light(a);
        const att=DB.attempts.find(x=>x.aid===a.id&&x.sid===u.id),sub=DB.submissions.find(x=>x.aid===a.id&&x.sid===u.id);
        o.mine={attempt:att?{id:att.id,status:att.status}:null,submission:sub?{id:sub.id,at:sub.at,marks:sub.marks,feedback:sub.feedback}:null};return o});
      return DB.assessments.filter(a=>u.role==="admin"||a.by===u.id).sort((x,y)=>y.created-x.created).map(a=>{const o=light(a);o.owner=uname(a.by);
        o.count=a.type==="assignment"?DB.submissions.filter(s=>s.aid===a.id).length:DB.attempts.filter(x=>x.aid===a.id&&x.status!=="in-progress").length;return o});
    },
    async createAssessment(b){
      const u=need("teacher","admin");
      if(!["quiz","exam","assignment"].includes(b.type))fail("Invalid type.");
      if(!b.title||!b.subject)fail("Add a title and subject.");
      const base={id:uid(),type:b.type,title:b.title,subject:b.subject,grade:b.grade||"",open:true,by:u.id,created:Date.now()};
      if(b.type==="assignment"){if(!b.instructions||!b.due)fail("Add instructions and a due date.");Object.assign(base,{instructions:b.instructions,due:+b.due,maxMarks:+b.maxMarks||20})}
      else{const qs=b.questions||[];if(!qs.length)fail("Add between 1 and 200 questions.");
        qs.forEach(x=>{if(!x.q||!(+x.m>0))fail("Every question needs text and marks.");if(x.t==="mcq"){if(!x.o||x.o.length!==4||x.o.some(v=>!v)||![0,1,2,3].includes(x.a))fail("Multiple choice needs 4 options and a correct one.")}else if(!x.a)fail("Short answers need an accepted answer.")});
        if(+b.startAt>0&&+b.endAt>0&&+b.endAt<=+b.startAt)fail("The closing time must be after the opening time.");
        Object.assign(base,{duration:+b.duration||15,maxViolations:Math.max(+b.maxViolations||3,1),camera:!!b.camera,startAt:+b.startAt>0?+b.startAt:null,endAt:+b.endAt>0?+b.endAt:null,pickN:Number.isInteger(b.pickN)&&b.pickN>=1&&b.pickN<qs.length?b.pickN:null,questions:qs.map(x=>({...x}))})}
      DB.assessments.unshift(base);save();return{id:base.id}},
    async setOpen(id,open){own(need("teacher","admin"),id).open=!!open;save();return{ok:true}},
    async removeAssessment(id){const a=own(need("teacher","admin"),id);DB.assessments=DB.assessments.filter(x=>x!==a);DB.attempts=DB.attempts.filter(x=>x.aid!==id);DB.submissions=DB.submissions.filter(x=>x.aid!==id);save();return{ok:true}},
    async startAttempt(aid){
      const u=need("student"),a=asg(aid);if(!a||a.type==="assignment")fail("Not found");
      let att=DB.attempts.find(x=>x.aid===aid&&x.sid===u.id);
      if(att&&att.status!=="in-progress")fail("You have already completed this.");
      if(att){
        if(Date.now()>=att.endsAt){finish(att,"submitted");return{finished:true,attemptId:att.id}}
        const r=addEv(att,"reload","Page reloaded or reopened");if(r.terminated)return{finished:true,attemptId:att.id};
        return{attempt:payload(att),assessment:pub(a),resumed:true}}
      if(!a.open)fail("This is closed.");
      if(a.startAt&&Date.now()<a.startAt)fail("This has not opened yet.");if(a.endAt&&Date.now()>a.endAt)fail("This is closed.");
      att={id:uid(),aid,sid:u.id,start:Date.now(),endsAt:Date.now()+a.duration*60000,status:"in-progress",order:shuffle(a.questions.map((_,i)=>i)).slice(0,a.pickN||a.questions.length),opt:{},answers:{},events:[]};
      a.questions.forEach((q,i)=>{if(q.t==="mcq")att.opt[i]=shuffle([0,1,2,3])});
      DB.attempts.push(att);save();return{attempt:payload(att),assessment:pub(a)}},
    async saveAnswer(id,qi,value){const att=ownAtt(need("student"),id);if(att.status!=="in-progress")fail("Already submitted.");if(!att.order.includes(qi))fail("Bad question.");
      if(Date.now()>att.endsAt+3000){finish(att,"submitted");fail("Time is up.")}att.answers[qi]=value;save();return{ok:true}},
    async logEvent(id,type,detail){const att=ownAtt(need("student"),id);if(att.status!=="in-progress")return{strong:0,terminated:true};return addEv(att,type,detail)},
    async submit(id){const att=finish(ownAtt(need("student"),id),"submitted");return{id:att.id,status:att.status,score:att.score,total:att.total,end:att.end}},
    async attemptResult(id){const att=ownAtt(need("student"),id),a=asg(att.aid)||{};return{id:att.id,aid:att.aid,title:a.title,type:a.type,status:att.status,score:att.score,total:att.total,end:att.end,nEvents:att.events.length}},
    async myResults(){const u=need("student");
      const at=DB.attempts.filter(x=>x.sid===u.id&&x.status!=="in-progress").map(x=>{const a=asg(x.aid)||{};return{kind:"attempt",id:x.id,aid:x.aid,title:a.title,type:a.type,subject:a.subject,status:x.status,score:x.score,total:x.total,when:x.end}});
      const sb=DB.submissions.filter(x=>x.sid===u.id).map(x=>{const a=asg(x.aid)||{};return{kind:"submission",id:x.id,aid:x.aid,title:a.title,type:"assignment",subject:a.subject,marks:x.marks,maxMarks:a.maxMarks,feedback:x.feedback,when:x.at}});
      return[...at,...sb].sort((p,q)=>q.when-p.when)},
    async getSubmission(aid){const u=need("student");const s=DB.submissions.find(x=>x.aid===aid&&x.sid===u.id);return s?{text:s.text,at:s.at,marks:s.marks,feedback:s.feedback}:null},
    async submitAssignment(aid,text,pasted){const u=need("student"),a=asg(aid);if(!a||a.type!=="assignment"||!a.open)fail("This assignment is closed.");
      if(DB.submissions.some(x=>x.aid===aid&&x.sid===u.id))fail("Already submitted.");text=String(text||"").trim();if(text.split(/\s+/).length<10)fail("Write at least 10 words.");
      DB.submissions.push({id:uid(),aid,sid:u.id,text,pasted:pasted||0,at:Date.now(),marks:null,feedback:""});save();return{ok:true}},
    async assessmentResults(aid){const a=own(need("teacher","admin"),aid);
      if(a.type==="assignment")return{kind:"assignment",assessment:pub(a),rows:DB.submissions.filter(s=>s.aid===aid).map(s=>({id:s.id,sid:s.sid,name:uname(s.sid),text:s.text,pasted:s.pasted,at:s.at,marks:s.marks,feedback:s.feedback}))};
      return{kind:"attempts",assessment:pub(a),rows:DB.attempts.filter(x=>x.aid===aid&&x.status!=="in-progress").map(x=>({id:x.id,sid:x.sid,name:uname(x.sid),status:x.status,score:x.score,total:x.total,end:x.end,integrity:integrityOf(x.events),events:x.events}))}},
    async grade(id,marks,feedback){const u=need("teacher","admin"),s=DB.submissions.find(x=>x.id===id);if(!s)fail("Not found");const a=own(u,s.aid);
      if(!(+marks>=0))fail("Enter marks.");s.marks=Math.min(+marks,a.maxMarks);s.feedback=feedback||"";save();return{ok:true}},
    async users(){need("admin");return DB.users.map(u=>({id:u.id,role:u.role,name:u.name,email:u.email,grade:u.grade,disabled:!!u.disabled,created:u.created}))},
    async createUser(o){need("admin");if(!["admin","teacher","student"].includes(o.role))fail("Choose a role.");
      if(!o.name||!/^\S+@\S+\.\S+$/.test(o.email||""))fail("Enter a name and valid email.");if(!o.password||o.password.length<8)fail("Password must be at least 8 characters.");
      const email=o.email.toLowerCase();if(DB.users.some(x=>x.email===email))fail("That email is already registered.");
      DB.users.push({id:uid(),role:o.role,name:o.name.trim(),email,pw:hash(o.password),grade:o.role==="student"?(o.grade||""):"",disabled:false,created:Date.now()});save();return{ok:true}},
    async updateUser(id,p){const me=need("admin"),u=DB.users.find(x=>x.id===id);if(!u)fail("Not found");
      if(u.id===me.id&&(p.disabled||(p.role&&p.role!=="admin")))fail("You can't disable or demote your own account.");
      ["role","name","grade"].forEach(k=>{if(p[k]!==undefined)u[k]=p[k]});if(p.disabled!==undefined)u.disabled=!!p.disabled;save();return{ok:true}},
    async resetPassword(id,pw){need("admin");const u=DB.users.find(x=>x.id===id);if(!u)fail("Not found");if(!pw||pw.length<8)fail("Password must be at least 8 characters.");u.pw=hash(pw);save();return{ok:true}},
    async deleteUser(id){const me=need("admin");if(id===me.id)fail("You can't delete your own account.");if(DB.assessments.some(a=>a.by===id))fail("This teacher owns assessments. Disable the account instead.");
      DB.users=DB.users.filter(u=>u.id!==id);DB.attempts=DB.attempts.filter(a=>a.sid!==id);DB.submissions=DB.submissions.filter(s=>s.sid!==id);save();return{ok:true}},
    async stats(){need("admin");const fin=DB.attempts.filter(a=>a.status!=="in-progress");const cnt=(arr,f)=>arr.reduce((o,x)=>{const k=f(x)||"-";o[k]=(o[k]||0)+1;return o},{});
      const pct=fin.filter(a=>a.total>0).map(a=>a.score/a.total);
      return{users:cnt(DB.users,u=>u.role),byGrade:cnt(DB.users.filter(u=>u.role==="student"),u=>u.grade),assessments:cnt(DB.assessments,a=>a.type),attempts:fin.length,
        terminated:fin.filter(a=>a.status==="terminated").length,flagged:fin.filter(a=>integrityOf(a.events)<60).length,submissions:DB.submissions.length,
        ungraded:DB.submissions.filter(s=>s.marks==null).length,avgPct:pct.length?Math.round(100*pct.reduce((a,b)=>a+b,0)/pct.length):null,allowRegistration:DB.settings.allowRegistration}},
    async flagged(){need("admin");return DB.attempts.filter(a=>a.status!=="in-progress").map(a=>{const as=asg(a.aid)||{},u=DB.users.find(x=>x.id===a.sid)||{};
      return{id:a.id,aid:a.aid,status:a.status,score:a.score,total:a.total,end:a.end,name:u.name,grade:u.grade,title:as.title,type:as.type,integrity:integrityOf(a.events),events:a.events}}).filter(x=>x.integrity<85).sort((p,q)=>q.end-p.end)},
    async setSettings(o){need("admin");if(o.allowRegistration!==undefined)DB.settings.allowRegistration=!!o.allowRegistration;save();return{ok:true}},
    async changePassword(cur,pw){const u=need();if(u.pw!==hash(cur||""))fail("Current password is incorrect.");if(!pw||pw.length<8)fail("Password must be at least 8 characters.");u.pw=hash(pw);save();return{ok:true}},
    async resetAttempt(id){const u=need("teacher","admin"),att=DB.attempts.find(x=>x.id===id);if(!att)fail("Not found");own(u,att.aid);DB.attempts=DB.attempts.filter(x=>x!==att);save();return{ok:true}},
    async sendFeedback(o){const u=need(),m=String(o.message||"").trim();if(m.length<5||m.length>2000)fail("Write between 5 and 2000 characters.");
      if(!["suggestion","problem","question","other"].includes(o.category))fail("Choose a category.");
      let r=null;if(o.rating!==undefined&&o.rating!==null&&o.rating!==""){r=+o.rating;if(!Number.isInteger(r)||r<1||r>5)fail("Rating must be 1 to 5.")}
      (DB.feedback=DB.feedback||[]).push({id:uid(),name:u.name,role:u.role,category:o.category,rating:r,message:m,at:Date.now(),resolved:false});save();return{ok:true}},
    async feedbackList(){need("admin");return(DB.feedback||[]).slice().sort((a,b)=>b.at-a.at)},
    async resolveFeedback(id,resolved){need("admin");const f=(DB.feedback||[]).find(x=>x.id===id);if(!f)fail("Not found");f.resolved=!!resolved;save();return{ok:true}},
    async fullAssessment(id){const a=own(need("teacher","admin"),id),o=pub(a);if(a.type!=="assignment")o.questions=a.questions.map(x=>({...x}));return o},
    async exportCsv(){need("admin");const safe=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};
      const rows=[["Student","Class","Email","Assessment","Type","Score","Total","Status","Integrity","Events","Finished"]];
      DB.attempts.filter(a=>a.status!=="in-progress").forEach(a=>{const u=DB.users.find(x=>x.id===a.sid)||{},as=asg(a.aid)||{};rows.push([u.name,u.grade,u.email,as.title,as.type,a.score,a.total,a.status,integrityOf(a.events),a.events.length,new Date(a.end).toISOString()])});
      DB.submissions.forEach(s=>{const u=DB.users.find(x=>x.id===s.sid)||{},as=asg(s.aid)||{};rows.push([u.name,u.grade,u.email,as.title,"assignment",s.marks??"",as.maxMarks,s.marks==null?"ungraded":"graded","","",new Date(s.at).toISOString()])});
      return"\ufeff"+rows.map(r=>r.map(safe).join(",")).join("\r\n")}
  };
  /* the demo keeps data only in this browser; the newer school features need the real server */
  return new Proxy(API,{get:(o,k)=>k in o||typeof k!=="string"||k==="then"?o[k]:(k==="fileUrl"?()=>"#":async()=>fail("This feature needs the school server. Demo mode only keeps basic data in this browser."))});
})();

