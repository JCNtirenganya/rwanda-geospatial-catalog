"use strict";
/* Local data exports. No external libraries or network calls. */
const fxEsc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
const fxSlug=s=>String(s||"dataset").toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"").slice(0,40)||"dataset";
const fxQ=s=>{s=String(s??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
const fxName=f=>String((f.properties||{}).name||(f.properties||{}).title||(f.properties||{}).NAME||("Feature "+f.id)||"Feature");
const fxCoord=(c,close)=>{const p=(c||[]).filter(v=>Array.isArray(v)&&typeof v[0]==="number"&&typeof v[1]==="number").map(v=>v.slice(0,2));if(close&&p.length&&(p[0][0]!==p[p.length-1][0]||p[0][1]!==p[p.length-1][1]))p.push(p[0]);return p.map(v=>v.join(",")).join(" ")};
const fxList=(c,f)=>(c||[]).map(f).join("");

function fxWkt(g){
  if(!g||!g.coordinates)return "";
  const c=g.coordinates,p=a=>a.map(v=>v.slice(0,2).join(" ")).join(", ");
  if(g.type==="Point")return `POINT(${p([c])})`;
  if(g.type==="MultiPoint")return `MULTIPOINT(${c.map(v=>`(${p([v])})`).join(",")})`;
  if(g.type==="LineString")return `LINESTRING(${p(c)})`;
  if(g.type==="MultiLineString")return `MULTILINESTRING(${c.map(v=>`(${p(v)})`).join(",")})`;
  if(g.type==="Polygon")return `POLYGON(${c.map(v=>`(${p(v)})`).join(",")})`;
  if(g.type==="MultiPolygon")return `MULTIPOLYGON(${c.map(poly=>`(${poly.map(v=>`(${p(v)})`).join(",")})`).join(",")})`;
  return "";
}
function fxGeoJSON(r,F){return JSON.stringify({type:"FeatureCollection",name:r.t,features:F},null,2)+"\n"}
function fxCSV(F){
  const keys=[];
  F.forEach(f=>Object.keys(f.properties||{}).forEach(k=>{if(keys.length<40&&!keys.includes(k))keys.push(k)}));
  const rows=[["feature_id","geometry_wkt",...keys].map(fxQ).join(",")];
  F.forEach((f,i)=>{const p=f.properties||{};rows.push([i+1,fxWkt(f.geometry),...keys.map(k=>p[k])].map(fxQ).join(","))});
  return rows.join("\r\n")+"\r\n";
}
function fxKmlGeom(g){
  const c=g.coordinates||{},t=g.type;
  if(t==="Point")return `<Point><coordinates>${fxCoord([c])}</coordinates></Point>`;
  if(t==="MultiPoint")return fxList(c,v=>`<Point><coordinates>${fxCoord([v])}</coordinates></Point>`);
  if(t==="LineString")return `<LineString><tessellate>1</tessellate><coordinates>${fxCoord(c)}</coordinates></LineString>`;
  if(t==="MultiLineString")return fxList(c,v=>`<LineString><tessellate>1</tessellate><coordinates>${fxCoord(v)}</coordinates></LineString>`);
  const ring=(r,i)=>`<${i?"inner":"outer"}BoundaryIs><LinearRing><coordinates>${fxCoord(r,true)}</coordinates></LinearRing></${i?"inner":"outer"}BoundaryIs>`;
  const poly=p=>fxList(p,ring);
  if(t==="Polygon")return `<Polygon>${poly(c)}</Polygon>`;
  if(t==="MultiPolygon")return fxList(c,v=>`<Polygon>${poly(v)}</Polygon>`);
  return "";
}
function fxKML(r,F){
  const marks=F.map(f=>`<Placemark><name>${fxEsc(fxName(f))}</name>${fxKmlGeom(f.geometry||{})}</Placemark>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${fxEsc(r.t)}</name>${marks}</Document></kml>\n`;
}
function fxGpxGeom(g,name){
  const c=g.coordinates||{},t=g.type;
  const pt=p=>`<trkpt lat="${fxEsc(p[1])}" lon="${fxEsc(p[0])}"></trkpt>`;
  if(t==="Point")return `<wpt lat="${fxEsc(c[1])}" lon="${fxEsc(c[0])}"><name>${fxEsc(name)}</name></wpt>`;
  if(t==="MultiPoint")return fxList(c,p=>`<wpt lat="${fxEsc(p[1])}" lon="${fxEsc(p[0])}"><name>${fxEsc(name)}</name></wpt>`);
  const trk=a=>`<trk><name>${fxEsc(name)}</name><trkseg>${fxList(a,pt)}</trkseg></trk>`;
  if(t==="LineString")return trk(c);
  if(t==="MultiLineString")return fxList(c,trk);
  if(t==="Polygon")return trk([...(c[0]||[])]);
  if(t==="MultiPolygon")return fxList(c,p=>trk(p[0]||[]));
  return "";
}
function fxGPX(r,F){
  const body=F.map(f=>fxGpxGeom(f.geometry||{},fxName(f))).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Rwanda Geospatial Catalog" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>\n`;
}

/* Minimal shapefile and ZIP writers (stored, no compression). */
const fxU16=n=>[n&255,(n>>8)&255];
const fxU32=n=>[n&255,(n>>8)&255,(n>>16)&255,(n>>>24)&255];
const fxB32=n=>[(n>>>24)&255,(n>>16)&255,(n>>8)&255,n&255];
const fxF64=x=>{const b=new ArrayBuffer(8);new DataView(b).setFloat64(0,x,true);return Array.from(new Uint8Array(b))};
const fxWords=n=>Math.ceil(n/2);
const fxCRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function fxCrc32(u){let c=0xffffffff;for(let i=0;i<u.length;i++)c=fxCRC[(c^u[i])&255]^(c>>>8);return (c^0xffffffff)>>>0}
function fxPush(arr, bytes){for(let i=0;i<bytes.length;i++)arr.push(bytes[i])}
function fxZip(files){
  const enc=new TextEncoder(),local=[],central=[];let offset=0;
  files.forEach(f=>{
    const name=enc.encode(f.name),data=f.data instanceof Uint8Array?f.data:Uint8Array.from(f.data);
    const crc=fxCrc32(data),len=data.length;
    const lh=[];
    fxPush(lh, fxU32(0x04034b50)); fxPush(lh, fxU16(20)); fxPush(lh, fxU16(0)); fxPush(lh, fxU16(0));
    fxPush(lh, fxU16(0)); fxPush(lh, fxU16(0)); fxPush(lh, fxU32(crc)); fxPush(lh, fxU32(len)); fxPush(lh, fxU32(len));
    fxPush(lh, fxU16(name.length)); fxPush(lh, fxU16(0)); fxPush(lh, name);
    const ch=[];
    fxPush(ch, fxU32(0x02014b50)); fxPush(ch, fxU16(20)); fxPush(ch, fxU16(20)); fxPush(ch, fxU16(0)); fxPush(ch, fxU16(0));
    fxPush(ch, fxU16(0)); fxPush(ch, fxU16(0)); fxPush(ch, fxU32(crc)); fxPush(ch, fxU32(len)); fxPush(ch, fxU32(len));
    fxPush(ch, fxU16(name.length)); fxPush(ch, fxU16(0)); fxPush(ch, fxU16(0)); fxPush(ch, fxU16(0)); fxPush(ch, fxU16(0));
    fxPush(ch, fxU32(0)); fxPush(ch, fxU32(offset)); fxPush(ch, name);
    central.push(ch);
    fxPush(local, lh); fxPush(local, data);
    offset += lh.length + len;
  });
  const end=[];
  const cdLen = central.reduce((n,a)=>n+a.length,0);
  fxPush(end, fxU32(0x06054b50)); fxPush(end, fxU16(0)); fxPush(end, fxU16(0)); fxPush(end, fxU16(files.length)); fxPush(end, fxU16(files.length));
  fxPush(end, fxU32(cdLen)); fxPush(end, fxU32(offset)); fxPush(end, fxU16(0));
  const out=new Uint8Array(local.length + cdLen + end.length);
  out.set(local,0);
  let p=local.length;
  central.forEach(a=>{out.set(a,p); p+=a.length;});
  out.set(end,p);
  return out;
}
function fxHeader(type,bbox,lengthWords){
  const b=[...fxB32(9994),...fxB32(0),...fxB32(0),...fxB32(0),...fxB32(0),...fxB32(0),...fxB32(lengthWords),
    ...fxU32(1000),...fxU32(type),
    ...fxF64(bbox[0]),...fxF64(bbox[1]),...fxF64(bbox[2]),...fxF64(bbox[3]),
    ...fxF64(0),...fxF64(0),...fxF64(0),...fxF64(0)];
  return b;
}
function fxContent(type,rec){
  if(type===1){const p=rec.parts[0][0];return [...fxU32(1),...fxF64(p[0]),...fxF64(p[1])]}
  const parts=[],pts=[];
  rec.parts.forEach(line=>{parts.push(pts.length);line.forEach(p=>pts.push(p))});
  if(!pts.length)return [...fxU32(type),...fxF64(0),...fxF64(0),...fxF64(0),...fxF64(0),...fxU32(0),...fxU32(0)];
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  const c=[...fxU32(type),...fxF64(box[0]),...fxF64(box[1]),...fxF64(box[2]),...fxF64(box[3]),
    ...fxU32(parts.length),...fxU32(pts.length),...parts.flatMap(fxU32)];
  pts.forEach(p=>c.push(...fxF64(p[0]),...fxF64(p[1])));
  return c;
}
function fxFieldName(k,used){
  let n=String(k).toUpperCase().replace(/[^A-Z0-9_]/g,"_").replace(/^_+|_+$/g,"").slice(0,10)||"FIELD";
  let i=1;while(used.has(n)){const s=String(i++);n=n.slice(0,10-s.length)+s}
  used.add(n);return n;
}
function fxDbf(recs){
  const enc=new TextEncoder(),used=new Set(),fields=[];
  recs.forEach(r=>Object.keys(r.props||{}).forEach(k=>{if(fields.length<24&&!fields.some(f=>f.key===k))fields.push({key:k,name:fxFieldName(k,used)})}));
  const hLen=32+32*fields.length+1,rLen=1+fields.length*100,d=new Date();
  const out=[0x03,d.getFullYear()%100,d.getMonth()+1,d.getDate(),...fxU32(recs.length),...fxU16(hLen),...fxU16(rLen),...Array(20).fill(0)];
  fields.forEach(f=>{const n=Array.from(enc.encode(f.name));out.push(...n,...Array(11-n.length).fill(0),0x43,...Array(4).fill(0),100,0,...Array(14).fill(0))});
  out.push(0x0d);
  recs.forEach(r=>{out.push(0x20);fields.forEach(f=>{const v=Array.from(enc.encode(String(r.props[f.key]??"").slice(0,100)));out.push(...v,...Array(100-v.length).fill(32))})});
  out.push(0x1a);return Uint8Array.from(out);
}
function fxShapeFiles(type,recs){
  const enc=new TextEncoder();const all=[],shx=[];let offset=100;
  recs.forEach((r,i)=>{const c=fxContent(type,r),head=[];fxPush(head,fxB32(i+1));fxPush(head,fxB32(fxWords(c.length)));shx.push([offset/2,fxWords(c.length)]);fxPush(all,head);fxPush(all,c);offset+=head.length+c.length});
  const pts=[];recs.forEach(r=>r.parts.forEach(line=>line.forEach(p=>pts.push(p))));
  const bbox=pts.length?[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))]:[0,0,0,0];
  const shpHead=fxHeader(type,bbox,offset/2);
  const shp=new Uint8Array(shpHead.length+all.length);shp.set(shpHead,0);shp.set(all,shpHead.length);
  const body=[];shx.forEach(([o,l])=>{fxPush(body,fxB32(o));fxPush(body,fxB32(l));});
  const shxHead=fxHeader(type,bbox,(100+body.length)/2);
  const shxFile=new Uint8Array(shxHead.length+body.length);shxFile.set(shxHead,0);shxFile.set(body,shxHead.length);
  const prj=enc.encode('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]\n');
  return {shp,shx:shxFile,dbf:fxDbf(recs),prj};
}
function fxShapefile(r,F){
  const groups={points:[],lines:[],polygons:[]};
  F.forEach(f=>{
    const g=f.geometry||{},p=f.properties||{};
    const add=(type,parts)=>groups[type].push({parts,props:p});
    if(g.type==="Point")add("points",[[g.coordinates]]);
    else if(g.type==="MultiPoint")g.coordinates.forEach(c=>add("points",[[c]]));
    else if(g.type==="LineString")add("lines",[g.coordinates]);
    else if(g.type==="MultiLineString")g.coordinates.forEach(c=>add("lines",[c]));
    else if(g.type==="Polygon")add("polygons",g.coordinates);
    else if(g.type==="MultiPolygon")g.coordinates.forEach(c=>add("polygons",c));
  });
  const base=fxSlug(r.t),files=[];
  [["points",1],["lines",3],["polygons",5]].forEach(([key,type])=>{
    const recs=groups[key];if(!recs.length)return;
    const s=fxShapeFiles(type,recs);
    files.push({name:`${base}_${key}.shp`,data:s.shp},{name:`${base}_${key}.shx`,data:s.shx},
      {name:`${base}_${key}.dbf`,data:s.dbf},{name:`${base}_${key}.prj`,data:s.prj});
  });
  return fxZip(files);
}

window.renderDownloads=function(r,features){
  const box=document.getElementById("acts");if(!box)return;
  const F=(features||[]).filter(f=>f&&f.geometry);box.innerHTML="";
  if(!F.length)return;
  const label=document.createElement("span");label.className="dl-label";label.textContent="Download:";box.appendChild(label);
  const base=fxSlug(r.t);
  const add=(text,fn)=>{const b=document.createElement("button");b.className="btn line";b.textContent=text;b.onclick=fn;box.appendChild(b)};
  const safe=(name,fn)=>add(name,()=>{try{fn()}catch(e){console.error(e);alert("Download failed: "+((e&&e.message)||e));}});
  safe("GeoJSON",()=>download(base+".geojson",fxGeoJSON(r,F),"application/geo+json"));
  safe("CSV",()=>download(base+".csv",fxCSV(F),"text/csv"));
  safe("KML",()=>download(base+".kml",fxKML(r,F),"application/vnd.google-earth.kml+xml"));
  safe("GPX",()=>download(base+".gpx",fxGPX(r,F),"application/gpx+xml"));
  safe("Shapefile (ZIP)",()=>download(base+"_shapefile.zip",fxShapefile(r,F),"application/zip"));
};
