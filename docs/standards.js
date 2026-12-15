// NGDS checks and ISO 19139 XML, carried over from the original register.
const TH={"1":["Geodetic Reference Frame","GEOD",["NLA"]],"2":["Elevation","ELEV",["NLA"]],"3":["Orthoimagery","ORTHO",["RSA"]],"4":["Administrative Boundaries","ADMIN",["NISR","NLA","MINALOC"]],"5":["Climate and Hydrography","HYDRO",["RWB","WASAC"]],"6":["Physical Infrastructure","INFRA",["RTDA","WASAC","REG","MININFRA"]],"7":["Cadastral (Parcels)","CADAS",["NLA"]],"8":["Locality Names and Addresses","LOCAL",["RHA","MININFRA"]],"9":["Land Cover","LCOVER",["NLA"]],"10":["Land Use","LUSE",["NLA"]],"11":["Soils","SOILS",["RAB","MINAGRI"]],"12":["Geology","GEOL",["RMB"]],"13":["Population Distribution","POP",["NISR"]],"14":["Environment and Protected Areas","ENV",["REMA","RFA"]],"X":["Outside the 14 NGDS themes","GEN",[]]};
const TN=k=>TH[k][0];
const ALL=["NLA","RSA","NISR","MINALOC","RWB","WASAC","RTDA","REG","MININFRA","RHA","RAB","MINAGRI","MoE","REMA","RFA","RMB","CoK","Emergency Management Ministry"];
const TMR="TM Rwanda (national CRS, ITRF 2005)";
const CRS=["",TMR,"EPSG:3857 Web Mercator","EPSG:4326 WGS 84","Other (needs NLA authorisation)"];
const LANG={"":"",English:"eng",Kinyarwanda:"kin",French:"fra"};
const UPD={continual:["Continual",1],daily:["Daily",1],weekly:["Weekly",7],monthly:["Monthly",31],quarterly:["Quarterly",92],biannually:["Twice a year",184],annually:["Annually",366],asNeeded:["As needed",0],notPlanned:["Not planned",0]};
const QE=[["q1","Positional accuracy","DQ_AbsoluteExternalPositionalAccuracy"],["q2","Logical consistency","DQ_ConceptualConsistency"],["q3","Completeness","DQ_CompletenessOmission"],["q4","Thematic accuracy","DQ_ThematicClassificationCorrectness"],["q5","Temporal quality","DQ_TemporalValidity"]];
const FIELDS=["Title","Endpoint and format","NGDS theme","Abstract","Purpose","Keywords","Custodian confirmed","Contact information","Extent","Stored CRS","Language","Revision date","Lineage","Accuracy statement","Usage constraints","Update cycle","Quality score"];
const NF=FIELDS.length,MI=[0,3,4,5,6,7,8,9,10];
const $=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const G={P:"Point",L:"Line",A:"Polygon"};
const url=r=>r.url||"";
const rec=r=>({...r,...(r.meta||{})});
const cust=r=>{const c=rec(r).cust||r.c;return c==="TBD"?"":c};
function done(r){const e=rec(r);return [1,1,r.h!=="X",!!e.abs,!!e.pur,!!e.kw,!!e.cc,!!e.off,!!e.ext,!!e.crs,!!e.lang,!!e.dt,!!e.lin,!!e.pa,!!e.acc,!!e.upd,e.q!==undefined&&e.q!==""]}
const comp=r=>done(r).filter(Boolean).length;
const seg=r=>{const d=done(r),n=d.filter(Boolean).length;return `<span class="seg" title="${n} of ${NF} fields">${d.map(x=>`<i class="${x?"on":""}"></i>`).join("")}</span><span class="pct">${Math.round(n/NF*100)}%</span>`};
function stale(e){const u=e.upd&&UPD[e.upd];if(!u||!u[1]||!e.dt)return null;const a=(Date.now()-new Date(e.dt))/864e5;return a>u[1]?Math.round(a):false}
function chk(r){const e=rec(r),d=done(r),C=[],c=cust(r),T=TH[r.h],add=(id,cl,lb,st,m)=>C.push({id,cl,lb,st,m});
add("theme","3.3","Assigned to one of the 14 national data themes",r.h!=="X"?"ok":"bad",r.h!=="X"?TN(r.h):"No NGDS theme fits this layer. Refer it to the national coordination committee.");
add("cust","2.2.2, 2.3","Custodian designated for the theme and confirmed",r.h==="X"?"bad":e.cc&&T[2].includes(c)?"ok":"warn",r.h==="X"?"No custodian is designated because the layer has no theme.":e.cc?(T[2].includes(c)?c+" is an NGDS custodian for this theme.":c+" is not one of the NGDS custodians for this theme ("+T[2].join(", ")+")."):"Proposed: "+c+". Confirm it in the Custodianship Register.");
const m=MI.filter(i=>d[i]).length;add("meta","3.4.4a","All 9 mandatory metadata elements filled",m===9?"ok":m>=5?"warn":"bad",m===9?"Complete.":m+" of 9 filled. Missing: "+MI.filter(i=>!d[i]).map(i=>FIELDS[i]).join(", ")+".");
add("crs","3.1.2","Stored in the national CRS (TM Rwanda)",e.crs===TMR?"ok":"bad",!e.crs?"The stored CRS is not documented.":e.crs===TMR?"Documented.":"Stored as "+e.crs+". Official data must use TM Rwanda unless the NLA authorises otherwise, with approved transformation parameters.");
add("scrs","3.1.4","Web service published in EPSG:3857 (recommended)",e.scrs&&/3857/.test(e.scrs)?"ok":"warn",e.scrs?(/3857/.test(e.scrs)?"Service is in "+e.scrs+".":"Service is in "+e.scrs+". Publishing in EPSG:3857 is recommended."):"Not read yet. Use Fill empty fields from endpoint.");
const og=(e.ogc||"").split(/\n+/).map(s=>s.trim()).filter(Boolean);add("ogc","3.4.3a","Published through an OGC-compliant service",og.length?"ok":"bad",og.length?og.length+" OGC service link(s) recorded.":(r.kind==="arcgis"?"Only the ESRI REST endpoint is registered.":"No OGC service link is recorded.")+"  NGDS requires OGC services (WMS, WFS, WMTS, WCS, CSW), with REST allowed in addition.");
add("lin","3.4.2a, 3.4.2f","Lineage and processing steps recorded",e.lin?"ok":"bad",e.lin?"Recorded.":"No lineage recorded.");
const qn=QE.filter(([k])=>e[k]!==undefined&&e[k]!=="").length;add("qe","3.2.1, 3.4.2e","Five ISO 19157 quality elements assessed",qn===5?"ok":qn?"warn":"bad",qn+" of 5 assessed.");
add("qr","3.4.2e","Quality report stored with the dataset",e.qr?"ok":"bad",e.qr?"Linked.":"No quality report linked.");
const s=stale(e);add("upd","3.4.7","Update cycle defined and kept to",!e.upd?"bad":s?"warn":e.dt||!UPD[e.upd][1]?"ok":"warn",!e.upd?"No update cycle defined.":s?"Last revised "+s+" days ago, which is longer than the "+UPD[e.upd][0].toLowerCase()+" cycle.":!e.dt&&UPD[e.upd][1]?"Revision date missing, so currency cannot be checked.":"Defined: "+UPD[e.upd][0]+".");
add("dps","1.5.2","Data Product Specification documented (ISO 19131)",e.dps?"ok":"bad",e.dps?"Linked.":"No Data Product Specification linked.");
add("fit","1.5.5","Intended use and known limitations stated",e.pur&&e.lim?"ok":e.pur||e.lim?"warn":"bad",e.pur&&e.lim?"Both stated.":"Missing: "+[!e.pur&&"purpose",!e.lim&&"known limitations"].filter(Boolean).join(" and ")+".");
add("name","3.4.6","Service name follows the naming guidance",/^[A-Za-z][A-Za-z0-9_]*$/.test(r.s)?"ok":"warn",/^[A-Za-z][A-Za-z0-9_]*$/.test(r.s)?r.s+" has no spaces and starts with a letter.":r.s+" should use underscores and start with a letter.");
return C}
const okn=r=>chk(r).filter(x=>x.st==="ok").length,NC=chk({i:"x",t:"x",s:"x",g:"P",h:"1",c:"NLA",meta:{}}).length;
const SB={ok:["Pass","ok"],warn:["Review","warn"],bad:["Fail","bad"]};
function std(r){const e=rec(r),y=e.dt?e.dt.slice(0,4):"YYYY";return `RW_${TH[r.h][1]}_${r.s}_${r.g==="P"?"PNT":r.g==="L"?"LIN":"PLY"}_${y}_v1`}
const CL="http://standards.iso.org/ittf/PubliclyAvailableStandards/ISO_19139_Schemas/resources/codelist/ML_gmxCodelists.xml#";
function xml(r){const e=rec(r),u=url(r),today=new Date().toISOString().slice(0,10),org=cust(r);
const cs=v=>`<gco:CharacterString>${esc(v)}</gco:CharacterString>`;
const el=(t,v,f)=>v?`<${t}>${(f||cs)(v)}</${t}>`:`<${t} gco:nilReason="missing"/>`;
const cd=(n,v)=>`<gmd:${n} codeList="${CL}${n}" codeListValue="${v}">${v}</gmd:${n}>`;
const dt=v=>`<gco:Date>${esc(v)}</gco:Date>`;
const party=role=>`<gmd:CI_ResponsibleParty>${el("gmd:individualName",e.off)}${el("gmd:organisationName",org)}<gmd:role>${cd("CI_RoleCode",role)}</gmd:role></gmd:CI_ResponsibleParty>`;
const rs=v=>v?`<gmd:referenceSystemInfo><gmd:MD_ReferenceSystem><gmd:referenceSystemIdentifier><gmd:RS_Identifier>${el("gmd:code",v)}</gmd:RS_Identifier></gmd:referenceSystemIdentifier></gmd:MD_ReferenceSystem></gmd:referenceSystemInfo>`:"";
const m=(e.ext||"").split(",").map(Number),bb=m.length===4&&m.every(isFinite)?m:null,dc=v=>`<gco:Decimal>${v}</gco:Decimal>`;
const ext=bb?`<gmd:EX_Extent><gmd:geographicElement><gmd:EX_GeographicBoundingBox><gmd:westBoundLongitude>${dc(bb[0])}</gmd:westBoundLongitude><gmd:eastBoundLongitude>${dc(bb[2])}</gmd:eastBoundLongitude><gmd:southBoundLatitude>${dc(bb[1])}</gmd:southBoundLatitude><gmd:northBoundLatitude>${dc(bb[3])}</gmd:northBoundLatitude></gmd:EX_GeographicBoundingBox></gmd:geographicElement></gmd:EX_Extent>`:`<gmd:EX_Extent>${el("gmd:description",e.ext)}</gmd:EX_Extent>`;
const kws=[r.h!=="X"?TN(r.h):"",...(e.kw||"").split(",").map(s=>s.trim())].filter(Boolean);
const ol=(h,p,n)=>`<gmd:onLine><gmd:CI_OnlineResource><gmd:linkage><gmd:URL>${esc(h)}</gmd:URL></gmd:linkage><gmd:protocol>${cs(p)}</gmd:protocol>${el("gmd:name",n)}</gmd:CI_OnlineResource></gmd:onLine>`;
const pr=s=>{s=s.toLowerCase();return /wmts/.test(s)?"OGC:WMTS":/wfs/.test(s)?"OGC:WFS":/wms/.test(s)?"OGC:WMS":/wcs/.test(s)?"OGC:WCS":/csw/.test(s)?"OGC:CSW":"WWW:LINK"};
const links=[...(u?[ol(u,r.kind==="arcgis"?"ESRI:ArcGIS:FeatureServer":r.kind==="wfs"?"OGC:WFS":"WWW:LINK",r.t)]:[]),...(e.ogc||"").split(/\n+/).map(s=>s.trim()).filter(Boolean).map(s=>ol(s,pr(s),r.t+" (OGC)")),...(/^http/.test(e.dps||"")?[ol(e.dps,"WWW:LINK","Data Product Specification (ISO 19131)")]:[]),...(/^http/.test(e.qr||"")?[ol(e.qr,"WWW:LINK","Quality report")]:[])].join("");
const rep=QE.filter(([k])=>(e[k]!==undefined&&e[k]!=="")||(k==="q1"&&e.pa)).map(([k,n,t])=>{const has=e[k]!==undefined&&e[k]!=="";return `<gmd:report><gmd:${t}>${k==="q1"&&e.pa?`<gmd:measureDescription>${cs(e.pa)}</gmd:measureDescription>`:""}${has?`<gmd:result><gmd:DQ_ConformanceResult><gmd:specification><gmd:CI_Citation>${el("gmd:title","NGDS quality element: "+n+" (score 0-100)")}<gmd:date><gmd:CI_Date><gmd:date>${dt(today)}</gmd:date><gmd:dateType>${cd("CI_DateTypeCode","creation")}</gmd:dateType></gmd:CI_Date></gmd:date></gmd:CI_Citation></gmd:specification><gmd:explanation>${cs("Score "+e[k]+" of 100. Pass at 85 or above.")}</gmd:explanation><gmd:pass><gco:Boolean>${+e[k]>=85}</gco:Boolean></gmd:pass></gmd:DQ_ConformanceResult></gmd:result>`:'<gmd:result gco:nilReason="missing"/>'}</gmd:${t}></gmd:report>`}).join("");
const s=`<?xml version="1.0" encoding="UTF-8"?>
<gmd:MD_Metadata xmlns:gmd="http://www.isotc211.org/2005/gmd" xmlns:gco="http://www.isotc211.org/2005/gco" xmlns:gml="http://www.opengis.net/gml" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<gmd:fileIdentifier>${cs(r.i)}</gmd:fileIdentifier>
<gmd:language>${cs("eng")}</gmd:language>
<gmd:characterSet>${cd("MD_CharacterSetCode","utf8")}</gmd:characterSet>
<gmd:hierarchyLevel>${cd("MD_ScopeCode","dataset")}</gmd:hierarchyLevel>
<gmd:contact>${party("pointOfContact")}</gmd:contact>
<gmd:dateStamp>${dt(today)}</gmd:dateStamp>
<gmd:metadataStandardName>${cs("ISO 19115:2003 / ISO 19139, Rwanda National Geospatial Data Standard Edition 1 profile (draft)")}</gmd:metadataStandardName>
${rs(e.crs)||'<gmd:referenceSystemInfo gco:nilReason="missing"/>'}${rs(e.scrs)}
<gmd:identificationInfo><gmd:MD_DataIdentification>
<gmd:citation><gmd:CI_Citation>${el("gmd:title",r.t)}<gmd:date><gmd:CI_Date>${el("gmd:date",e.dt,dt)}<gmd:dateType>${cd("CI_DateTypeCode","revision")}</gmd:dateType></gmd:CI_Date></gmd:date><gmd:identifier><gmd:MD_Identifier>${el("gmd:code",std(r))}</gmd:MD_Identifier></gmd:identifier></gmd:CI_Citation></gmd:citation>
${el("gmd:abstract",e.abs)}
${el("gmd:purpose",e.pur)}
<gmd:pointOfContact>${party("custodian")}</gmd:pointOfContact>
${e.upd?`<gmd:resourceMaintenance><gmd:MD_MaintenanceInformation><gmd:maintenanceAndUpdateFrequency>${cd("MD_MaintenanceFrequencyCode",e.upd)}</gmd:maintenanceAndUpdateFrequency></gmd:MD_MaintenanceInformation></gmd:resourceMaintenance>`:'<gmd:resourceMaintenance gco:nilReason="missing"/>'}
<gmd:descriptiveKeywords><gmd:MD_Keywords>${kws.length?kws.map(k=>el("gmd:keyword",k)).join(""):'<gmd:keyword gco:nilReason="missing"/>'}</gmd:MD_Keywords></gmd:descriptiveKeywords>
<gmd:resourceConstraints><gmd:MD_Constraints>${el("gmd:useLimitation",e.lim)}</gmd:MD_Constraints></gmd:resourceConstraints>
<gmd:resourceConstraints><gmd:MD_LegalConstraints><gmd:accessConstraints>${cd("MD_RestrictionCode","otherRestrictions")}</gmd:accessConstraints>${el("gmd:otherConstraints",e.acc)}</gmd:MD_LegalConstraints></gmd:resourceConstraints>
<gmd:spatialRepresentationType>${cd("MD_SpatialRepresentationTypeCode","vector")}</gmd:spatialRepresentationType>
${el("gmd:language",LANG[e.lang])}
<gmd:extent>${ext}</gmd:extent>
</gmd:MD_DataIdentification></gmd:identificationInfo>
<gmd:distributionInfo><gmd:MD_Distribution><gmd:transferOptions><gmd:MD_DigitalTransferOptions>${links}</gmd:MD_DigitalTransferOptions></gmd:transferOptions></gmd:MD_Distribution></gmd:distributionInfo>
<gmd:dataQualityInfo><gmd:DQ_DataQuality><gmd:scope><gmd:DQ_Scope><gmd:level>${cd("MD_ScopeCode","dataset")}</gmd:level></gmd:DQ_Scope></gmd:scope>
${rep}
${e.q!==undefined&&e.q!==""?`<gmd:report><gmd:DQ_DomainConsistency><gmd:result><gmd:DQ_ConformanceResult><gmd:specification><gmd:CI_Citation>${el("gmd:title","Rwanda Geospatial Catalog overall quality score (0-100)")}<gmd:date><gmd:CI_Date><gmd:date>${dt(today)}</gmd:date><gmd:dateType>${cd("CI_DateTypeCode","creation")}</gmd:dateType></gmd:CI_Date></gmd:date></gmd:CI_Citation></gmd:specification><gmd:explanation>${cs("Score "+e.q+" of 100, the mean of "+(e.qn||"some")+" of 5 NGDS quality elements. Certified at 85 or above when all five are assessed.")}</gmd:explanation><gmd:pass><gco:Boolean>${+e.q>=85&&+e.qn===5}</gco:Boolean></gmd:pass></gmd:DQ_ConformanceResult></gmd:result></gmd:DQ_DomainConsistency></gmd:report>`:""}
<gmd:lineage><gmd:LI_Lineage>${el("gmd:statement",e.lin)}</gmd:LI_Lineage></gmd:lineage></gmd:DQ_DataQuality></gmd:dataQualityInfo>
</gmd:MD_Metadata>`;
let d=0;return s.replace(/>\s*</g,">\n<").split("\n").map(l=>{if(/^<\//.test(l))d--;const o="  ".repeat(Math.max(d,0))+l;if(/^<[^\/!?][^>]*[^\/]>$/.test(l)&&!/<\/.+>$/.test(l))d++;return o}).join("\n")}
