/* live.js — true live camera video (WebRTC). Student side sends, teacher side watches. Signalling goes through the server; nothing is recorded. */
"use strict";
const LIVE={
  /** student: poll the server; while a teacher is watching, stream the camera. Returns a stop function. */
  student(att,stream){
    let pc=null,seen=0,stopped=false,pend=[];
    const close=()=>{if(pc){try{pc.close()}catch(e){}pc=null}pend=[]};
    const send=m=>API.liveSignal(att,m).catch(()=>{});
    const open=async ice=>{close();const id=++seen;pc=new RTCPeerConnection({iceServers:ice||[]});const me=pc;
      stream.getVideoTracks().forEach(t=>pc.addTrack(t,stream));
      pc.onicecandidate=e=>{if(e.candidate&&pc===me)send({t:"ice",id,c:e.candidate})};
      const o=await pc.createOffer();await pc.setLocalDescription(o);send({t:"offer",id,sdp:pc.localDescription.sdp});me._id=id};
    const tick=async()=>{if(stopped)return;
      try{const r=await API.livePoll(att);
        if(!r.want){close()}
        else{if(!pc)await open(r.ice);
          for(const m of r.msgs){if(!pc||m.id!==pc._id)continue;
            if(m.t==="answer"){await pc.setRemoteDescription({type:"answer",sdp:m.sdp});for(const c of pend)await pc.addIceCandidate(c).catch(()=>{});pend=[]}
            else if(m.t==="ice"){if(pc.remoteDescription)await pc.addIceCandidate(m.c).catch(()=>{});else pend.push(m.c)}}}}
      catch(e){}
      if(!stopped)setTimeout(tick,1500)};
    if(window.RTCPeerConnection&&stream)setTimeout(tick,2000);
    return()=>{stopped=true;close()};
  },
  /** teacher: open a viewer inside a dialog */
  watch(att,name){
    const d=document.createElement("dialog");d.style.cssText="max-width:560px;width:94vw;border-radius:14px;padding:14px";
    d.innerHTML=`<h3>Live: ${esc(name)}</h3><video autoplay playsinline muted style="width:100%;background:#000;border-radius:10px" aria-label="Live camera of ${esc(name)}"></video><p class="muted" id="lvS" role="status">Connecting… this can take a few seconds.</p><button type="button" id="lvX">Close</button>`;
    document.body.appendChild(d);d.showModal();const v=d.querySelector("video"),st=d.querySelector("#lvS");
    let pc=null,cur=0,stopped=false,pend=[];
    const send=m=>API.liveSignal(att,m).catch(()=>{});
    const tick=async()=>{if(stopped)return;
      try{const r=await API.livePoll(att);
        for(const m of r.msgs){
          if(m.t==="offer"){if(pc)try{pc.close()}catch(e){}pend=[];cur=m.id;pc=new RTCPeerConnection({iceServers:r.ice||[]});const me=pc;
            pc.ontrack=e=>{v.srcObject=e.streams[0]||new MediaStream([e.track]);st.textContent="Live (no recording is made).";v.play().catch(()=>{})};
            pc.onicecandidate=e=>{if(e.candidate&&pc===me)send({t:"ice",id:cur,c:e.candidate})};
            pc.onconnectionstatechange=()=>{if(pc&&pc.connectionState==="failed")st.textContent="Could not connect directly (strict network). The 12-second pictures still work."};
            await pc.setRemoteDescription({type:"offer",sdp:m.sdp});for(const c of pend)await pc.addIceCandidate(c).catch(()=>{});pend=[];
            const a=await pc.createAnswer();await pc.setLocalDescription(a);send({t:"answer",id:cur,sdp:pc.localDescription.sdp})}
          else if(m.t==="ice"&&m.id===cur){if(pc&&pc.remoteDescription)await pc.addIceCandidate(m.c).catch(()=>{});else pend.push(m.c)}}}
      catch(e){}
      if(!stopped)setTimeout(tick,1000)};
    const close=()=>{stopped=true;if(pc)try{pc.close()}catch(e){}API.livePoll(att,true).catch(()=>{});d.close();d.remove()};
    d.querySelector("#lvX").onclick=close;d.addEventListener("cancel",e=>{e.preventDefault();close()});tick();
  }
};
