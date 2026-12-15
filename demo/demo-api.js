// Demo backend. Accounts and records are simulated in this browser. Feature services are read for real, straight from the browser.
(function(){
const KEY="rwanda-geospatial-catalog-demo-v1",PW="demo-pass-1234",BASE="https://geodata.rw/server/rest/services/basemap/";
const INST=ALL,CRSL=CRS.filter(Boolean),THEMES=Object.keys(TH).filter(k=>k!=="X"),ACC=["Open","Restricted","Internal"];
const REQ={abs:"Abstract",pur:"Purpose",kw:"Keywords",cust:"Custodian institution",off:"Contact information",ext:"Geographic extent",crs:"Stored CRS",lang:"Dataset language",dt:"Date of last revision",upd:"Update cycle",lin:"Lineage",acc:"Usage constraints"};
const METAK=["abs","pur","kw","cust","off","crs","tf","ext","lang","dt","upd","q1","q2","q3","q4","q5","acc","pa","lim","lin","qr","dps","ogc","scrs","fc","gt"];
const now=()=>new Date().toISOString(),http=u=>{try{const p=new URL(u);return(p.protocol==="http:"||p.protocol==="https:")&&!p.username}catch(e){return false}};
class Err extends Error{constructor(s,m,f){super(m);this.s=s;this.f=f||null}}
const kindOf=u=>/(FeatureServer|MapServer)(\/\d+)?\/?(\?|$)/i.test(u)?"arcgis":/service=wfs|\/wfs\/?(\?|$)/i.test(u)?"wfs":"geojson";

let DB=null;
const seed=()=>({v:1,nid:1,next:1000,users:[
  {id:1,email:"admin@demo.rw",name:"Amina Uwimana",institution:"NLA",role:"admin",status:"active",pw:PW},
  {id:2,email:"rwb@demo.rw",name:"Jean Bosco Habimana",institution:"RWB",role:"contributor",status:"active",pw:PW}],
  datasets:JSON.parse(JSON.stringify(window.SEED)).map(r=>({id:r.i,n:r.n,title:r.t,slug:r.s,geometry:r.g,theme:r.h,pc:r.c,priority:r.p,url:BASE+r.s+"/FeatureServer/"+r.l,kind:"arcgis",meta:{},seeded:1,owner:null,version:1,updated:now()})),
  activity:[]});
try{DB=JSON.parse(localStorage.getItem(KEY))}catch(e){}
if(!DB||DB.v!==1)DB=seed();
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(DB))}catch(e){}};
window.resetDemo=()=>{DB=seed();persist();try{sessionStorage.removeItem("rwanda-geospatial-catalog-demo-user")}catch(e){}location.hash="home";location.reload()};
let sess=null;try{const s=sessionStorage.getItem("rwanda-geospatial-catalog-demo-user");if(s)sess=DB.users.find(u=>u.id===+s&&u.status==="active")||null}catch(e){}
const csrf="demo-token";
const pub=u=>u&&{id:u.id,name:u.name,email:u.email,institution:u.institution,role:u.role};
const canEdit=(u,d)=>!!u&&(u.role==="admin"||d.owner===u.id||u.institution===(d.meta.cust||d.pc));
const out=(d,u)=>({i:d.id,n:d.n,t:d.title,s:d.slug,g:d.geometry,h:d.theme,c:d.pc,p:d.priority,url:d.url||"",kind:d.kind,meta:d.meta,version:d.version,seeded:!!d.seeded,updated:d.updated,canEdit:canEdit(u,d),canDelete:!!u&&!d.seeded&&(u.role==="admin"||d.owner===u.id)});

function validate(b,strict,old,u){
  const f={},meta={},src=b.meta||{};
  for(const k of METAK){let v=src[k];if(v!==undefined&&v!==null&&v!==""){v=String(v).trim();if(v.length>5000)f[k]="This is too long (5,000 characters at most).";meta[k]=v}}
  const t=String(b.t||"").trim(),h=String(b.h||""),g=String(b.g||""),link=String(b.url||"").trim();
  if(t.length<3||t.length>200)f.t="Give the dataset a title of 3 to 200 characters.";
  if(!THEMES.includes(h)&&!(h==="X"&&!strict))f.h="Choose one of the 14 national data themes.";
  if(!["P","L","A"].includes(g))f.g="Choose point, line or polygon.";
  if(link&&(!http(link)||link.length>1000))f.url="Use a full http or https address without a user name.";
  if(strict){for(const[k,l]of Object.entries(REQ))if(!meta[k])f[k]=f[k]||l+" is required.";if(meta.abs&&meta.abs.length<30)f.abs="Describe the dataset in at least 30 characters."}
  const en={cust:INST,crs:CRSL,lang:["English","Kinyarwanda","French"],upd:Object.keys(UPD),acc:ACC};
  for(const k in en)if(meta[k]&&!en[k].includes(meta[k]))f[k]="Choose a value from the list.";
  if(meta.off&&!/[^@\s]+@[^@\s]+\.[^@\s]+/.test(meta.off))f.off="Include a contact email address.";
  if(meta.ext){const m=meta.ext.split(",").map(Number);if(!(m.length===4&&m.every(isFinite)&&m[0]>=-180&&m[0]<m[2]&&m[2]<=180&&m[1]>=-90&&m[1]<m[3]&&m[3]<=90))f.ext="Use west,south,east,north in degrees, for example 28.86,-2.84,30.90,-1.05."}
  if(meta.dt&&!(/^\d{4}-\d\d-\d\d$/.test(meta.dt)&&meta.dt<=new Date().toISOString().slice(0,10)))f.dt="Enter a date that is not in the future.";
  const sc=[];for(const k of["q1","q2","q3","q4","q5"])if(k in meta){const x=Number(meta[k]);if(isFinite(x)&&x>=0&&x<=100)sc.push(x);else f[k]="Enter a score from 0 to 100."}
  for(const k of["qr","dps"])if(meta[k]&&!http(meta[k]))f[k]="Use a full http or https link.";
  if(meta.ogc&&!meta.ogc.split(/\n/).filter(s=>s.trim()).every(s=>http(s.trim())))f.ogc="Put one full http or https link on each line.";
  if(Object.keys(f).length)throw new Err(422,"Some fields need attention.",f);
  if(sc.length){meta.q=Math.round(sc.reduce((a,c)=>a+c,0)/sc.length);meta.qn=sc.length}
  let cc=old.cc&&old.cust===meta.cust?1:0;if(u.role==="admin")cc=["1","true"].includes(String(src.cc))?1:0;meta.cc=cc;
  let slug=t.replace(/[^A-Za-z0-9]+/g,"_").replace(/^_|_$/g,"").slice(0,80)||"Dataset";if(!/^[A-Za-z]/.test(slug))slug="D_"+slug;
  return{cols:{title:t,theme:h,geometry:g,url:link,kind:link?kindOf(link):"",slug},meta};
}
const log=(u,a,id,t)=>{DB.activity.unshift({at:now(),who:u.institution,action:a,dataset_id:id||"",title:t});DB.activity=DB.activity.slice(0,30)};

const real=window.fetch.bind(window);
const NET="The browser could not reach this service. It may be offline, or it may not allow requests from this web page (CORS). The installed server reads services without that limit.";
async function getJson(u){
  let r;try{r=await real(u,{headers:{Accept:"application/json"}})}catch(e){throw new Err(502,NET)}
  if(!r.ok)throw new Err(502,"The service answered with HTTP "+r.status+".");
  let j;try{j=await r.json()}catch(e){throw new Err(502,"The service did not return JSON. Check that this is a feature service address.")}
  if(!j||typeof j!=="object"||Array.isArray(j))throw new Err(502,"The service returned an unexpected response.");
  if(j.error)throw new Err(502,"The service reported an error: "+(typeof j.error==="object"?j.error.message:j.error));
  return j;
}
const withQuery=(u,o)=>{const x=new URL(u);const drop=Object.keys(o).map(k=>k.toLowerCase());[...x.searchParams.keys()].forEach(k=>{if(drop.includes(k.toLowerCase()))x.searchParams.delete(k)});for(const k in o)x.searchParams.set(k,o[k]);return x.toString()};
function layerBase(u){const b=u.split("?")[0].replace(/\/+$/,"");if(/(FeatureServer|MapServer)$/i.test(b))throw new Err(400,"Add the layer number to the address, for example .../FeatureServer/0.");return b}
async function readFeatures(u,kind,limit){
  let out=[],truncated=false;
  if(kind==="arcgis"){
    const base=layerBase(u);let off=0;const ps=Math.min(1000,limit);
    for(;;){
      const j=await getJson(base+"/query?"+new URLSearchParams({where:"1=1",outFields:"*",outSR:"4326",f:"geojson",resultOffset:off,resultRecordCount:ps}));
      const page=j.features||[];out=out.concat(page);off+=page.length;
      const more=j.exceededTransferLimit||(j.properties&&j.properties.exceededTransferLimit);
      if(!page.length||(!more&&page.length<ps))break;
      if(out.length>=limit){truncated=true;break}
    }
  }else{
    if(kind==="wfs"){
      if(!/[?&]typenames?=/i.test(u))throw new Err(400,"Add the layer to the WFS address, for example ?service=WFS&typeNames=workspace:layer.");
      u=withQuery(u,{service:"WFS",version:"2.0.0",request:"GetFeature",outputFormat:"application/json",srsName:"EPSG:4326",count:String(limit)});
    }
    const j=await getJson(u);if(!Array.isArray(j.features))throw new Err(502,"The address did not return GeoJSON features.");
    out=j.features;truncated=out.length>=limit;
  }
  return{features:out.slice(0,limit),truncated};
}
const MAXF=5000,CACHE=new Map();
async function features(d){
  const hit=CACHE.get(d.url);if(hit&&Date.now()-hit.t<300000)return hit.v;
  const r=await readFeatures(d.url,d.kind,MAXF),v={type:"FeatureCollection",features:r.features,truncated:r.truncated};
  if(CACHE.size>=20)CACHE.delete(CACHE.keys().next().value);CACHE.set(d.url,{t:Date.now(),v});return v;
}
function bbox(F){let w=1e9,s=1e9,e=-1e9,n=-1e9;const walk=c=>{if(typeof c[0]==="number"){w=Math.min(w,c[0]);e=Math.max(e,c[0]);s=Math.min(s,c[1]);n=Math.max(n,c[1])}else c.forEach(walk)};F.forEach(f=>f&&f.geometry&&f.geometry.coordinates&&walk(f.geometry.coordinates));
  if(!(w>=-180&&e<=180&&s>=-90&&n<=90&&w<=e))return"";if(e<=w){w-=.001;e+=.001}if(n<=s){s-=.001;n+=.001}return[w,s,e,n].map(v=>+v.toFixed(4)).join(",")}
async function inspect(u){
  if(!http(u))throw new Err(400,"Use a full http or https address.");
  const kind=kindOf(u),found={};
  if(kind==="arcgis"){
    const j=await getJson(layerBase(u)+"?f=pjson"),sr=(j.extent&&j.extent.spatialReference)||j.spatialReference||{},w=sr.latestWkid||sr.wkid;
    found.t=String(j.name||"").replace(/_/g," ");found.abs=String(j.description||"").replace(/<[^>]*>/g,"").trim();
    found.g={esriGeometryPoint:"P",esriGeometryMultipoint:"P",esriGeometryPolyline:"L",esriGeometryPolygon:"A"}[j.geometryType]||"";
    if(w)found.scrs={102100:"EPSG:3857 Web Mercator",3857:"EPSG:3857 Web Mercator",4326:"EPSG:4326 WGS 84"}[w]||"EPSG:"+w;
    const ms=j.editingInfo&&j.editingInfo.lastEditDate;if(ms)found.dt=new Date(ms).toISOString().slice(0,10);
  }
  const r=await readFeatures(u,kind,2000);
  if(!found.g&&r.features[0]&&r.features[0].geometry){const t=String(r.features[0].geometry.type);found.g=/Point/.test(t)?"P":/Line/.test(t)?"L":/Polygon/.test(t)?"A":""}
  found.ext=bbox(r.features);found.fc=r.features.length+(r.truncated?"+":"");
  return{kind,found,features:r.features,truncated:r.truncated};
}
async function route(method,p,body){
  const u=sess;const need=a=>{if(!u)throw new Err(401,"Sign in to continue.");if(a&&u.role!=="admin")throw new Err(403,"Only an administrator can do this.")};
  const get=id=>{const d=DB.datasets.find(x=>x.id===id);if(!d)throw new Err(404,"That dataset is not in the register.");return d};
  const me=()=>({user:pub(u),csrf});
  if(method==="GET"&&p[0]==="me")return me();
  if(method==="POST"&&p[0]==="signup"){
    const f={},email=String(body.email||"").trim().toLowerCase(),name=String(body.name||"").trim(),inst=String(body.institution||""),pw=String(body.password||"");
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))f.email="Enter a valid email address.";if(name.length<2)f.name="Enter your full name.";
    if(!INST.includes(inst)&&inst!=="Other")f.institution="Choose your institution.";if(pw.length<10)f.password="Use at least 10 characters.";
    if(!f.email&&DB.users.some(x=>x.email===email))f.email="An account with this email already exists.";
    if(Object.keys(f).length)throw new Err(422,"Check the highlighted fields.",f);
    DB.users.push({id:Math.max(...DB.users.map(x=>x.id))+1,email,name,institution:inst,role:"contributor",status:"pending",pw});persist();return{ok:true};}
  if(method==="POST"&&p[0]==="login"){
    const x=DB.users.find(v=>v.email===String(body.email||"").trim().toLowerCase());
    if(!x||x.pw!==String(body.password||""))throw new Err(401,"That email and password do not match.");
    if(x.status!=="active")throw new Err(403,x.status==="pending"?"Your account is waiting for an administrator to approve it.":"This account is disabled.");
    sess=x;try{sessionStorage.setItem("rwanda-geospatial-catalog-demo-user",x.id)}catch(e){}return{user:pub(x),csrf};}
  if(method==="POST"&&p[0]==="logout"){sess=null;try{sessionStorage.removeItem("rwanda-geospatial-catalog-demo-user")}catch(e){}return{ok:true}}
  if(method==="GET"&&p[0]==="datasets"&&p.length===1)return DB.datasets.slice().sort((a,b)=>a.n-b.n).map(d=>out(d,u));
  if(method==="GET"&&p[0]==="activity")return DB.activity.slice(0,8);
  if(method==="POST"&&p[0]==="inspect"){need();return await inspect(String(body.url||"").trim())}
  if(method==="POST"&&p[0]==="datasets"){
    need();const{cols,meta}=validate(body,true,{},u);
    if(cols.url&&DB.datasets.some(d=>d.url===cols.url))throw new Err(422,"This service is already registered.",{url:"Another record uses this address."});
    const id=("u"+(DB.next++)+Math.random().toString(16).slice(2,10)).padEnd(32,"0"),n=Math.max(...DB.datasets.map(d=>d.n))+1;
    const d={id,n,title:cols.title,slug:cols.slug,geometry:cols.geometry,theme:cols.theme,pc:meta.cust,priority:0,url:cols.url,kind:cols.kind,meta,seeded:0,owner:u.id,version:1,updated:now()};
    DB.datasets.push(d);log(u,"registered",id,cols.title);persist();return out(d,u);}
  if(p[0]==="datasets"&&p.length===2){
    const d=get(p[1]);need();
    if(method==="PUT"){
      if(!canEdit(u,d))throw new Err(403,"You can edit records you registered or that your institution looks after.");
      if(body.version!==d.version)throw new Err(409,"Someone else saved this record. Reload it before saving your changes.");
      const{cols,meta}=validate(body,!d.seeded,d.meta,u);
      Object.assign(d,{title:cols.title,theme:cols.theme,geometry:cols.geometry,url:cols.url,kind:cols.kind,meta,version:d.version+1,updated:now()});
      log(u,"updated",d.id,cols.title);persist();return out(d,u);}
    if(method==="DELETE"){
      if(d.seeded||!(u.role==="admin"||d.owner===u.id))throw new Err(403,"You cannot delete this record.");
      DB.datasets=DB.datasets.filter(x=>x!==d);log(u,"removed","",d.title);persist();return{ok:true};}
  }
  if(method==="GET"&&p[0]==="datasets"&&p[2]==="features"){const d=get(p[1]);if(!d.url)throw new Err(404,"No service address is registered for this dataset.");
    if(["Restricted","Internal"].includes(d.meta.acc)&&!u)throw new Err(401,"This dataset has restricted access. Sign in to preview it.");return await features(d)}
  if(p[0]==="users"){need(true);
    if(method==="GET")return DB.users.map(x=>({id:x.id,name:x.name,email:x.email,institution:x.institution,role:x.role,status:x.status,created:""})).sort((a,b)=>(b.status==="pending")-(a.status==="pending")||a.name.localeCompare(b.name));
    if(method==="PUT"){if(String(u.id)===p[1])throw new Err(400,"Ask another administrator to change your own account.");const x=DB.users.find(v=>String(v.id)===p[1]);if(!x)throw new Err(404,"Not found.");
      x.status=body.status;x.role=body.role;persist();return{ok:true}}}
  throw new Err(404,"Not found.");
}
window.fetch=async(url,o={})=>{
  if(typeof url!=="string"||!url.startsWith("api/"))return real(url,o);
  await new Promise(r=>setTimeout(r,90+Math.random()*120));
  const method=o.method||"GET",p=url.slice(4).split("?")[0].replace(/\/+$/,"").split("/");
  try{const j=await route(method,p,o.body?JSON.parse(o.body):{});return new Response(JSON.stringify(j),{status:200,headers:{"Content-Type":"application/json"}})}
  catch(e){if(!(e instanceof Err)){console.error(e);e=new Err(500,"Something went wrong in the demo.")}
    return new Response(JSON.stringify({error:e.message,fields:e.f}),{status:e.s,headers:{"Content-Type":"application/json"}})}
};
})();
