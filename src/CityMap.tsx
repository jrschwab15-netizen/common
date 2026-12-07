import {reportIconUrl} from "./ReportTypePicker";
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import MapReportPreview,{type PinPreviewPosition} from './MapReportPreview';
import {categoryCounts,publicPoint,reportAreas,verifiedFixRate,type MapCity,type MapIssue} from './map-data';
import {loadGoogleMaps,commonMapStyles,type CityBounds,type CityGoogleMap,type CityMapsAPI} from './google-maps';

function boundaryPoints(value:unknown):{lat:number;lng:number}[]{
 const result:{lat:number;lng:number}[]=[];
 const walk=(v:unknown)=>{if(!v||typeof v!=='object')return;if(Array.isArray(v)){if(v.length>=2&&typeof v[0]==='number'&&typeof v[1]==='number')result.push({lng:v[0],lat:v[1]});else v.forEach(walk);}else{const o=v as Record<string,unknown>;if(o.coordinates)walk(o.coordinates);if(o.geometry)walk(o.geometry);if(o.features)walk(o.features);}};walk(value);return result;
}
export default function CityMap({name,state='Massachusetts',boundary,issues,cities,summary}:{name:string;state?:string;boundary?:unknown;issues:MapIssue[];cities?:MapCity[];summary?:ReactNode}){
 const regional=cities!==undefined;
 const root=useRef<HTMLDivElement>(null),map=useRef<CityGoogleMap|null>(null),api=useRef<CityMapsAPI|null>(null),cityBounds=useRef<CityBounds|null>(null);
 const [ready,setReady]=useState(false),[failed,setFailed]=useState(false),[bounds,setBounds]=useState<CityBounds|null>(null),[density,setDensity]=useState(false),[selected,setSelected]=useState<MapIssue[]|null>(null);
 const [selectedCity,setSelectedCity]=useState<MapCity|null>(null);
 const cityPopup=useRef<HTMLDivElement>(null),cityTrigger=useRef<HTMLButtonElement|null>(null);
 const snapshot=useRef<HTMLDivElement>(null);
 const [previewPosition,setPreviewPosition]=useState<PinPreviewPosition|null>(null);
 const mapped=useMemo(()=>issues.filter(i=>publicPoint(i.public_point)),[issues]);
 const cityMarkers=useMemo(()=>cities?.flatMap(city=>{
  const point=publicPoint(city.point);
  return point?[{city,point}]:[];
 })||[],[cities]);
 const mapPoints=regional?cityMarkers.map(marker=>marker.point):mapped.map(issue=>publicPoint(issue.public_point)!);
 const initialPoints=useRef(mapPoints);
 const locationRequest=useRef(0);
 const [locationStatus,setLocationStatus]=useState('');
 const [locating,setLocating]=useState(false);
 const visible=mapped.filter(i=>!bounds||bounds.contains({lat:publicPoint(i.public_point)![0],lng:publicPoint(i.public_point)![1]}));
 const visibleCities=cityMarkers.filter(({point:[lat,lng]})=>!bounds||bounds.contains({lat,lng}));
 const counts=categoryCounts(visible),areas=reportAreas(visible);
 const cityPadding=(padding:number)=>{
  const banner=snapshot.current;
  return banner?{top:banner.offsetTop+banner.offsetHeight+padding,right:padding,bottom:padding,left:padding}:padding;
 };
 const fitReportPoints=(g:CityMapsAPI,instance:CityGoogleMap,points:[number,number][])=>{
  const extent=new g.LatLngBounds();
  points.forEach(([lat,lng])=>extent.extend({lat,lng}));
  const [lat,lng]=points[0];
  const latMargin=regional ? .08 : .005;
  const lngMargin=regional ? .11 : .007;
  extent.extend({lat:lat-latMargin,lng:lng-lngMargin});
  extent.extend({lat:lat+latMargin,lng:lng+lngMargin});
  instance.fitBounds(extent,cityPadding(45));
 };
 useEffect(()=>{
  let cancelled=false;const listeners:{remove:()=>void}[]=[];
  setReady(false);setFailed(false);setSelected(null);
  const failure=()=>{if(!cancelled)setFailed(true);};window.gm_authFailure=failure;
  void(async()=>{try{const loaded=await loadGoogleMaps();await loaded.importLibrary('maps');if(cancelled||!root.current)return;
   const g=loaded as unknown as CityMapsAPI;api.current=g;
   const points=boundaryPoints(boundary),extent=new g.LatLngBounds();points.forEach(p=>extent.extend(p));
   const instance=new g.Map(root.current,{center:points[0]||(regional?{lat:42.2,lng:-71.9}:{lat:42.36,lng:-71.06}),zoom:regional?8:13,styles:commonMapStyles,mapTypeId:'roadmap',mapTypeControl:false,streetViewControl:false,fullscreenControl:true,gestureHandling:'cooperative',clickableIcons:false});map.current=instance;
   if(regional){
    initialPoints.current.forEach(([lat,lng])=>extent.extend({lat,lng}));
    if(!extent.isEmpty()){
     const [lat,lng]=initialPoints.current[0];
     extent.extend({lat:lat-.16,lng:lng-.21});
     extent.extend({lat:lat+.16,lng:lng+.21});
     instance.fitBounds(extent,45);
    }
   }
   if(!regional&&!extent.isEmpty()){cityBounds.current=extent;instance.fitBounds(extent,cityPadding(32));}
   if(!regional&&initialPoints.current.length)fitReportPoints(g,instance,initialPoints.current);
   let townCenter:{lat:number;lng:number}|null=null;
   if(!regional&&!initialPoints.current.length&&!cityBounds.current){try{await loaded.importLibrary('geocoding');const result=await new g.Geocoder().geocode({address:name+', '+state+', USA'});if(cancelled)return;const geometry=result.results[0]?.geometry;if(geometry){cityBounds.current=geometry.viewport;townCenter={lat:geometry.location.lat(),lng:geometry.location.lng()};instance.panTo(townCenter);instance.setZoom(14);}}catch{/* The default view remains available if geocoding fails. */}}
   if(boundary){try{instance.data.addGeoJson(boundary);instance.data.setStyle({strokeColor:'#205bd6',strokeWeight:2,fillOpacity:.025,clickable:false});}catch{/* Reports stay visible if the boundary is unavailable. */}}
   let centered=false;listeners.push(instance.addListener('idle',()=>{if(cancelled)return;if(!centered&&townCenter){centered=true;instance.panTo(townCenter);instance.setZoom(14);}setBounds(instance.getBounds()||null);}));setBounds(instance.getBounds()||null);setReady(true);
  }catch{if(!cancelled)setFailed(true);}})();
  return()=>{cancelled=true;++locationRequest.current;listeners.forEach(l=>l.remove());map.current=null;api.current=null;cityBounds.current=null;if(window.gm_authFailure===failure)delete window.gm_authFailure;};
 },[name,state,boundary,regional]);
 const locate=()=>{
  if(!navigator.geolocation){
   setLocationStatus('Device location is unavailable. You can still browse the map or search for a town.');
   return;
  }
  const request=++locationRequest.current;
  setLocating(true);
  setLocationStatus('');
  navigator.geolocation.getCurrentPosition(({coords})=>{
   if(request!==locationRequest.current)return;
   map.current?.panTo({lat:coords.latitude,lng:coords.longitude});
   map.current?.setZoom(10);
   setLocating(false);
   setLocationStatus('Map centered on your location.');
  },()=>{
   if(request!==locationRequest.current)return;
   setLocating(false);
   setLocationStatus('Your location is unavailable. You can still browse the map or search for a town.');
  },{timeout:10000,maximumAge:60000});
 };
 useEffect(()=>{
  if(!regional||!ready||!navigator.permissions)return;
  let cancelled=false;
  // Center automatically when this visitor has already allowed location access.
  void navigator.permissions.query({name:'geolocation'}).then(permission=>{
   if(!cancelled&&permission.state==='granted')locate();
  }).catch(()=>{});
  return()=>{cancelled=true;};
 },[regional,ready]);
 useEffect(()=>{
  const g=api.current,instance=map.current;if(!ready||!g||!instance)return;setSelected(null);const cleanup:(()=>void)[]=[];
  const addPin=(button:HTMLButtonElement,[lat,lng]:[number,number],cityIndex?:number)=>{
   const overlay=new g.OverlayView();
   overlay.onAdd=()=>overlay.getPanes()?.overlayMouseTarget.append(button);
   overlay.draw=()=>{
    const projection=overlay.getProjection();
    const point=projection.fromLatLngToDivPixel(new g.LatLng(lat,lng));
    if(!point)return;
    // Keep nearby municipalities tappable when the regional view compresses their coordinates.
    let left=point.x;
    if(cityIndex!==undefined){
     const placed:{x:number;y:number}[]=[];
     for(const {point:coordinates} of cityMarkers.slice(0,cityIndex+1)){
      const pixel=projection.fromLatLngToDivPixel(new g.LatLng(...coordinates));
      if(!pixel)continue;
      let x=pixel.x;
      while(placed.some(previous=>Math.abs(previous.y-pixel.y)<44&&Math.abs(previous.x-x)<44))x+=44;
      placed.push({x,y:pixel.y});
      left=x;
     }
    }
    button.style.left=left+'px';
    button.style.top=point.y+'px';
   };
   overlay.onRemove=()=>button.remove();
   overlay.setMap(instance);
   cleanup.push(()=>overlay.setMap(null));
  };
  setSelectedCity(null);
  if(regional){
   for(const [index,{city,point}] of cityMarkers.entries()){
    const button=document.createElement('button');
    button.type='button';
    button.className='town-summary-pin';
    const logo=document.createElement('img');
    logo.src=import.meta.env.BASE_URL+'brand/common-map-pin.png';
    logo.alt='';
    button.setAttribute('aria-label', city.name);
    button.setAttribute('aria-haspopup','dialog');
    button.append(logo);
    button.onclick=event=>{
     event.stopPropagation();
     cityTrigger.current=button;
     setSelectedCity(city);
    };
    addPin(button,point,index);
   }
  }
  else if(density){for(const area of reportAreas(mapped)){const circle=new g.Circle({map:instance,center:{lat:area.lat,lng:area.lng},radius:180,strokeColor:'#e87951',strokeWeight:2,fillColor:'#e87951',fillOpacity:Math.min(.6,.15+area.count*.06)});cleanup.push(()=>circle.setMap(null));}}
  else{const groups=new Map<string,MapIssue[]>();for(const issue of mapped){const key=publicPoint(issue.public_point)!.join(',');groups.set(key,[...(groups.get(key)||[]),issue]);}
   for(const items of groups.values()){
    const [lat,lng]=publicPoint(items[0].public_point)!;const button=document.createElement('button');button.type='button';button.className='city-issue-pin common-city-pin';button.setAttribute('aria-label',items.map(i=>i.title).join('; '));
    const image=document.createElement('img');image.src=reportIconUrl(items[0].category);image.alt='';button.append(image);if(items.length>1){const count=document.createElement('span');count.className='pin-count';count.textContent=String(items.length);button.append(count);}
    button.onclick=()=>{setPreviewPosition(null);setSelected(current=>current===items?null:items);};
    addPin(button,[lat,lng]);
   }
  }return()=>cleanup.forEach(f=>f());
 },[ready,mapped,density,regional,cityMarkers]);
 useEffect(()=>{
  const g=api.current,instance=map.current,node=root.current;
  const pin=selectedCity?publicPoint(selectedCity.point):selected&&publicPoint(selected[0].public_point);
  if(!ready||!g||!instance||!node||!pin)return;
  const overlay=new g.OverlayView();
  overlay.onAdd=()=>{};
  overlay.onRemove=()=>{};
  overlay.draw=()=>{
   const projection=overlay.getProjection();
   const latLng=new g.LatLng(...pin);
   const point=projection.fromLatLngToContainerPixel?.(latLng)??projection.fromLatLngToDivPixel(latLng);
   if(!point)return;
   const {clientWidth:width,clientHeight:height}=node;
   if(point.x<0||point.x>width||point.y<0||point.y>height){setPreviewPosition(null);return;}
   const cardWidth=Math.min(354,width-24);
   const banner=snapshot.current;
   const topLimit=banner&&getComputedStyle(banner).position==='absolute'?banner.offsetTop+banner.offsetHeight+12:12;
   const pinY=point.y-22;
   const preferredLeft=point.x<width/2?point.x+25:point.x-cardWidth-25;
   setPreviewPosition({
    left:Math.max(12,Math.min(preferredLeft,width-cardWidth-12)),
    top:Math.max(topLimit,Math.min(pinY+12,height-218)),
    width:cardWidth,
    pinX:point.x,pinY,
   });
  };
  overlay.setMap(instance);
  return()=>overlay.setMap(null);
 },[ready,selected,selectedCity]);
 const closeCity=()=>{
  setSelectedCity(null);
  cityTrigger.current?.focus();
 };
 useEffect(()=>{
  const node=cityPopup.current;
  if(!selectedCity||!node)return;
  node.querySelector('button')?.focus({preventScroll:true});
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')closeCity();};
  const outside=(event:PointerEvent)=>{
   if(event.target instanceof Element&&!node.contains(event.target)&&!event.target.closest('.town-summary-pin'))setSelectedCity(null);
  };
  document.addEventListener('keydown',escape);
  document.addEventListener('pointerdown',outside);
  return()=>{
   document.removeEventListener('keydown',escape);
   document.removeEventListener('pointerdown',outside);
  };
 },[selectedCity,Boolean(previewPosition)]);
 const zoomTo=(lat:number,lng:number)=>{map.current?.panTo({lat,lng});map.current?.setZoom(16);root.current?.scrollIntoView({block:'center',behavior:'smooth'});};
 return <section className="city-explorer common-city-explorer" aria-labelledby="city-map-title">
  <div className="city-map-intro"><div><h2 id="city-map-title">{regional?'Published reports map':`${name} issue map`}</h2>{!regional&&<p>See reported conditions and what still needs attention.</p>}</div><span className="google-map-label">Google Maps</span></div>
  <div className="map-toolbar">
   {regional?<button className="secondary" disabled={!ready||failed||locating} onClick={locate}>{locating?'Finding your location…':'Use my location'}</button>:<button className="secondary" disabled={!ready||failed} onClick={()=>{if(cityBounds.current)map.current?.fitBounds(cityBounds.current,cityPadding(32));}}>Fit city</button>}
   <button className="secondary" disabled={!mapPoints.length||!ready||failed} onClick={()=>{if(api.current&&map.current)fitReportPoints(api.current,map.current,mapPoints);}}>{regional?'Fit cities':'Fit reports'}</button>
   {!regional&&<button className="secondary" disabled={!mapped.length||!ready||failed} aria-pressed={density} onClick={()=>setDensity(!density)}>Report concentrations</button>}
  </div>
  {locationStatus&&<p className="map-location-status" role="status">{locationStatus}</p>}
  <div className={`city-map-stage${summary&&!failed?' has-town-summary':''}`}>
   <div className="city-map-frame">
   <div className="city-map-viewport">
   <div ref={root} className="city-issue-map" role="region" aria-label={`${name} published issue map`} hidden={failed}/>
   {!ready&&!failed&&<p role="status">Loading Google Maps…</p>}
   {failed&&<div className="notice" role="status">Google Maps could not load. You can still browse the published reports below.</div>}
   {selected&&previewPosition&&<MapReportPreview key={selected[0].id} reports={selected} position={previewPosition} close={()=>setSelected(null)} />}
   {selectedCity&&previewPosition&&<div className="regional-city-popup" ref={cityPopup} role="dialog"
    aria-label={selectedCity.name} style={{left:previewPosition.left,top:previewPosition.top,width:Math.min(290,previewPosition.width)}}>
    <button className="secondary city-popup-close" aria-label="Close city popup" onClick={closeCity}>×</button>
    <h3>{selectedCity.name}</h3>
    <p>{selectedCity.reports} {selectedCity.reports===1?'report':'reports'} · {selectedCity.reports ? verifiedFixRate(selectedCity)+'% fixed' : '— fixed'}</p>
    <Link className="button small" to={'/town-commons/'+selectedCity.slug}>Open city</Link>
   </div>}
   </div>
   {summary&&<div className="city-snapshot-layer" ref={snapshot}>{summary}</div>}
   </div>
  </div>
  {regional?<p className="muted" aria-live="polite">{cityMarkers.length} {cityMarkers.length===1?'city':'cities'} with published reports · {visibleCities.length} in this view</p>:<>
   <p className="muted" aria-live="polite">{mapped.length} mapped cases · {issues.length-mapped.length} without a public location · {visible.length} in this view</p>
   {!mapped.length&&<p className="notice">No published locations match these filters.</p>}
   <div className="city-map-insights" aria-label="Reports in the map view"><div><h3>Most common issues</h3>{counts.length?<ol className="category-counts">{counts.map(([category,count])=><li key={category}><span>{category}</span><strong>{count}</strong><meter min="0" max={visible.length} value={count} aria-label={`${category}: ${count} cases`}/></li>)}</ol>:<p>No mapped cases in this view.</p>}</div><div><h3>Areas with open cases</h3>{areas.filter(a=>a.open>0).slice(0,5).map(area=><button key={`${area.lat}:${area.lng}`} className="map-area" onClick={()=>zoomTo(area.lat,area.lng)}><strong>{area.open} open · {area.count} total</strong><span>{categoryCounts(area.issues)[0]?.[0]} · Zoom to area ↗</span></button>)}{!areas.some(a=>a.open)&&<p>No mapped open cases in this view.</p>}</div></div>
  </>}
  {regional&&cityMarkers.length>0&&<details><summary>Browse cities on this map</summary>
   <ul className="town-city-directory">{cityMarkers.map(({city})=><li key={city.slug}>
    <Link to={'/town-commons/'+city.slug}>{city.name}</Link>
    <span>{city.reports} published · {verifiedFixRate(city)}% fixed</span>
   </li>)}</ul>
  </details>}
  <small>Published cases only. Reporting activity is not a neighborhood quality grade or complete survey. Locations may be generalized for privacy. Use the public report list as an alternative.</small>
 </section>;
}
