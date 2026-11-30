/* tiny dependency-free SVG charts for the dashboards: chartBars, chartLine, chartDonut */
"use strict";
const CH={green:"#14683a",gold:"#f2c230",red:"#c0392b",grey:"#8a9a90",blue:"#2f6f9f"};
const chEsc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function chartBars(el,items,{max=100,suffix="%",label="Bar chart"}={}){
  if(!items.length){el.innerHTML='<p class="muted">No data yet.</p>';return}
  const H=26,W=360,lw=118,top=4,hh=items.length*H+top;
  el.innerHTML=`<svg viewBox="0 0 ${W} ${hh}" width="100%" role="img" aria-label="${chEsc(label)}: ${items.map(i=>chEsc(i.label)+" "+i.value+suffix).join(", ")}">${items.map((it,i)=>{
    const y=top+i*H,w=Math.max(2,(W-lw-44)*Math.min(it.value,max)/max);
    return `<text x="0" y="${y+16}" font-size="10.5" fill="currentColor">${chEsc(String(it.label).slice(0,19))}</text><rect x="${lw}" y="${y+5}" width="${W-lw-44}" height="12" rx="6" fill="currentColor" opacity=".1"/><rect x="${lw}" y="${y+5}" width="${w}" height="12" rx="6" fill="${it.color||CH.green}"><animate attributeName="width" from="0" to="${w}" dur=".7s" fill="freeze"/><title>${chEsc(it.label)}: ${it.value}${suffix}</title></rect><text x="${W}" y="${y+16}" font-size="10.5" font-weight="700" text-anchor="end" fill="currentColor">${it.value}${suffix}</text>`}).join("")}</svg>`;
}
function chartLine(el,labels,series,{label="Line chart"}={}){
  const W=360,H=150,L=26,R=8,T=10,B=22,mx=Math.max(1,...series.flatMap(s=>s.values)),nice=Math.max(4,Math.ceil(mx/4)*4),n=labels.length;
  const X=i=>L+i*(W-L-R)/Math.max(1,n-1),Y=v=>T+(H-T-B)*(1-v/nice);
  const grid=[0,.5,1].map(f=>{const v=Math.round(nice*f),y=Y(v);return `<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="currentColor" opacity=".12"/><text x="${L-4}" y="${y+3}" font-size="9" text-anchor="end" fill="currentColor" opacity=".7">${v}</text>`}).join("");
  const xl=labels.map((d,i)=>(i%3===0&&i<n-2)||i===n-1?`<text x="${X(i)}" y="${H-6}" font-size="9" text-anchor="${i===n-1?"end":i===0?"start":"middle"}" fill="currentColor" opacity=".7">${chEsc(d.slice(5))}</text>`:"").join("");
  const lines=series.map(s=>{const pts=s.values.map((v,i)=>X(i)+","+Y(v)).join(" ");
    return `<polygon points="${X(0)},${Y(0)} ${pts} ${X(n-1)},${Y(0)}" fill="${s.color}" opacity=".13"/><polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${s.values.map((v,i)=>v?`<circle cx="${X(i)}" cy="${Y(v)}" r="2.8" fill="${s.color}"/>`:"").join("")}`}).join("");
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${chEsc(label)}: ${series.map(s=>chEsc(s.name)+" total "+s.values.reduce((a,b)=>a+b,0)).join(", ")} over ${n} days">${grid}${xl}${lines}</svg><div class="ch-leg">${series.map(s=>`<span><i style="background:${s.color}"></i>${chEsc(s.name)}</span>`).join("")}</div>`;
}
function chartDonut(el,parts,{centre="",label="Donut chart"}={}){
  const tot=parts.reduce((a,p)=>a+p.value,0),R=44,C=2*Math.PI*R;let off=0;
  if(!tot){el.innerHTML='<p class="muted">No data yet.</p>';return}
  el.innerHTML=`<div class="ch-donut"><svg viewBox="0 0 120 120" width="132" height="132" role="img" aria-label="${chEsc(label)}: ${parts.map(p=>chEsc(p.label)+" "+p.value).join(", ")}"><g transform="rotate(-90 60 60)"><circle cx="60" cy="60" r="${R}" fill="none" stroke="currentColor" opacity=".1" stroke-width="16"/>${parts.filter(p=>p.value).map(p=>{const len=C*p.value/tot,d=`<circle cx="60" cy="60" r="${R}" fill="none" stroke="${p.color}" stroke-width="16" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-off}"/>`;off+=len;return d}).join("")}</g><text x="60" y="64" text-anchor="middle" font-size="17" font-weight="800" fill="currentColor">${chEsc(centre||tot)}</text></svg>
  <ul class="ch-leg col">${parts.map(p=>`<li><i style="background:${p.color}"></i>${chEsc(p.label)} <b>${p.value}</b></li>`).join("")}</ul></div>`;
}
