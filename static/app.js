"use strict";
let ME=null,CSRF=null,DATA=[],MAP=null,TICK=null,RUN=0,HERO=null;
const view=$("#view");
const state={q:"",theme:"",cust:"",geom:"",mode:"cards",sort:"n",onMap:new Map()};
const THEME_COL={1:"#5B5FC7",2:"#8A6D3B",3:"#3D7EA6",4:"#C2417A",5:"#0081C6",6:"#D9730D",7:"#7A4FB5",8:"#C8472F",9:"#2F8F4E",10:"#8B8B1F",11:"#9C5B34",12:"#6B7280",13:"#0E8C86",14:"#1F7A4D",X:"#64748B"};
const GEOMS={P:"Point",L:"Line",A:"Polygon"};
const FIELD_STEP={url:0,t:1,h:1,g:1,abs:1,pur:1,kw:1,cust:2,off:2,ext:2,crs:2,tf:2,lang:2,dt:2,upd:2,q1:3,q2:3,q3:3,q4:3,q5:3,acc:3,pa:3,lim:3,lin:3,qr:3,dps:3,ogc:3};

async function api(path,{method="GET",body}={}){
  const h={};if(body)h["Content-Type"]="application/json";if(method!=="GET"&&CSRF)h["X-CSRF"]=CSRF;
  if(method!=="GET"&&!body){h["Content-Type"]="application/json";body={}}
  let r;try{r=await fetch("api/"+path,{method,headers:h,body:body&&JSON.stringify(body)})}
  catch(e){throw Object.assign(new Error("The catalog server is not reachable. Check that it is running."),{status:0})}
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(new Error(j.error||"Request failed"),{status:r.status,fields:j.fields});
  return j;
}
const toast=m=>{const t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove("on"),4000)};
const download=(n,t,m)=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([t],{type:m}));a.download=n;document.body.appendChild(a);a.click();a.remove()};
const load=async()=>{DATA=await api("datasets")};
const byId=id=>DATA.find(d=>d.i===id);
const col=r=>THEME_COL[r.h]||THEME_COL.X;
const themeName=h=>h==="X"?"No theme assigned":TN(h);
const custText=r=>{const c=cust(r);return !c?"Custodian to be designated":c+(rec(r).cc?"":" (proposed)")};
const pct=r=>Math.round(comp(r)/NF*100);
const ago=iso=>{const s=(Date.now()-new Date(iso))/1000;return s<60?"just now":s<3600?Math.floor(s/60)+" min ago":s<86400?Math.floor(s/3600)+" h ago":Math.floor(s/86400)+" d ago"};
const ring=p=>`<span class="ring" style="--p:${p}" title="Metadata ${p}% complete"><span>${p}<i>%</i></span></span>`;

// A small drawing of the layer's geometry type, varied by its id.
function glyph(r){
  let s=parseInt(String(r.i).slice(0,7),16)||7;const n=()=>(s=(s*48271)%2147483647)/2147483647;
  const c=col(r);let o="";
  for(let k=0;k<5;k++){const y=14+k*20+n()*8;o+=`<path d="M-5 ${y} C 50 ${y-24*n()}, 110 ${y+26*n()}, 165 ${y-6} S 260 ${y-18*n()}, 290 ${y}" fill="none" stroke="${c}" stroke-opacity=".17"/>`}
  if(r.g==="P")for(let k=0;k<11;k++){const x=20+n()*240,y=14+n()*68;o+=`<circle cx="${x}" cy="${y}" r="9" fill="${c}" opacity=".18"/><circle cx="${x}" cy="${y}" r="4" fill="${c}"/>`}
  else if(r.g==="L")for(let k=0;k<3;k++){let d=`M0 ${20+k*26+n()*10}`;for(let x=40;x<=280;x+=40)d+=` L${x} ${14+k*26+n()*26}`;o+=`<path d="${d}" fill="none" stroke="${c}" stroke-width="${3.5-k}" stroke-linejoin="round"/>`}
  else for(let k=0;k<3;k++){const cx=50+k*88+n()*18,cy=34+n()*30;let p=[];for(let a=0;a<7;a++){const t=a/7*6.283,R=20+n()*20;p.push((cx+Math.cos(t)*R)+","+(cy+Math.sin(t)*R*.8))}o+=`<polygon points="${p.join(" ")}" fill="${c}" fill-opacity=".28" stroke="${c}" stroke-width="2"/>`}
  return `<svg viewBox="0 0 280 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${o}</svg>`;
}

// Animated "thousand hills" contour field. The pointer raises a new hill.
function hills(canvas){
  const x=canvas.getContext("2d"),still=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w,h,raf,last=0,mx=-999,my=-999;const CELL=11;
  const peaks=Array.from({length:9},(_,i)=>({x:(i*.618)%1,y:(i*.383+.15)%1,r:.09+(i%4)*.035,a:.6+(i%3)*.3,s:.12+(i%5)*.03,p:i*1.7}));
  const size=()=>{w=canvas.clientWidth;h=canvas.clientHeight;const d=Math.min(devicePixelRatio||1,2);canvas.width=w*d;canvas.height=h*d;x.setTransform(d,0,0,d,0,0)};
  function draw(t){
    const cols=Math.ceil(w/CELL)+1,rows=Math.ceil(h/CELL)+1,v=new Float32Array(cols*rows);
    const P=peaks.map(p=>({x:(p.x+Math.sin(t*p.s+p.p)*.05)*w,y:(p.y+Math.cos(t*p.s*.8+p.p)*.09)*h,r:p.r*Math.max(w,600),a:p.a}));
    P.push({x:mx,y:my,r:90,a:1.1});
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){let s=0;for(const p of P){const dx=i*CELL-p.x,dy=j*CELL-p.y,q=(dx*dx+dy*dy)/(p.r*p.r);if(q<6)s+=p.a*Math.exp(-q)}v[j*cols+i]=s}
    x.clearRect(0,0,w,h);
    for(let L=1;L<=12;L++){const lv=L*.17;x.beginPath();
      for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
        const a=v[j*cols+i],b=v[j*cols+i+1],c=v[(j+1)*cols+i+1],d=v[(j+1)*cols+i];
        const m=(a>lv)|(b>lv)<<1|(c>lv)<<2|(d>lv)<<3;if(!m||m===15)continue;
        const X=i*CELL,Y=j*CELL,f=(p,q)=>(lv-p)/(q-p)*CELL,pts=[];
        if((a>lv)!==(b>lv))pts.push([X+f(a,b),Y]);if((b>lv)!==(c>lv))pts.push([X+CELL,Y+f(b,c)]);
        if((d>lv)!==(c>lv))pts.push([X+f(d,c),Y+CELL]);if((a>lv)!==(d>lv))pts.push([X,Y+f(a,d)]);
        for(let k=0;k+1<pts.length;k+=2){x.moveTo(...pts[k]);x.lineTo(...pts[k+1])}}
      x.strokeStyle=L%4===0?"rgba(250,210,1,.55)":`rgba(150,230,200,${.12+L*.018})`;x.lineWidth=L%4===0?1.6:1;x.stroke()}
    P.slice(0,6).forEach((p,i)=>{const k=(t*.6+i*.37)%1;x.beginPath();x.arc(p.x,p.y,4+k*16,0,7);x.strokeStyle=`rgba(120,210,255,${.7*(1-k)})`;x.stroke();x.beginPath();x.arc(p.x,p.y,3.5,0,7);x.fillStyle=i%2?"#FAD201":"#4FD0FF";x.fill()});
  }
  const loop=ms=>{if(!canvas.isConnected)return;raf=requestAnimationFrame(loop);if(ms-last<40||document.hidden)return;last=ms;draw(ms/1000)};
  const ro=new ResizeObserver(()=>{size();draw(last/1000)});ro.observe(canvas);
  canvas.parentElement.onpointermove=e=>{const b=canvas.getBoundingClientRect();mx=e.clientX-b.left;my=e.clientY-b.top;if(still)draw(0)};
  canvas.parentElement.onpointerleave=()=>{mx=my=-999};
  size();draw(0);if(!still)raf=requestAnimationFrame(loop);
  return()=>{cancelAnimationFrame(raf);ro.disconnect()};
}

/* ---------- shell and router ---------- */
function shell(){
  const at=location.hash.split("/")[1]||"";
  const L=[["","Discover"],["map","Map viewer"],["register","Register data"],["resources","Resources"],["overview","Overview"]];
  if(ME&&ME.role==="admin")L.push(["admin","Accounts"]);
  $("#nav").innerHTML=L.map(([k,n])=>`<a href="#/${k}" ${k===at?'aria-current="page"':""}>${n}</a>`).join("");
  $("#who").innerHTML=ME?`<span class="me"><b>${esc(ME.name)}</b><small>${esc(ME.institution)}${ME.role==="admin"?", administrator":""}</small></span><button class="btn ghost" id="out">Sign out</button>`:'<a class="btn sun" href="#/signin">Sign in</a>';
  const o=$("#out");if(o)o.onclick=async()=>{try{await api("logout",{method:"POST"})}catch(e){}ME=CSRF=null;await load();location.hash="#/";route()};
}
async function route(){
  const run=++RUN;
  if(MAP){MAP.remove();MAP=null}if(HERO){HERO();HERO=null}clearInterval(TICK);
  const [,a="",b]=location.hash.split("/");
  try{
    if(!DATA.length)await load();
    if(run!==RUN)return;
    shell();document.body.dataset.page=a||"home";
    if(a==="map")mapPage();else if(a==="d")detailPage(b);else if(a==="register")formPage(null);else if(a==="edit")formPage(b);
    else if(a==="resources")resourcesPage();else if(a==="overview")overviewPage();else if(a==="signin")signinPage();else if(a==="admin")adminPage();else homePage();
  }catch(e){view.innerHTML=`<div class="wrap empty"><h1>Something did not load</h1><p>${esc(e.message)}</p></div>`}
  scrollTo(0,0);
}

/* ---------- discover ---------- */
function filtered(){
  const q=state.q.toLowerCase();
  const L=DATA.filter(r=>(!q||[r.t,r.s,themeName(r.h),cust(r),rec(r).kw,rec(r).abs].join(" ").toLowerCase().includes(q))&&(!state.theme||r.h===state.theme)&&(!state.cust||cust(r)===state.cust)&&(!state.geom||r.g===state.geom));
  const S={n:(a,b)=>a.n-b.n,new:(a,b)=>b.updated.localeCompare(a.updated)||b.n-a.n,a:(a,b)=>a.t.localeCompare(b.t),c:(a,b)=>comp(a)-comp(b)};
  return L.sort(S[state.sort]);
}
function results(){
  const L=filtered(),box=$("#results");
  $("#count").textContent=`${L.length} of ${DATA.length} datasets`;
  if(!L.length){box.innerHTML='<div class="empty"><h3>No datasets match</h3><p>Clear a filter or shorten the search text.</p></div>';return}
  if(state.mode==="cards")box.innerHTML=`<div class="grid-cards">${L.map(r=>`<article class="ds" style="--t:${col(r)}">
    <a class="thumb" href="#/d/${r.i}" tabindex="-1" aria-hidden="true"><img src="vendor/thumbs/${esc(r.i)}.svg" alt="" loading="lazy" onerror="this.remove()">${glyph(r)}<span>${GEOMS[r.g]}</span></a>
    <div class="ds-b"><h3><a href="#/d/${r.i}">${esc(r.t)}</a></h3><p class="theme">${esc(themeName(r.h))}</p><p class="cu">${esc(custText(r))}</p></div>
    <footer>${ring(pct(r))}<span class="note">${okn(r)} of ${NC} NGDS checks</span>${r.url?`<button class="btn small" data-map="${r.i}">Show on map</button>`:""}</footer></article>`).join("")}</div>`;
  else box.innerHTML=`<div class="tbl"><table><thead><tr><th>Dataset</th><th>NGDS theme</th><th>Geometry</th><th>Custodian</th><th>Metadata</th><th>Checks passed</th></tr></thead><tbody>${L.map(r=>`<tr><td><a href="#/d/${r.i}">${esc(r.t)}</a></td><td>${esc(themeName(r.h))}</td><td>${GEOMS[r.g]}</td><td>${esc(custText(r))}</td><td>${pct(r)}%</td><td>${okn(r)} of ${NC}</td></tr>`).join("")}</tbody></table></div>`;
}
async function ticker(){
  try{const A=await api("activity"),el=$("#feed");if(!el)return;
    el.innerHTML=A.length?A.map(a=>`<li><b>${esc(a.who)}</b> ${esc(a.action)} ${a.dataset_id?`<a href="#/d/${esc(a.dataset_id)}">${esc(a.title)}</a>`:esc(a.title)} <span>${ago(a.at)}</span></li>`).join(""):"<li>Registrations and edits appear here as they happen.</li>";
    if(A[0]&&ticker.top&&A[0].at>ticker.top){await load();if($("#results"))results()}
    ticker.top=A[0]?A[0].at:ticker.top||"0";
  }catch(e){}
}
function homePage(){
  const counts={};DATA.forEach(r=>counts[r.h]=(counts[r.h]||0)+1);
  const custs=[...new Set(DATA.map(cust).filter(Boolean))].sort();
  view.innerHTML=`<section class="hero"><canvas></canvas><div class="wrap">
    <h1>Find the map data of a thousand hills</h1>
    <p>Rwanda's government geospatial datasets in one place. Search them, see them on the map, and register your own to the National Geospatial Data Standard.</p>
    <div class="search"><input id="q" type="search" placeholder="Try roads, wetland, health or NLA" value="${esc(state.q)}" aria-label="Search datasets"><a class="btn sun" href="#/map">Open the map</a><a class="btn ghost" href="#/register">Register data</a></div>
    <dl class="stats"><div><dt>Datasets</dt><dd>${DATA.length}</dd></div><div><dt>Themes with data</dt><dd>${Object.keys(counts).filter(k=>k!=="X").length}<small> of 14</small></dd></div><div><dt>With a live service</dt><dd>${DATA.filter(r=>r.url).length}</dd></div></dl>
  </div></section>
  <div class="live"><div class="wrap"><strong><i></i>Latest activity</strong><ul id="feed"></ul></div></div>
  <div class="wrap">
    <h2>Browse by national data theme</h2>
    <div class="themes">${Object.keys(TH).map(k=>`<button style="--t:${THEME_COL[k]}" data-theme-id="${k}" aria-pressed="${state.theme===k}"><b>${counts[k]||0}</b><span>${esc(themeName(k))}</span></button>`).join("")}</div>
    <div class="bar"><select id="fc" aria-label="Custodian"><option value="">All custodians</option>${custs.map(c=>`<option ${c===state.cust?"selected":""}>${esc(c)}</option>`).join("")}</select>
      <select id="fg" aria-label="Geometry"><option value="">All geometry types</option>${Object.entries(GEOMS).map(([k,v])=>`<option value="${k}" ${k===state.geom?"selected":""}>${v}</option>`).join("")}</select>
      <select id="fs" aria-label="Sort"><option value="n">Register order</option><option value="new">Recently updated</option><option value="a">Name A to Z</option><option value="c">Least complete first</option></select>
      <span class="count" id="count"></span>
      <span class="seg2" role="group" aria-label="View"><button data-mode="cards">Cards</button><button data-mode="table">Table</button></span></div>
    <div id="results"></div>
  </div>`;
  HERO=hills(view.querySelector("canvas"));
  $("#fs").value=state.sort;
  const modes=()=>view.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.mode===state.mode));
  $("#q").oninput=e=>{state.q=e.target.value;results()};
  $("#q").onkeydown=e=>{if(e.key==="Enter")$("#results").scrollIntoView({behavior:"smooth"})};
  $("#fc").onchange=e=>{state.cust=e.target.value;results()};
  $("#fg").onchange=e=>{state.geom=e.target.value;results()};
  $("#fs").onchange=e=>{state.sort=e.target.value;results()};
  view.querySelectorAll("[data-theme-id]").forEach(b=>b.onclick=()=>{state.theme=state.theme===b.dataset.themeId?"":b.dataset.themeId;view.querySelectorAll("[data-theme-id]").forEach(x=>x.setAttribute("aria-pressed",x.dataset.themeId===state.theme));results()});
  view.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;modes();results()});
  $("#results").onclick=e=>{const b=e.target.closest("[data-map]");if(b){addToMap(b.dataset.map);location.hash="#/map"}};
  modes();results();ticker.top=null;ticker();TICK=setInterval(ticker,15000);
}

/* ---------- map viewer ---------- */
function addToMap(id){
  if(state.onMap.has(id))return;
  const used=[...state.onMap.values()].map(v=>v.color);
  state.onMap.set(id,{color:PALETTE.find(c=>!used.includes(c))||PALETTE[state.onMap.size%PALETTE.length],visible:true,opacity:1,status:"Loading",data:null,layer:null,zoom:true});
}
function mapPage(){
  view.innerHTML=`<div class="viewer"><aside>
      <h1>Map viewer</h1>
      <div id="active"></div>
      <h2>Add layers</h2><input id="mq" type="search" placeholder="Search layers" aria-label="Search layers"><ul id="cat"></ul>
    </aside><div id="bigmap" class="map"></div></div>`;
  MAP=makeMap("bigmap");const run=RUN;
  const paint=(s)=>{if(!s.layer)return;s.layer.setStyle({opacity:s.opacity,fillOpacity:(s.layer.ext?.06:.18)*s.opacity});s.layer.eachLayer?.(l=>{if(l instanceof L.CircleMarker)l.setStyle({opacity:s.opacity,fillOpacity:s.opacity})})};
  function place(id,s){
    const r=byId(id);
    s.layer=s.data&&s.data.features.length?featureLayer(s.data.features,s.color):extentLayer(rec(r).ext,s.color);
    if(!s.layer)return;s.layer.ext=!(s.data&&s.data.features.length);
    if(s.visible){s.layer.addTo(MAP);paint(s)}
    if(s.zoom){fit(MAP,s.layer);s.zoom=false}
  }
  async function fetchLayer(id){
    const s=state.onMap.get(id),r=byId(id);
    try{if(!s.data){if(!r.url)throw new Error("No service address. Showing the recorded extent.");s.data=await api(`datasets/${id}/features`)}
      s.status=s.data.features.length?`${s.data.features.length} features${s.data.truncated?" (first "+s.data.features.length+" only)":""}`:"The service returned no features"}
    catch(e){s.status=e.message}
    if(run!==RUN||state.onMap.get(id)!==s)return;
    place(id,s);active();
  }
  function active(){
    const box=$("#active");
    box.innerHTML=state.onMap.size?`<ul class="layers">${[...state.onMap].map(([id,s])=>{const r=byId(id);return r?`<li data-id="${id}" style="--c:${s.color}">
      <label><input type="checkbox" data-a="vis" ${s.visible?"checked":""}><span class="sw ${r.g}"></span><b>${esc(r.t)}</b></label>
      <p class="note">${esc(s.status)}</p>
      <div class="row"><input type="range" min="0.1" max="1" step="0.1" value="${s.opacity}" data-a="op" aria-label="Opacity of ${esc(r.t)}"><button class="link" data-a="zoom">Zoom to</button>${s.data?'<button class="link" data-a="dl">GeoJSON</button>':""}<a href="#/d/${id}">Details</a><button class="link" data-a="rm">Remove</button></div></li>`:""}).join("")}</ul>`
      :'<p class="hint">No layers on the map yet. Pick one below to see it over satellite imagery, streets or a light basemap.</p>';
  }
  function catalogue(){
    const q=$("#mq").value.toLowerCase();
    $("#cat").innerHTML=DATA.filter(r=>(r.t+" "+themeName(r.h)).toLowerCase().includes(q)).sort((a,b)=>a.t.localeCompare(b.t))
      .map(r=>`<li><button data-add="${r.i}" aria-pressed="${state.onMap.has(r.i)}" style="--t:${col(r)}"><i></i><span>${esc(r.t)}<small>${esc(themeName(r.h))}${r.url?"":", extent only"}</small></span><em>${state.onMap.has(r.i)?"Added":"Add"}</em></button></li>`).join("");
  }
  const drop=id=>{const s=state.onMap.get(id);s?.layer?.remove();state.onMap.delete(id);active();catalogue()};
  $("#mq").oninput=catalogue;
  $("#cat").onclick=e=>{const b=e.target.closest("[data-add]");if(!b)return;const id=b.dataset.add;if(state.onMap.has(id))return drop(id);addToMap(id);active();catalogue();fetchLayer(id)};
  $("#active").onclick=e=>{const b=e.target.closest("button[data-a]");if(!b)return;const id=b.closest("li").dataset.id,s=state.onMap.get(id);
    if(b.dataset.a==="rm")drop(id);if(b.dataset.a==="zoom")fit(MAP,s.layer);
    if(b.dataset.a==="dl")download(std(byId(id))+".geojson",JSON.stringify({type:"FeatureCollection",features:s.data.features}),"application/geo+json")};
  $("#active").oninput=e=>{const a=e.target.dataset.a;if(!a)return;const s=state.onMap.get(e.target.closest("li").dataset.id);
    if(a==="op"){s.opacity=+e.target.value;paint(s)}
    if(a==="vis"){s.visible=e.target.checked;if(s.layer){s.visible?(s.layer.addTo(MAP),paint(s)):s.layer.remove()}}};
  active();catalogue();
  for(const id of [...state.onMap.keys()]){if(!byId(id))state.onMap.delete(id);else{state.onMap.get(id).zoom=true;fetchLayer(id)}}
}

/* ---------- dataset page ---------- */
function recordTable(r){
  const e=rec(r),link=v=>/^https?:\/\//.test(v)?`<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>`:esc(v);
  const G_=[["What it is",[["Title",r.t,1],["Abstract",e.abs,1],["Purpose",e.pur,1],["NGDS theme",r.h!=="X"?TN(r.h):"",1],["Keywords",e.kw,1],["Geometry",GEOMS[r.g],1]]],
    ["Who and where",[["Custodian",cust(r)?custText(r):"",1],["Contact information",e.off,1],["Geographic extent (W,S,E,N)",e.ext,1],["Stored CRS",e.crs,1],["Service CRS",e.scrs],["Transformations",e.tf],["Language",e.lang,1],["Revision date",e.dt,1],["Update cycle",e.upd?UPD[e.upd][0]:"",1]]],
    ["Quality and use",[["Lineage",e.lin,1],["Accuracy statement",e.pa],["Quality scores",QE.filter(([k])=>e[k]!==undefined&&e[k]!=="").map(([k,n])=>n+" "+e[k]).join("; ")],["Known limitations",e.lim],["Usage constraints",e.acc,1]]],
    ["Access",[["OGC services",e.ogc],["Quality report",e.qr],["Data Product Specification",e.dps],["Record identifier",r.i,1],["Standard file name",std(r)]]]];
  return G_.map(([h,R])=>`<h3>${h}</h3><dl class="kv">${R.map(([k,v,m])=>`<dt>${k}</dt><dd>${v?link(String(v)):`<span class="${m?"miss":"note"}">${m?"Missing":"Not recorded"}</span>`}</dd>`).join("")}</dl>`).join("");
}
function checkList(r){
  const SB={ok:"Pass",warn:"Review",bad:"Fail"},C=chk(r);
  return `<ul class="checks">${C.map(x=>`<li class="${x.st}"><span>${SB[x.st]}</span><div><b>${x.lb}</b><p>${esc(x.m)} <small>Clause ${x.cl}</small></p></div></li>`).join("")}</ul>`;
}
function detailPage(id){
  const r=byId(id);
  if(!r){view.innerHTML='<div class="wrap empty"><h1>Dataset not found</h1><p><a href="#/">Back to all datasets</a></p></div>';return}
  view.innerHTML=`<section class="band" style="--t:${col(r)}"><div class="wrap"><div><p><a href="#/">All datasets</a></p><h1>${esc(r.t)}</h1><p>${esc(themeName(r.h))}. ${GEOMS[r.g]} data. ${esc(custText(r))}.</p></div>
    <div class="row">${ring(pct(r))}<button class="btn sun" id="tomap">Open in map viewer</button>${r.canEdit?`<a class="btn ghost" href="#/edit/${r.i}">Edit record</a>`:""}${r.canDelete?'<button class="btn ghost" id="del">Delete</button>':""}</div></div></section>
  <div class="wrap split"><section class="panel"><div class="tabs" role="tablist"><button role="tab" data-t="meta">Metadata</button><button role="tab" data-t="ngds">NGDS checks (${okn(r)} of ${NC})</button><button role="tab" data-t="xml">ISO 19115 XML</button></div><div id="tab"></div></section>
    <aside class="sticky"><div id="mini" class="map"></div><p class="note" id="mm" role="status"></p><div class="dlbox" id="acts"></div></aside></div>`;
  const tab=n=>{view.querySelectorAll("[data-t]").forEach(b=>b.setAttribute("aria-selected",b.dataset.t===n));const T=$("#tab");
    if(n==="meta")T.innerHTML=recordTable(r);else if(n==="ngds")T.innerHTML=checkList(r);
    else{T.innerHTML='<div class="row"><button class="btn" id="dx">Download XML</button><button class="btn line" id="cx">Copy XML</button></div><textarea id="xo" readonly aria-label="ISO 19115 XML"></textarea>';$("#xo").value=xml(r);
      $("#dx").onclick=()=>download(std(r)+".xml",xml(r),"application/xml");$("#cx").onclick=async()=>{try{await navigator.clipboard.writeText(xml(r));toast("XML copied")}catch(e){$("#xo").select()}}}};
  view.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>tab(b.dataset.t));tab("meta");
  $("#tomap").onclick=()=>{addToMap(r.i);location.hash="#/map"};
  const d=$("#del");if(d)d.onclick=async()=>{if(!confirm(`Delete "${r.t}" from the register? This cannot be undone.`))return;try{await api("datasets/"+r.i,{method:"DELETE"});state.onMap.delete(r.i);await load();toast("Record deleted");location.hash="#/"}catch(e){toast(e.message)}};
  MAP=makeMap("mini");const run=RUN,M=$("#mm"),box=extentLayer(rec(r).ext,"#FAD201");
  if(box){box.addTo(MAP);fit(MAP,box)}
  if(!r.url){M.textContent=box?"No service address. The dashed box is the recorded extent.":"No service address or extent recorded, so there is nothing to draw.";return}
  M.textContent="Loading features from the service…";
  api(`datasets/${r.i}/features`).then(j=>{if(run!==RUN)return;const g=featureLayer(j.features,"#FAD201").addTo(MAP);if(j.features.length)fit(MAP,g);
    M.textContent=`${j.features.length} features shown${j.truncated?" (the service has more)":""}. Select one to see its attributes.`;
    renderDownloads(r,j.features)})
  .catch(e=>{if(run===RUN)M.textContent="Preview unavailable. "+e.message});
}

/* ---------- registration and editing ---------- */
const STEPS=["Data source","Description","Custody, place and time","Quality and access","Check and submit"];
function formPage(id){
  if(!ME){sessionStorage.setItem("after",location.hash);view.innerHTML='<div class="wrap empty"><h1>Sign in to register data</h1><p>Only signed-in users can add or change records, so every entry has an accountable owner.</p><p><a class="btn" href="#/signin">Sign in or request an account</a></p></div>';return}
  const old=id?byId(id):null;
  if(id&&(!old||!old.canEdit)){view.innerHTML='<div class="wrap empty"><h1>You cannot edit this record</h1><p>You can edit records you registered or that your institution looks after.</p></div>';return}
  const DKEY="rwanda-geospatial-catalog-draft-"+ME.id;
  let d={t:"",h:"",g:"",url:"",meta:{lang:"English"}},preview=null,step=0,errs={},layer=null;
  if(old)d={t:old.t,h:old.h,g:old.g,url:old.url,meta:{...old.meta}};
  else{try{const s=JSON.parse(localStorage.getItem(DKEY));if(s&&s.meta)d=s}catch(e){}
    if(!d.meta.cust&&ALL.includes(ME.institution))d.meta.cust=ME.institution;
    if(!d.meta.off)d.meta.off=`${ME.name}, ${ME.email}`}
  const strict=!old||!old.seeded;
  const keep=()=>{if(!old)try{localStorage.setItem(DKEY,JSON.stringify(d))}catch(e){}};
  const asRecord=()=>({i:old?old.i:"new",t:d.t||"Untitled",s:(d.t||"Dataset").replace(/[^A-Za-z0-9]+/g,"_"),g:d.g||"P",h:d.h||"X",c:d.meta.cust||"TBD",url:d.url,kind:old&&old.url===d.url?old.kind:/(Feature|Map)Server/i.test(d.url)?"arcgis":/wfs/i.test(d.url)?"wfs":"geojson",meta:qual({...d.meta})});
  const qual=m=>{const s=QE.map(([k])=>m[k]).filter(v=>v!==undefined&&v!=="").map(Number);if(s.length){m.q=Math.round(s.reduce((a,b)=>a+b,0)/s.length);m.qn=s.length}return m};
  const val=k=>["t","h","g","url"].includes(k)?d[k]:d.meta[k]??"";
  const F=(k,label,{req,help,type="text",opts,rows,ph,full=true}={})=>{
    const v=val(k),a=`name="${k}" id="i-${k}" ${errs[k]?'aria-invalid="true"':""}`;
    const c=opts?`<select ${a}><option value="">Choose…</option>${opts.map(([o,n])=>`<option value="${esc(o)}" ${String(o)===String(v)?"selected":""}>${esc(n)}</option>`).join("")}</select>`
      :rows?`<textarea ${a} rows="${rows}" placeholder="${esc(ph)}">${esc(v)}</textarea>`
      :`<input ${a} type="${type}" value="${esc(v)}" placeholder="${esc(ph)}" ${type==="number"?'min="0" max="100"':""}>`;
    return `<div class="f ${full?"full":""}"><label for="i-${k}">${label}${req&&strict?' <em>required</em>':""}</label>${c}${errs[k]?`<p class="err">${esc(errs[k])}</p>`:help?`<p class="help">${help}</p>`:""}</div>`};
  const pane=[
    ()=>`<p class="lead">Start with the service that holds the data. The catalog reads it, fills in what it can and draws it on the map. No service yet? Leave this empty and continue.</p>
      ${F("url","Feature service address",{ph:"https://geodata.rw/server/rest/services/…/FeatureServer/0",help:"ArcGIS FeatureServer or MapServer layer, OGC WFS (with typeNames) or a GeoJSON address."})}
      <div class="full"><button type="button" class="btn" id="read">Read service and preview</button> <span id="rmsg" class="note" role="status"></span></div>`,
    ()=>F("t","Title",{req:1,ph:"e.g. Health facilities of Rwanda"})+F("h","National data theme",{req:1,opts:[...THEMES_(),...(old&&old.h==="X"?[["X","None of the 14 themes"]]:[])],help:"One of the 14 themes in the National Geospatial Data Standard.",full:false})+F("g","Geometry type",{req:1,opts:Object.entries(GEOMS),full:false})
      +F("abs","Abstract",{req:1,rows:4,help:"What the data shows, the area covered and the period. At least 30 characters."})+F("pur","Purpose (intended use)",{req:1,rows:2})+F("kw","Keywords",{req:1,ph:"roads, transport, Rwanda, 2026",help:"Subject, place and time words, separated by commas."}),
    ()=>F("cust","Custodian institution",{req:1,opts:ALL.map(x=>[x,x+(d.h&&TH[d.h]&&TH[d.h][2].includes(x)?" (theme custodian)":"")]),help:d.h&&TH[d.h]&&TH[d.h][2].length?"The standard names "+TH[d.h][2].join(", ")+" for this theme. An administrator confirms custodianship.":"An administrator confirms custodianship."})
      +(ME.role==="admin"?`<div class="f full"><label class="tick"><input type="checkbox" name="cc" ${d.meta.cc?"checked":""}> Custodian is confirmed in the Custodianship Register</label></div>`:"")
      +F("off","Contact information",{req:1,ph:"Name, email, phone"})+F("ext","Geographic extent (west,south,east,north)",{req:1,ph:"28.86,-2.84,30.90,-1.05",help:"Decimal degrees."})
      +`<div class="full row"><button type="button" class="btn line small" id="draw">Draw on the map</button><button type="button" class="btn line small" id="rw">Use all of Rwanda</button></div>`
      +F("crs","Stored coordinate system",{req:1,opts:CRS.filter(Boolean).map(x=>[x,x]),help:"Official data is kept in TM Rwanda (ITRF 2005). Another system needs NLA authorisation."})
      +F("tf","Transformations applied",{ph:"If any"})+F("lang","Dataset language",{req:1,opts:["English","Kinyarwanda","French"].map(x=>[x,x]),full:false})
      +F("dt","Date of last revision",{req:1,type:"date",full:false})+F("upd","Update cycle",{req:1,opts:Object.entries(UPD).map(([k,v])=>[k,v[0]]),full:false}),
    ()=>F("lin","Lineage",{req:1,rows:3,help:"Where the data came from, how it was collected, processing steps and quality assurance."})+F("acc","Usage constraints (access level)",{req:1,opts:["Open","Restricted","Internal"].map(x=>[x,x]),help:"Restricted and Internal data can be previewed only by signed-in users."})
      +F("pa","Accuracy statement",{rows:2,ph:"e.g. horizontal RMSE 2.5 m"})+F("lim","Known limitations",{rows:2})
      +`<h3 class="full">ISO 19157 quality scores, 0 to 100, if assessed</h3>`+QE.map(([k,n])=>F(k,n,{type:"number",full:false})).join("")
      +F("qr","Quality report link",{ph:"https://"})+F("dps","Data Product Specification link (ISO 19131)",{ph:"https://"})+F("ogc","OGC service links, one per line",{rows:2,ph:"WMS, WFS, WMTS, WCS or CSW"}),
    ()=>{const r=asRecord(),miss=missing();return `<div class="full summary">${ring(pct(r))}<div><h3>${miss.length?`${miss.length} required field${miss.length>1?"s":""} still empty`:"Ready to submit"}</h3><p>${miss.length?miss.map(([k,n])=>`<button type="button" class="link" data-go="${k}">${n}</button>`).join(", "):"All required metadata is filled in."}</p></div></div><div class="full"><h3>How the record measures against the standard</h3>${checkList(r)}</div>`}];
  const LABEL={t:"Title",h:"Theme",g:"Geometry type",abs:"Abstract",pur:"Purpose",kw:"Keywords",cust:"Custodian",off:"Contact information",ext:"Extent",crs:"Coordinate system",lang:"Language",dt:"Revision date",upd:"Update cycle",lin:"Lineage",acc:"Access level"};
  const missing=()=>strict?Object.entries(LABEL).filter(([k])=>!val(k)):["t","g"].filter(k=>!val(k)).map(k=>[k,LABEL[k]]);
  view.innerHTML=`<div class="wrap"><header class="ph"><h1>${old?"Edit "+esc(old.t):"Register a dataset"}</h1><p>The form follows the mandatory metadata of the National Geospatial Data Standard and exports as ISO 19115.${old?"":" Your draft is saved in this browser."}</p></header>
    <ol class="steps">${STEPS.map((s,i)=>`<li><button type="button" data-step="${i}">${s}</button></li>`).join("")}</ol>
    <div class="split"><form id="form" class="panel" novalidate><div id="pane" class="fields"></div><p class="err" id="ferr" role="alert"></p>
      <div class="nav"><button type="button" class="btn line" id="back">Back</button><span class="grow"></span>${old?'<button type="button" class="btn line" id="savenow">Save changes</button>':'<button type="button" class="link" id="clear">Clear form</button>'}<button type="button" class="btn" id="next"></button></div></form>
      <aside class="sticky"><div id="fmap" class="map"></div><p class="note" id="fm" role="status">Map preview</p></aside></div></div>`;
  MAP=makeMap("fmap");const run=RUN;
  const redraw=(zoom)=>{layer?.remove();layer=preview&&preview.length?featureLayer(preview,"#FAD201"):extentLayer(d.meta.ext,"#FAD201");if(layer){layer.addTo(MAP);if(zoom)fit(MAP,layer)}
    $("#fm").textContent=preview&&preview.length?`Previewing ${preview.length} features from the service.`:layer?"Showing the recorded extent.":"The map shows your data once you read a service or set an extent."};
  function show(n){step=n;$("#pane").innerHTML=pane[n]();
    view.querySelectorAll("[data-step]").forEach((b,i)=>{b.setAttribute("aria-current",i===n?"step":"false");b.parentElement.classList.toggle("bad",Object.keys(errs).some(k=>FIELD_STEP[k]===i))});
    $("#back").disabled=n===0;$("#next").textContent=n===4?(old?"Save changes":"Register dataset"):"Continue";
    const rb=$("#read");if(rb)rb.onclick=readService;
    const dr=$("#draw");if(dr)dr.onclick=async()=>{toast("Drag a box on the map");preview=null;layer?.remove();const e=await drawExtent(MAP);if(run!==RUN)return;if(e){d.meta.ext=e;keep();show(2)}redraw(false)};
    const rw=$("#rw");if(rw)rw.onclick=()=>{d.meta.ext="28.86,-2.84,30.90,-1.05";keep();show(2);redraw(true)};
  }
  async function readService(){
    const m=$("#rmsg"),b=$("#read");if(!d.url){m.textContent="Enter a service address first.";return}
    b.disabled=true;m.textContent="Reading the service…";
    try{const j=await api("inspect",{method:"POST",body:{url:d.url}});if(run!==RUN)return;
      const f=j.found;let n=0;
      for(const k of ["t","g"])if(f[k]&&!d[k]){d[k]=f[k];n++}
      for(const k of ["abs","ext","dt"])if(f[k]&&!d.meta[k]){d.meta[k]=f[k];n++}
      for(const k of ["scrs","fc"])if(f[k])d.meta[k]=f[k];
      preview=j.features;keep();redraw(true);errs={};
      m.textContent=`Read ${f.fc} features and filled ${n} empty field${n===1?"":"s"}. Check them in the next steps. The stored coordinate system is not known from a service, so record it yourself.`}
    catch(e){if(run===RUN)m.textContent=e.message}
    b.disabled=false;
  }
  const form=$("#form");
  form.oninput=e=>{const k=e.target.name;if(!k)return;const v=e.target.type==="checkbox"?(e.target.checked?1:0):e.target.value;
    if(["t","h","g","url"].includes(k)){if(k==="url"&&v!==d.url){preview=null;delete d.meta.scrs;delete d.meta.fc}d[k]=v}else d.meta[k]=v;keep()};
  form.onchange=e=>{if(e.target.name==="ext"){preview=null;redraw(true)}};
  form.onsubmit=e=>e.preventDefault();
  async function submit(){
    errs={};$("#ferr").textContent="";
    try{const body={t:d.t,h:d.h,g:d.g,url:d.url.trim(),meta:d.meta,version:old&&old.version};
      const r=await api(old?"datasets/"+old.i:"datasets",{method:old?"PUT":"POST",body});
      if(!old)try{localStorage.removeItem(DKEY)}catch(e){}
      state.onMap.delete(r.i);await load();toast(old?"Changes saved":"Dataset registered");location.hash="#/d/"+r.i}
    catch(e){if(e.status===401){ME=CSRF=null;sessionStorage.setItem("after",location.hash);location.hash="#/signin";return}
      errs=e.fields||{};const first=Math.min(...Object.keys(errs).map(k=>FIELD_STEP[k]??4));show(Number.isFinite(first)?first:step);$("#ferr").textContent=e.message}
  }
  view.querySelector(".steps").onclick=e=>{const b=e.target.closest("[data-step]");if(b)show(+b.dataset.step)};
  $("#pane").onclick=e=>{const b=e.target.closest("[data-go]");if(b){show(FIELD_STEP[b.dataset.go]);$("#i-"+b.dataset.go)?.focus()}};
  $("#back").onclick=()=>show(step-1);
  $("#next").onclick=()=>step<4?show(step+1):submit();
  const sn=$("#savenow");if(sn)sn.onclick=submit;
  const cl=$("#clear");if(cl)cl.onclick=()=>{try{localStorage.removeItem(DKEY)}catch(e){}route()};
  show(0);redraw(true);
  if(old&&old.url)api(`datasets/${old.i}/features`).then(j=>{if(run===RUN&&d.url===old.url){preview=j.features;redraw(true)}}).catch(()=>{});
}
const THEMES_=()=>Object.keys(TH).filter(k=>k!=="X").sort((a,b)=>a-b).map(k=>[k,k+". "+TN(k)]);

/* ---------- accounts ---------- */
function signinPage(){
  view.innerHTML=`<div class="wrap auth">
    <form class="panel" id="in"><h1>Sign in</h1><div class="f"><label for="le">Email</label><input id="le" name="email" type="email" autocomplete="username" required></div><div class="f"><label for="lp">Password</label><input id="lp" name="password" type="password" autocomplete="current-password" required></div><p class="err" role="alert"></p><button class="btn">Sign in</button></form>
    <form class="panel" id="up" novalidate><h2>Request an account</h2><p class="note">An administrator approves new accounts before they can register data.</p>
      <div class="f"><label for="sn">Full name</label><input id="sn" name="name" autocomplete="name"></div><div class="f"><label for="se">Work email</label><input id="se" name="email" type="email" autocomplete="email"></div>
      <div class="f"><label for="si">Institution</label><select id="si" name="institution"><option value="">Choose…</option>${[...ALL,"Other"].map(x=>`<option>${x}</option>`).join("")}</select></div>
      <div class="f"><label for="sp">Password (10+ characters)</label><input id="sp" name="password" type="password" autocomplete="new-password"></div><p class="err" role="alert"></p><button class="btn line">Send request</button></form></div>`;
  $("#in").onsubmit=async e=>{e.preventDefault();const f=e.target;try{const j=await api("login",{method:"POST",body:Object.fromEntries(new FormData(f))});ME=j.user;CSRF=j.csrf;await load();
    const to=sessionStorage.getItem("after")||"#/";sessionStorage.removeItem("after");if(location.hash===to)route();else location.hash=to}catch(x){f.querySelector(".err").textContent=x.message}};
  $("#up").onsubmit=async e=>{e.preventDefault();const f=e.target,m=f.querySelector(".err");try{await api("signup",{method:"POST",body:Object.fromEntries(new FormData(f))});f.reset();m.textContent="";toast("Request sent. You can sign in once it is approved.")}catch(x){m.textContent=x.fields?Object.values(x.fields).join(" "):x.message}};
}
async function adminPage(){
  if(!ME||ME.role!=="admin"){location.hash="#/signin";return}
  const run=RUN,U=await api("users");if(run!==RUN)return;
  view.innerHTML=`<div class="wrap"><header class="ph"><h1>Accounts</h1><p>Approve requests and choose who administers the catalog.</p></header><div class="tbl"><table><thead><tr><th>Name</th><th>Email</th><th>Institution</th><th>Status</th><th>Role</th><th>Actions</th></tr></thead><tbody>${U.map(u=>`<tr data-id="${u.id}" data-status="${u.status}" data-role="${u.role}"><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.institution)}</td><td><span class="pill ${u.status}">${u.status}</span></td><td>${u.role}</td><td>${u.id===ME.id?'<span class="note">Your account</span>':`${u.status!=="active"?'<button class="btn small" data-s="active">Approve</button>':'<button class="btn line small" data-s="disabled">Disable</button>'} <button class="link" data-r="${u.role==="admin"?"contributor":"admin"}">${u.role==="admin"?"Remove admin":"Make admin"}</button>`}</td></tr>`).join("")}</tbody></table></div></div>`;
  view.querySelector("tbody").onclick=async e=>{const b=e.target.closest("button");if(!b)return;const t=b.closest("tr").dataset;try{await api("users/"+t.id,{method:"PUT",body:{status:b.dataset.s||t.status,role:b.dataset.r||t.role}});adminPage()}catch(x){toast(x.message)}};
}

/* ---------- resources ---------- */
function resourcesPage(){
  view.innerHTML=`<div class="wrap resources">
    <section class="page-head"><h1>Resources</h1><p>Standards, guides and tools to help you prepare geospatial data and metadata that meet Rwanda's National Geospatial Data Standard (NGDS).</p></section>

    <section class="panel res-group">
      <h2>National standard</h2>
      <article class="res-card">
        <div>
          <p class="eyebrow">Official document</p>
          <h3>National Geospatial Data Standard (NGDS), Edition 1</h3>
          <p>The reference standard published by the National Land Authority (NLA). It defines Rwanda's geodetic framework (TM Rwanda / ITRF2005, EGM2008 heights), required exchange formats (GeoPackage for vector, GeoJSON for web/API, GeoTIFF for raster), data quality rules, metadata requirements, and naming conventions. Use this document when you need the authoritative clause or a definitive requirement.</p>
          <p class="note">Source: NLA / lands.rw. Opens the official PDF.</p>
        </div>
        <div class="res-actions">
          <a class="btn" href="https://www.lands.rw/fileadmin/user_upload/LANDS/Publications/Regulations/Guidelines/National_Geospatial_Data_Standard_Edition_1_Final__To_be_published_.pdf" target="_blank" rel="noopener">Open standard (PDF)</a>
        </div>
      </article>
    </section>

    <section class="panel res-group">
      <h2>Compliance checker (Rwanda GeoComply)</h2>
      <p class="note">Rwanda GeoComply checks a dataset against key NGDS requirements: TM Rwanda CRS (by parameters), location inside Rwanda, exchange format, naming/IDs, geometry validity, vertical reference, imagery resolution, and mandatory metadata. It produces an HTML/JSON report and can create an NGDS metadata sidecar plus ISO 19139 XML. The same rule engine is used by the QGIS plugin, ArcGIS Pro toolbox and command line.</p>
      <div class="res-list">
        <article class="res-card">
          <div>
            <p class="eyebrow">QGIS 3.16+</p>
            <h3>QGIS plugin</h3>
            <p>Install in QGIS to check the active layer or a folder of layers. Includes a metadata editor that fills CRS/extent automatically and saves <code>.ngds.json</code> and ISO 19139 XML next to your data. Install via <em>Plugins &gt; Manage and Install Plugins &gt; Install from ZIP</em>.</p>
          </div>
          <div class="res-actions"><a class="btn line" href="resources/rwanda-geocomply/rwanda_geocomply_0.1.0_qgis.zip" download>Download QGIS plugin (.zip)</a></div>
        </article>
        <article class="res-card">
          <div>
            <p class="eyebrow">ArcGIS Pro 2.9 / 3.x</p>
            <h3>ArcGIS Pro toolbox</h3>
            <p>Python toolbox for ArcGIS Pro. Unzip it, then in the Catalog pane choose <em>Toolboxes &gt; Add Toolbox</em> and select <code>RwandaGeoComply.pyt</code>. Run <em>Check NGDS Compliance</em> on a folder, geodatabase or GeoTIFF, or use <em>Create / Edit NGDS Metadata</em> to produce the metadata sidecar and ISO 19139 XML.</p>
          </div>
          <div class="res-actions"><a class="btn line" href="resources/rwanda-geocomply/RwandaGeoComply_ArcGISPro_0.1.0.zip" download>Download ArcGIS Pro toolbox (.zip)</a></div>
        </article>
        <article class="res-card">
          <div>
            <p class="eyebrow">Python 3.7+ (no GIS required)</p>
            <h3>Command-line checker</h3>
            <p>Run compliance checks in any Python 3.7+ environment, including automated QA pipelines. Example: <code>python -m rwgeocomply check data/ --purpose official --html report.html --json report.json</code>. Also supports <code>init</code> (create metadata sidecar), <code>export</code> (ISO 19139 XML) and <code>crs</code> (check a CRS definition).</p>
          </div>
          <div class="res-actions"><a class="btn line" href="resources/rwanda-geocomply/rwanda_geocomply_0.1.0_cli.zip" download>Download CLI package (.zip)</a></div>
        </article>
        <article class="res-card">
          <div>
            <p class="eyebrow">Developers / reviewers</p>
            <h3>Source code</h3>
            <p>Full source for the shared <code>rwgeocomply</code> rule engine, QGIS plugin, ArcGIS toolbox, tests and demo data. Useful for reviewing rules, adapting the profile, or packaging internally. The rules are defined in <code>rwgeocomply/profiles/ngds_ed1.json</code>.</p>
          </div>
          <div class="res-actions"><a class="btn line" href="resources/rwanda-geocomply/rwanda_geocomply_0.1.0_source.zip" download>Download source (.zip)</a></div>
        </article>
      </div>
    </section>

    <section class="panel res-group">
      <h2>Sample files</h2>
      <p class="note">Small example files you can use to test the checker or see the expected metadata format. They are for learning and testing, not for official use.</p>
      <div class="res-list">
        <article class="res-card">
          <div><p class="eyebrow">Sample report</p><h3>NGDS compliance report example</h3><p>An example HTML report produced by Rwanda GeoComply. It shows how findings are presented, including the clause, severity and suggested fix.</p></div>
          <div class="res-actions"><a class="btn line" href="resources/rwanda-geocomply/NGDS_sample_report.html" target="_blank" rel="noopener">Open sample report</a></div>
        </article>
        <article class="res-card">
          <div><p class="eyebrow">Sample metadata</p><h3>NGDS metadata sidecar example (.json)</h3><p>A filled metadata record in the <code>.ngds.json</code> format used by the checker. Use it as a reference for required fields such as title, abstract, custodian, extent, CRS, lineage and quality.</p></div>
          <div class="res-actions"><a class="btn line" href="resources/rwanda-geocomply/kigali_control.kigali_control.ngds.json" download>Download sample metadata (.json)</a></div>
        </article>
        <article class="res-card">
          <div><p class="eyebrow">Sample vector data</p><h3>Sample GeoPackage and GeoJSON</h3><p>Small test datasets for trying the checker. The GeoPackage files can be opened in QGIS or ArcGIS Pro; the GeoJSON can also be used in web tools.</p></div>
          <div class="res-actions">
            <a class="btn line" href="resources/rwanda-geocomply/kigali_control.gpkg" download>kigali_control.gpkg</a>
            <a class="btn line" href="resources/rwanda-geocomply/parcels_musanze.gpkg" download>parcels_musanze.gpkg</a>
            <a class="btn line" href="resources/rwanda-geocomply/health_sites.geojson" download>health_sites.geojson</a>
          </div>
        </article>
      </div>
    </section>
  </div>`;
}

/* ---------- overview ---------- */
function overviewPage(){
  const n=DATA.length||1,avg=Math.round(DATA.reduce((a,r)=>a+comp(r),0)/n/NF*100),cc=DATA.filter(r=>rec(r).cc).length,ak=Math.round(DATA.reduce((a,r)=>a+okn(r),0)/n/NC*100);
  const T={1:["National administrative boundaries; road network; land cover","No sector-level boundary layer"],2:["Hydrological network; protected areas and wetlands; building footprints","No building footprints"],3:["Agricultural zones and soil maps; utility and telecom infrastructure; census enumeration areas","No soil, agricultural zone, telecom or census area layers"]};
  const all=DATA.map(chk),bars=(list)=>list.map(([l,k,s])=>`<div class="hb"><span>${l}${s?`<small>${s}</small>`:""}</span><span class="t"><i style="width:${k/n*100}%"></i></span><b>${k}</b></div>`).join("");
  const left=Math.max(0,Math.round((new Date("2027-10-31")-Date.now())/2629800000)),out=DATA.filter(r=>r.h==="X");
  view.innerHTML=`<div class="wrap"><header class="ph"><h1>Register overview</h1><p>Edition 1 of the National Geospatial Data Standard (October 2026) requires compliance within 12 months of publication, about October 2027. Roughly ${left} months remain. Confirm the exact publication date.</p></header>
    <div class="cards4"><div><b>${DATA.length}</b><span>datasets registered</span></div><div><b>${avg}%</b><span>average metadata completeness</span></div><div><b>${ak}%</b><span>of NGDS checks passed</span></div><div><b>${cc} of ${DATA.length}</b><span>custodians confirmed</span></div></div>
    <section class="panel"><h2>Coverage of the 14 national themes</h2>${bars(THEMES_().map(([k,l])=>[l,DATA.filter(r=>r.h===k).length,TH[k][2].join(", ")]))}${out.length?`<p class="note">${out.length} layers fit none of the 14 themes and need a decision from the national coordination committee: ${out.map(r=>esc(r.t)).join(", ")}.</p>`:""}</section>
    <section class="panel"><h2>NGDS checks passed, across all records</h2>${bars((all[0]||[]).map((c,i)=>[c.lb,all.filter(a=>a[i].st==="ok").length,"Clause "+c.cl]))}</section>
    <section class="panel"><h2>Metadata fields filled</h2>${bars(FIELDS.map((f,i)=>[f,DATA.filter(r=>done(r)[i]).length]))}</section>
    <section class="panel"><h2>Concept note priority tiers</h2><div class="tbl"><table><thead><tr><th>Tier</th><th>Categories</th><th>Layers registered</th><th>Gap</th></tr></thead><tbody>${[1,2,3].map(t=>`<tr><td>${t}</td><td>${T[t][0]}</td><td>${DATA.filter(r=>r.p===t).map(r=>esc(r.t)).join(", ")}</td><td class="miss">${T[t][1]}</td></tr>`).join("")}</tbody></table></div></section>
    <button class="btn" id="csv">Download register as CSV</button></div>`;
  $("#csv").onclick=()=>{const h="no,title,record_id,ngds_theme,geometry,custodian,custodian_confirmed,priority,stored_crs,service_crs,date,quality,usage,ngds_checks_passed,endpoint,completeness_pct";
    // Leading =, +, - or @ would run as a formula in a spreadsheet, so prefix those.
    const q=s=>{s=String(s??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
    download("rwanda_geospatial_catalog_register.csv",[h,...DATA.map(r=>{const e=rec(r);return [r.n,r.t,r.i,r.h==="X"?"":TN(r.h),GEOMS[r.g],cust(r),e.cc?"yes":"no",r.p||"",e.crs,e.scrs,e.dt,e.q,e.acc,okn(r),r.url,pct(r)].map(q).join(",")})].join("\n"),"text/csv")};
}

addEventListener("hashchange",route);
(async()=>{try{const j=await api("me");ME=j.user;CSRF=j.csrf}catch(e){}route()})();
