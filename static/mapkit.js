// Shared map viewer pieces used by the map page, dataset pages and the registration form.
const PALETTE=["#FFB000","#00A1DE","#E4572E","#7BC950","#B25FD1","#FF6F91","#17C3B2","#F9E45B"];
function makeMap(el,{base="Satellite"}={}){
  const map=L.map(el,{zoomControl:false,preferCanvas:true}).setView([-1.94,29.9],9);
  const esri="https://server.arcgisonline.com/ArcGIS/rest/services/";
  const bases={
    Satellite:L.layerGroup([
      L.tileLayer(esri+"World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:"Imagery © Esri, Maxar, Earthstar Geographics"}),
      L.tileLayer(esri+"Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",{maxZoom:19})]),
    Streets:L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap contributors"}),
    Light:L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap contributors © CARTO"})};
  bases[base].addTo(map);
  L.control.zoom({position:"bottomright"}).addTo(map);
  L.control.layers(bases,null,{position:"topright"}).addTo(map);
  L.control.scale({imperial:false}).addTo(map);
  const pos=L.control({position:"bottomleft"});
  pos.onAdd=()=>L.DomUtil.create("div","coords");
  pos.addTo(map);
  map.on("mousemove",e=>{pos.getContainer().textContent=`${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)}`});
  setTimeout(()=>map._container&&map.invalidateSize(),60);
  return map;
}
function featureLayer(features,color){
  return L.geoJSON({type:"FeatureCollection",features},{
    style:{color,weight:2.5,fillColor:color,fillOpacity:.18},
    pointToLayer:(f,p)=>L.circleMarker(p,{radius:6,color:"#fff",weight:1.5,fillColor:color,fillOpacity:1}),
    onEachFeature:(f,l)=>{l.bindPopup(()=>{
      const p=f.properties||{},k=Object.keys(p).slice(0,40);
      return k.length?`<table>${k.map(a=>`<tr><th>${esc(a)}</th><td>${esc(p[a])}</td></tr>`).join("")}</table>`:"No attributes"},{maxHeight:240})}});
}
function extentLayer(ext,color){
  const m=String(ext||"").split(",").map(Number);
  if(m.length!==4||!m.every(Number.isFinite))return null;
  return L.rectangle([[m[1],m[0]],[m[3],m[2]]],{color,weight:2,dashArray:"6 6",fillOpacity:.06,interactive:false});
}
const fit=(map,layer)=>{const b=layer&&layer.getBounds();if(b&&b.isValid())map.fitBounds(b,{padding:[28,28],maxZoom:15})};
// Drag a rectangle on the map; resolves to "west,south,east,north".
function drawExtent(map){
  return new Promise(done=>{
    let a=null,box=null;const c=map.getContainer();
    map.dragging.disable();c.classList.add("drawing");
    const down=e=>{a=e.latlng;box=L.rectangle([a,a],{color:"#FAD201",weight:2}).addTo(map)};
    const move=e=>{if(a)box.setBounds(L.latLngBounds(a,e.latlng))};
    const up=()=>{if(!a)return;const b=box.getBounds();box.remove();map.off("mousedown",down).off("mousemove",move).off("mouseup",up);
      map.dragging.enable();c.classList.remove("drawing");
      done(b.getWest()===b.getEast()||b.getSouth()===b.getNorth()?null:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(n=>+n.toFixed(4)).join(","))};
    map.on("mousedown",down).on("mousemove",move).on("mouseup",up);
  });
}
