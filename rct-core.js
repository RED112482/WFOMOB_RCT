/* RCT shared simulation engine — experimental only. */
(function(root){
'use strict';
const FT=3.280839895,legacyPaths=[
['Dauphin Island',[[30.237,-88.315],[30.242,-88.270],[30.243,-88.225],[30.245,-88.176],[30.242,-88.124],[30.248,-88.090]]],
['Fort Morgan / Gulf Shores',[[30.225,-88.016],[30.226,-87.980],[30.229,-87.935],[30.234,-87.890],[30.239,-87.840],[30.244,-87.790],[30.246,-87.740],[30.249,-87.690],[30.254,-87.640],[30.261,-87.590],[30.267,-87.555]]],
['Orange Beach / Perdido Key',[[30.268,-87.546],[30.273,-87.510],[30.281,-87.460],[30.286,-87.420],[30.296,-87.365],[30.303,-87.320]]],
['Pensacola Beach / Navarre / Okaloosa Island',[[30.317,-87.300],[30.320,-87.260],[30.326,-87.210],[30.331,-87.155],[30.337,-87.100],[30.344,-87.040],[30.351,-86.980],[30.359,-86.920],[30.365,-86.860],[30.372,-86.800],[30.379,-86.740],[30.387,-86.675],[30.391,-86.610],[30.391,-86.565],[30.387,-86.520]]],
['Destin',[[30.385,-86.507],[30.383,-86.485],[30.381,-86.455],[30.378,-86.425],[30.377,-86.400]]]],logistic=z=>100/(1+Math.exp(-z)),rel=(d,n)=>((d-n+540)%360)-180;
const dist=(a,b)=>{const r=Math.PI/180,dlat=(b[0]-a[0])*r,dlon=(b[1]-a[1])*r,v=Math.sin(dlat/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dlon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(v),Math.sqrt(Math.max(0,1-v)))};
const paths=legacyPaths.slice();const segments=[];function rebuild(source){segments.length=0;for(const [name,pts] of source)for(let j=1;j<pts.length;j++){const a=pts[j-1],b=pts[j],n=Math.max(1,Math.ceil(dist(a,b)*FT/300));for(let k=0;k<n;k++){const p=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],q=p(k/n),r=p((k+1)/n),mid=p((k+.5)/n),bearing=Math.atan2((r[1]-q[1])*Math.cos(mid[0]*Math.PI/180),r[0]-q[0])*180/Math.PI;segments.push({id:segments.length,name,q,r,mid,normal:(bearing+450)%360,length:dist(q,r)*FT,region:mid[1]<-87.518?'AL':'FL'})}}}rebuild(paths);
function calc(s,h,ep=0){const x=(s.mid[1]+88.315)/1.915;const hs=.78+.47*Math.sin(h/18+x*5)+.15*Math.cos(x*10-h/30),period=7+2*Math.sin(h/29+x*3),dir=180+47*Math.sin(h/31+x*2),tide=.26*Math.sin(h/4.1+x*.8),wind=12+8*Math.sin(h/22+x*4),windDir=(145+h*1.2+x*45)%360,a=rel(dir,s.normal),rad=a*Math.PI/180,z=1.05+3.51*Math.log(hs)-.027*Math.abs(a)-1.70*tide;return {hs:hs*FT,period,dir,tide:tide*FT,wind,windDir,a,lo:logistic(z),hi:logistic(z+.42),prob:logistic(z+.42*Number(ep)),energy:hs*hs*period*FT*FT,along:hs*hs*Math.sin(rad)*Math.cos(rad)*FT*FT};}
const zone='America/Chicago',fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}),parts=t=>Object.fromEntries(fmt.formatToParts(new Date(t)).map(p=>[p.type,p.value])),dateOf=t=>{const p=parts(t);return p.year+'-'+p.month+'-'+p.day};
function plusDate(date,n){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function boundary(date){const target=Date.parse(date+'T06:00:00Z');for(let t=target;t<=target+8*3600000;t+=3600000){const p=parts(t);if(dateOf(t)===date&&p.hour==='06')return t}throw Error('Invalid forecast date')}
function timeline(date){const start=boundary(date),end=boundary(plusDate(date,6)),out=[];for(let t=start;t<end;t+=3600000){const p=parts(t),hour=Number(p.hour),local=dateOf(t),day=Math.round((Date.parse(local+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000)-(hour<6?1:0),period=hour<6?3:hour<12?0:hour<18?1:2;out.push({t,h:out.length,slot:day*4+period})}return out}
const KEY='RCT_shared_sim_v2',OV='RCT_graphic_overrides_v1';
function nextWindow(now=Date.now()){const p=parts(now),date=dateOf(now),h=Number(p.hour);return h<6?{date:plusDate(date,-1),startSlot:3}:{date,startSlot:Math.floor(h/6)-1}}
function startHour(s){return timeline(s.date).findIndex(h=>h.slot===s.startSlot)}
function clean(s={}){const m=Math.max(1,Math.min(99,Number(s.moderate)||25)),h=Math.max(m+1,Math.min(100,Number(s.high)||50));let date=String(s.date||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)date=dateOf(Date.now());return {mode:s.mode==='live'?'live':'demo',autoStart:s.autoStart!==false,startSlot:Math.max(0,Math.min(3,Math.floor(Number(s.startSlot)||0))),date,moderate:m,high:h,ep:Number(s.ep)===1?1:0,hour:Math.max(0,Math.floor(Number(s.hour)||0))}}
function read(){try{const raw=JSON.parse(root.localStorage.getItem(KEY)||root.localStorage.getItem('RCT_shared_sim_v1')||'{}');const s=clean(raw);if(s.mode==='live'&&s.autoStart){const w=nextWindow();if(s.date!==w.date||s.startSlot!==w.startSlot||raw.startSlot===undefined)return {...s,...w,hour:startHour(w)}}return s}catch(e){return clean()}}
function save(s){const v=clean(s);try{root.localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}return v}
function category(p,s){if(!Number.isFinite(p))return 'Unavailable';return p<s.moderate?'Low':p<s.high?'Moderate':'High'}
// Experimental regional summary: coast-length weighted hourly mean, peak across the period.
// Retain localized maximum and high-risk length fraction for scientific review.
let lastCoverage={},lastRegional={};
function aggregate(s,source='base'){
 const out={},coverage={},regional={};
 for(const r of ['AL','FL'])for(let i=0;i<24;i++){const k=r+'_'+i;out[k]=null;coverage[k]={valid:0,total:0,validLength:0,totalLength:0};regional[k]={peak:null,highFraction:null,minimumHourlyCoverage:1,meanPeak:null}}
 for(const h of timeline(s.date)){
  const hourly={AL:{sum:0,length:0,total:0,high:0,peak:null},FL:{sum:0,length:0,total:0,high:0,peak:null}};
  for(const seg of segments){const k=seg.region+'_'+h.slot,p=forecastProbability(seg,h.h,s,source),w=seg.length,q=hourly[seg.region];if(!Number.isFinite(w)||w<=0)continue;coverage[k].total++;coverage[k].totalLength+=w;q.total+=w;if(Number.isFinite(p)){coverage[k].valid++;coverage[k].validLength+=w;q.sum+=p*w;q.length+=w;q.high+=p>=s.high?w:0;q.peak=q.peak===null?p:Math.max(q.peak,p)}}
  for(const r of ['AL','FL']){const k=r+'_'+h.slot,q=hourly[r],v=regional[k],fraction=q.total?q.length/q.total:0;v.minimumHourlyCoverage=Math.min(v.minimumHourlyCoverage,fraction);if(q.length){v.peak=v.peak===null?q.peak:Math.max(v.peak,q.peak);const hf=q.high/q.length;v.highFraction=v.highFraction===null?hf:Math.max(v.highFraction,hf);const mean=q.sum/q.length;v.meanPeak=v.meanPeak===null?mean:Math.max(v.meanPeak,mean)}}
 }
 for(const k of Object.keys(out))if(regional[k].minimumHourlyCoverage>=.8)out[k]=regional[k].meanPeak;
 lastCoverage=coverage;lastRegional=regional;return out
}
function readOverrides(date){try{const a=JSON.parse(root.localStorage.getItem(OV)||'{}');return a[date]||{}}catch(e){return {}}}
function saveOverrides(date,values){try{const a=JSON.parse(root.localStorage.getItem(OV)||'{}');a[date]=values;root.localStorage.setItem(OV,JSON.stringify(a))}catch(e){}}

// Select a single open-Gulf shoreline from the mapped OSM vertices, never average coordinates.
// OSM coastline direction has land on left and water on right. West-to-east edges face the Gulf.
const GEO_KEY='RCT_gulf_geometry_v3';
let geometrySource='Approximate fallback',geometryReady=null;
function selectCoast(osm){
 const edges=[];for(const way of osm.elements||[]){const g=way.geometry||[];for(let i=1;i<g.length;i++){const a=[g[i-1].lat,g[i-1].lon],b=[g[i].lat,g[i].lon];if(b[1]<=a[1])continue;edges.push({a,b})}}
 const boxes=[[-88.36,-88.075,30.19,30.27],[-88.025,-87.55,30.20,30.29],[-87.55,-87.30,30.25,30.32],[-87.31,-86.51,30.30,30.41],[-86.51,-86.39,30.36,30.41]];
 const result=[];
 for(let j=0;j<boxes.length;j++){
 const [w,e,s,n]=boxes[j],local=edges.filter(q=>q.b[1]>=w&&q.a[1]<=e&&Math.min(q.a[0],q.b[0])>=s&&Math.max(q.a[0],q.b[0])<=n);
 // Clip original edges to their visible southern envelope using all vertex longitude breakpoints.
 const breaks=[w,e,...local.flatMap(q=>[Math.max(w,q.a[1]),Math.min(e,q.b[1])])].filter(x=>x>=w&&x<=e).sort((a,b)=>a-b);
 const unique=[...new Set(breaks)];let run=[];
 const lat=(q,x)=>q.a[0]+(q.b[0]-q.a[0])*(x-q.a[1])/(q.b[1]-q.a[1]);
 function flush(){if(run.length>1&&dist(run[0],run.at(-1))>250)result.push([legacyPaths[j][0],run]);run=[]}
 for(let i=1;i<unique.length;i++){const x=unique[i-1],y=unique[i],m=(x+y)/2;if(y-x<1e-9)continue;let best=null;for(const q of local)if(q.a[1]<=m&&q.b[1]>=m&&(!best||lat(q,m)<lat(best,m)))best=q;if(!best){flush();continue}const a=[lat(best,x),x],b=[lat(best,y),y];if(run.length&&dist(run.at(-1),a)>60)flush();if(!run.length)run.push(a);run.push(b)}flush();
 }
 return result;
}
function validGeometry(p){return Array.isArray(p)&&p.length>=5&&legacyPaths.every(([name])=>p.filter(x=>x[0]===name).reduce((n,x)=>n+x[1].slice(1).reduce((d,b,i)=>d+dist(x[1][i],b),0),0)>5000)&&p.reduce((n,x)=>n+x[1].length,0)>250}
function useGeometry(p,source){paths.splice(0,paths.length,...p);rebuild(paths);geometrySource=source;return source}
function loadGeometry(){if(geometryReady)return geometryReady;geometryReady=(async()=>{try{const p=JSON.parse(root.localStorage.getItem(GEO_KEY)||'null');if(validGeometry(p))return useGeometry(p,'Cached mapped OSM shoreline')}catch(e){}
 for(const host of ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'])try{const query='[out:json][timeout:20];way["natural"="coastline"](30.17,-88.37,30.44,-86.38);out geom;';const res=await fetch(host+'?data='+encodeURIComponent(query),{signal:AbortSignal.timeout(22000)});if(!res.ok)continue;const p=selectCoast(await res.json());if(!validGeometry(p))continue;try{root.localStorage.setItem(GEO_KEY,JSON.stringify(p))}catch(e){}return useGeometry(p,'Mapped OSM open-Gulf shoreline')}catch(e){}
 return geometrySource})().catch(()=>geometrySource);return geometryReady}


// First live adapter: public NDFD grids and CO-OPS astronomical tide predictions.
// Fixed provisional offshore samples; not verified 5 m contour locations.
const sites=[['Dauphin Island',30.225,-88.21,'8735180'],['Fort Morgan',30.213,-87.97,'8735180'],['Gulf Shores',30.235,-87.69,'8735180'],['Orange Beach',30.25,-87.56,'8735180'],['Perdido Key',30.27,-87.43,'8729840'],['Pensacola Beach',30.31,-87.14,'8729840'],['Navarre',30.345,-86.86,'8729840'],['Okaloosa Island',30.369,-86.60,'8729840'],['Destin',30.36,-86.45,'8729840']];
const LIVE_KEY='RCT_live_snapshot_v6';let live=null,pending=null;
try{live=JSON.parse(root.localStorage.getItem(LIVE_KEY)||'null')}catch(e){}
function duration(v){const m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(v);return m?((+ (m[1]||0)*24+ +(m[2]||0))*3600+ +(m[3]||0)*60+ +(m[4]||0))*1000:0}
function unit(v){return String(v||'').split(':').pop()}
function sample(p,k,t,units){const a=p[k];if(!a?.values)return null;const item=a.values.find(x=>{const [d,l]=x.validTime.split('/'),b=Date.parse(d);return t>=b&&t<b+duration(l)});const u=unit(a.uom||a.unitCode);return Number.isFinite(item?.value)&&Object.hasOwn(units,u)?item.value*units[u]:null}
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{Accept:'application/geo+json, application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function nearest(s){let best=0,d=Infinity;for(let i=0;i<sites.length;i++){const n=dist(s.mid,[sites[i][1],sites[i][2]]);if(n<d){best=i;d=n}}return {i:best,km:d/1000}}
const lengths={m:1,ft:1/FT,cm:.01},degrees={'degree_(angle)':1,degree_angle:1,degree:1,deg:1},speed={ 'km_h-1':1/1.852,'m_s-1':1.943844,kn:1,kt:1},seconds={s:1};
let nwps=null; async function loadNWPS(){try{const j=await get('data/nwps-mob.json?ts='+Math.floor(Date.now()/300000));if(j.schema!==1||!Array.isArray(j.sites)||j.sites.length!==sites.length||!j.sites.every((v,i)=>v.name===sites[i][0])||!Number.isFinite(Date.parse(j.generated)))throw Error('Invalid NWPS snapshot');nwps=j}catch(e){nwps=null}return nwps}
function loadLive(date,force=false){if(!force&&live?.date===date&&Date.now()-live.fetched<1800000)return Promise.resolve(live);if(pending?.date===date&&!force)return pending.promise;const promise=(async()=>{const nwpsPromise=loadNWPS(),tfPromise=get('data/petss.json?slot='+Math.floor(Date.now()/900000)).catch(()=>null);const times=timeline(date),tides=new Map(),day=t=>new Date(t).toISOString().slice(0,10).replaceAll('-','');function tide(st){if(!tides.has(st))tides.set(st,get('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=RCT_research&begin_date='+day(times[0].t)+'&end_date='+day(times.at(-1).t)+'&datum=MSL&station='+st+'&time_zone=gmt&units=metric&interval=h&format=json').then(j=>{if(!Array.isArray(j.predictions))throw Error('No predictions');return new Map(j.predictions.map(v=>[Date.parse(v.t.replace(' ','T')+'Z'),v.v===''?null:Number(v.v)]))}).catch(()=>new Map()));return tides.get(st)}
const rows=[];for(let i=0;i<sites.length;i+=3){const group=await Promise.all(sites.slice(i,i+3).map(async st=>{let p={},error=null;const tidePromise=tide(st[3]);try{const point=await get('https://api.weather.gov/points/'+st[1]+','+st[2]);p=(await get(point.properties.forecastGridData)).properties||{}}catch(e){error=String(e.message)}const tm=await tidePromise;return {name:st[0],lat:st[1],lon:st[2],station:st[3],updated:p.updateTime||null,error,units:Object.fromEntries(['waveHeight','waveDirection','wavePeriod','windSpeed','windDirection'].map(k=>[k,p[k]?.uom||p[k]?.unitCode||'missing'])),values:times.map(({t})=>({hs:sample(p,'waveHeight',t,lengths),dir:sample(p,'waveDirection',t,degrees),period:sample(p,'wavePeriod',t,seconds),wind:sample(p,'windSpeed',t,speed),windDir:sample(p,'windDirection',t,degrees),tide:tm.get(t)??null}))}}));rows.push(...group)}
await nwpsPromise;const out={date,fetched:Date.now(),rows,nwps,petss:await tfPromise};live=out;try{root.localStorage.setItem(LIVE_KEY,JSON.stringify(out))}catch(e){}return out})();pending={date,promise};return promise.finally(()=>{if(pending?.promise===promise)pending=null})}
let cachedDate='',cachedTimeline=[];function timelineCache(date){if(date!==cachedDate){cachedDate=date;cachedTimeline=timeline(date)}return cachedTimeline}
// Component diagnostics are not calibrated probabilities. No substitution into baseline.
function componentDiagnostics(w,normal){
 const result={};const same=(a,b)=>a&&b&&a.run===b.run&&a.file===b.file&&a.grid!=null&&a.grid===b.grid&&a.index===b.index;
 for(const p of ['windWave','swell1','swell2','swell3']){
  const h=w?.[p+'Hs'],d=w?.[p+'Dir'],t=w?.[p+'Period'];
  const height=Number.isFinite(h?.v)?h.v*FT:NaN,dir=Number.isFinite(d?.v)?d.v:NaN,period=Number.isFinite(t?.v)?t.v:NaN;
  result[p+'Hs']=height;result[p+'Dir']=dir;result[p+'Period']=period;
  const a=same(h,d)&&Number.isFinite(dir)?rel(dir,normal):NaN;
  result[p+'Angle']=a;
  result[p+'Incident']=Number.isFinite(a)&&Number.isFinite(height)&&height>=0?height*height*Math.max(0,Math.cos(a*Math.PI/180)):NaN;
 }
 return result
}
function liveCalc(s,h,state){const n=nearest(s),row=live?.date===state.date&&Date.now()-live.fetched<6*3600000?live.rows[n.i]:null,d=n.km<=20?row?.values[h]:null,snap=live?.nwps,valid=timelineCache(state.date)[h]?.t,stamp=Number.isFinite(valid)?new Date(valid).toISOString().replace('.000Z','+00:00'):'',w=snap&&Date.now()-Date.parse(snap.generated)<24*3600000&&n.km<=20?snap.sites[n.i]?.values[stamp]:null,nw=(k)=>Number.isFinite(w?.[k]?.v)?w[k].v:NaN,paired=Number.isFinite(nw('hs'))&&Number.isFinite(nw('dir'))&&w.hs.run===w.dir.run&&w.hs.file===w.dir.file&&w.hs.km===w.dir.km,hs=paired?nw('hs'):d?.hs,dir=paired?nw('dir'):d?.dir,tide=d?.tide,period=paired?(w.period?.file===w.hs.file&&w.period?.run===w.hs.run&&w.period?.km===w.hs.km?nw('period'):NaN):d?.period,a=Number.isFinite(dir)?rel(dir,s.normal):NaN,ok=hs>0&&Number.isFinite(tide)&&Math.abs(a)<90,terms=ok?[1.05,3.51*Math.log(hs),-.027*Math.abs(a),-1.70*tide,.42*state.ep]:null,z=ok?terms.slice(0,4).reduce((a,b)=>a+b,0):NaN;return {tfStation:sites[n.i][3],departure:departure(live?.petss,sites[n.i][3],valid),...componentDiagnostics(w,s.normal),seaLevelRaw:nw('seaLevelRaw')*FT,totalSwellHs:nw('totalSwellHs')*FT,baseSwellFraction:varianceFraction(w?.hs,w?.totalSwellHs),baseResidualHs:residualHeight(w?.hs,w?.totalSwellHs),meanWaveDir:nw('meanDir'),hs:Number.isFinite(hs)?hs*FT:NaN,dir:dir??NaN,tide:Number.isFinite(tide)?tide*FT:NaN,period:period??NaN,wind:d?.wind??NaN,windDir:d?.windDir??NaN,a,lo:logistic(z),hi:logistic(z+.42),prob:logistic(z+.42*state.ep),energy:hs>0&&Number.isFinite(period)?hs*hs*period*FT*FT:NaN,along:hs>0&&Math.abs(a)<90?hs*hs*Math.sin(a*Math.PI/180)*Math.cos(a*Math.PI/180)*FT*FT:NaN,terms,native:nw('native'),delta:Number.isFinite(nw('native'))?logistic(z+.42*state.ep)-nw('native'):NaN,hsDiff:Number.isFinite(nw('hs'))&&Number.isFinite(d?.hs)?(nw('hs')-d.hs)*FT:NaN,periodDiff:Number.isFinite(nw('period'))&&Number.isFinite(d?.period)?nw('period')-d.period:NaN,nwpsHs:nw('hs')*FT,nwpsDir:nw('dir'),ndfdHs:Number.isFinite(d?.hs)?d.hs*FT:NaN,ndfdPeriod:d?.period??NaN,waveSource:paired?'NWPS primary wave direction (from assumption; QC pending)':'NDFD',nwpsRun:w?.dir?.run||null,sample:row?.name||'Unavailable',distance:n.km,updated:row?.updated||null}}
// Forecast total minus same-datum harmonic tide in feet. No synthetic fallback.
function departure(snapshot,station,time){
 const run=Date.parse(snapshot?.run),age=Date.now()-run;
 const v=snapshot?.stations?.[station]?.[time];
 return age>=0&&age<24*3600000&&time>=run&&Number.isFinite(v)&&Math.abs(v)<20?v:NaN;
}
function tfStatus(){
 const j=live?.petss,age=Date.now()-Date.parse(j?.run);
 return age>=0&&age<86400000?'P-ETSS '+j.run.slice(0,13).replace('T',' ')+'Z · departures in ft':'P-ETSS missing or stale · TF unavailable';
}
// Shift the log odds. Exact for RCT regressions, sensitivity proxy only for native.
function shiftTF(p,feet){
 if(!(Number.isFinite(p)&&p>=0&&p<=100&&Number.isFinite(feet)))return NaN;
 return 100*p/(p+(100-p)*Math.exp(1.70*feet/FT));
}
function tfFields(d){
 const v=Number.isFinite(d.tide)?d.departure:NaN;
 return {tfLevel:d.tide+v,baseTF:shiftTF(d.prob,v),nativeTF:shiftTF(d.native,v),bathyTF:shiftTF(d.bathyProb,v)};
}
function evaluate(s,h,state){return state.mode==='live'?liveCalc(s,h,state):calc(s,h,state.ep)}
function liveStatus(date){const x=live?.date===date?live:null;return x?{fetched:x.fetched,nwps:x.nwps?{generated:x.nwps.generated,cycle:x.nwps.cycle}:null,rows:x.rows.map(r=>({name:r.name,updated:r.updated,error:r.error,station:r.station,units:r.units,fields:Object.fromEntries(['hs','dir','period','wind','tide'].map(k=>[k,r.values.filter(v=>Number.isFinite(v[k])).length]))}))}:null}
function nwpsCoverage(){const snap=live?.nwps;if(!snap||Date.now()-Date.parse(snap.generated)>=24*3600000)return null;const times=new Map();for(const site of snap.sites)for(const [stamp,w] of Object.entries(site.values)){if(Number.isFinite(w.hs?.v)&&Number.isFinite(w.dir?.v)&&w.hs.run===w.dir.run&&w.hs.file===w.dir.file&&w.hs.km===w.dir.km){const t=Date.parse(stamp);if(Number.isFinite(t))times.set(t,(times.get(t)||0)+1)}}const sorted=[...times.keys()].sort((a,b)=>a-b);return sorted.length?{first:sorted[0],last:sorted.at(-1),cycle:snap.cycle,generated:snap.generated,times:Object.fromEntries(times),sites:snap.sites.length}:null}
function reloadSnapshot(){try{live=JSON.parse(root.localStorage.getItem(LIVE_KEY)||'null')}catch(e){}}


const cell=.01,rad=Math.PI/180,meters=111195,maxRay=12000;
let researchIndex=null,researchSnapshot=null,researchAssignments=[],researchTimes=new Map(),researchGeometry=null,researchPending=null;
let normalCache=new Map(),normalGeometry=null;
function representativeNormal(s,window=0){
 if(!window)return s.normal;
 if(normalGeometry!==segments[0]){normalCache.clear();normalGeometry=segments[0]}
 const key=s.id+'|'+window;if(normalCache.has(key))return normalCache.get(key);
 let x=Math.sin(s.normal*rad)*s.length/FT,y=Math.cos(s.normal*rad)*s.length/FT;
 for(const step of [-1,1]){let j=s.id+step,travel=s.length/FT/2,last=s;while(j>=0&&j<segments.length&&travel<window/2){const q=segments[j];if(q.name!==s.name||dist(last.mid,q.mid)>120)break;const w=Math.min(q.length/FT,window/2-travel);x+=Math.sin(q.normal*rad)*w;y+=Math.cos(q.normal*rad)*w;travel+=w;last=q;j+=step}}
 const n=(Math.atan2(x,y)/rad+360)%360;normalCache.set(key,n);return n
}
function indexContour(geo){const bins=new Map();for(const f of geo.features){const c=f.geometry.coordinates;for(let i=1;i<c.length;i++){const a=c[i-1],b=c[i],edge=[a,b];for(let x=Math.floor(Math.min(a[0],b[0])/cell);x<=Math.floor(Math.max(a[0],b[0])/cell);x++)for(let y=Math.floor(Math.min(a[1],b[1])/cell);y<=Math.floor(Math.max(a[1],b[1])/cell);y++){const k=x+','+y;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(edge)}}}return bins}
function candidateFor(s,i){const bearing=representativeNormal(s,500),lat=s.mid[0],lon=s.mid[1],scale=meters*Math.cos(lat*rad),dx=Math.sin(bearing*rad),dy=Math.cos(bearing*rad);if(dy>=0)return {status:'Not Gulf-facing',bearing};const ex=lon+dx*maxRay/scale,ey=lat+dy*maxRay/meters,seen=new Set();let hits=[];for(let x=Math.floor(Math.min(lon,ex)/cell);x<=Math.floor(Math.max(lon,ex)/cell);x++)for(let y=Math.floor(Math.min(lat,ey)/cell);y<=Math.floor(Math.max(lat,ey)/cell);y++)for(const edge of researchIndex.get(x+','+y)||[]){if(seen.has(edge))continue;seen.add(edge);const [a,b]=edge,ax=(a[0]-lon)*scale,ay=(a[1]-lat)*meters,bx=(b[0]-a[0])*scale,by=(b[1]-a[1])*meters,den=dx*by-dy*bx;if(Math.abs(den)<1e-8)continue;const t=(ax*by-ay*bx)/den,u=(ax*dy-ay*dx)/den;if(t>=100&&t<=maxRay&&u>=0&&u<=1)hits.push(t)}hits.sort((a,b)=>a-b);hits=hits.filter((v,j)=>!j||v-hits[j-1]>20);if(!hits.length)return {status:'No intersection within 12 km',bearing};const d=hits[0];return {status:hits.length>1?'Multiple crossings — review':'Candidate — review',bearing,distance:d,point:[lat+dy*d/meters,lon+dx*d/scale],crossings:hits.length,slope:500/d}}

function assignResearch(){if(!researchSnapshot||!researchIndex)return;researchGeometry=segments[0];const bins=new Map();for(const n of researchSnapshot.nodes){const k=Math.floor(n.lon/cell)+','+Math.floor(n.lat/cell);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(n)}researchAssignments=segments.map((s,i)=>{const q=candidateFor(s,i);if(!q.point)return null;const [lat,lon]=q.point,x=Math.floor(lon/cell),y=Math.floor(lat/cell);let node=null,offset=750;for(let a=x-1;a<=x+1;a++)for(let b=y-1;b<=y+1;b++)for(const n of bins.get(a+','+b)||[]){const d=Math.hypot((n.lat-lat)*meters,(n.lon-lon)*meters*Math.cos(lat*rad));if(d<=offset){node=n;offset=d}}return node?{node,offset}:null})}
async function loadResearch(force=false){if(researchPending)return researchPending;if(!force&&researchSnapshot&&Date.now()-Date.parse(researchSnapshot.generated)<3600000){if(researchGeometry!==segments[0])assignResearch();return researchStatus()}researchPending=(async()=>{const [geo,j]=await Promise.all(['data/bathy-candidate.geojson','data/nwps-bathy.json'].map(async u=>{const r=await fetch(u,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status+' '+u);return r.json()}));if(geo.datum!=='NAVD88'||j.datum!=='NAVD88'||j.schema!==1||j.contour_sha256!==geo.source_sha256||!Array.isArray(j.nodes)||!Array.isArray(j.times)||!Number.isFinite(Date.parse(j.generated))||Date.now()-Date.parse(j.generated)>=86400000)throw Error('Invalid or stale BATHY snapshot');researchIndex=indexContour(geo);researchSnapshot=j;researchTimes=new Map(j.times.map((t,i)=>[Date.parse(t),i]));assignResearch();return researchStatus()})();try{return await researchPending}finally{researchPending=null}}
function researchStatus(){return researchSnapshot?{cycle:researchSnapshot.cycle,matched:researchAssignments.filter(Boolean).length,total:segments.length}:null}
function regression(hs,dir,tide,normal,ep,continuous=false){const a=Number.isFinite(dir)?rel(dir,normal):NaN;return Number.isFinite(hs)&&hs>0&&Number.isFinite(tide)&&Number.isFinite(a)&&(continuous||Math.abs(a)<90)?logistic(1.05+3.51*Math.log(hs/FT)-.027*Math.abs(a)-1.70*tide/FT+.42*ep):NaN}
function researchEvaluate(s,h,state,d=evaluate(s,h,state),options={}){
 const normal=representativeNormal(s,Number(options.window)||0),treatment=options.treatment||'strict',a=researchGeometry===segments[0]?researchAssignments[s.id]:null,idx=researchTimes.get(timelineCache(state.date)[h]?.t),fresh=researchSnapshot&&Date.now()-Date.parse(researchSnapshot.generated)<86400000;
 const get=k=>{const v=fresh&&a?a.node.series[k]?.[idx]:null;return Number.isFinite(v)?v:NaN};
 const hs=get('hs')*FT,dir=get('dir'),base=regression(d.hs,d.dir,d.tide,normal,state.ep,treatment==='continuous'),bathy=regression(hs,dir,d.tide,normal,state.ep,treatment==='continuous');
 const baseAngle=Number.isFinite(d.dir)?rel(d.dir,normal):NaN,bathyAngle=Number.isFinite(dir)?rel(dir,normal):NaN;
 const fallback=treatment==='fallback'&&!Number.isFinite(base)&&Number.isFinite(d.hs)&&d.hs>0&&Number.isFinite(d.tide)&&Math.abs(baseAngle)>=90&&Number.isFinite(bathy)&&d.nwpsRun===researchSnapshot?.cycle.join('')+'00'&&d.waveSource?.startsWith('NWPS');
 return {researchProb:fallback?bathy:base,researchBathy:bathy,researchNormal:normal,researchAngle:baseAngle,researchSource:fallback?'RCT-BATHY fallback':!Number.isFinite(base)?'Unavailable':treatment==='continuous'&&Math.abs(baseAngle)>=90?'Continuous extrapolation':'RCT-BASE',researchNative:get('native'),researchOffset:a?.offset??NaN,researchBathyStrict:regression(hs,dir,d.tide,s.normal,state.ep),researchBathyAngle:bathyAngle}
}

function varianceFraction(h,s){if(!h||!s||h.run!==s.run||h.file!==s.file||!h.grid||h.grid!==s.grid||h.index!==s.index)return NaN;return varianceShare(h.v,s.v)}
function varianceShare(h,s){return Number.isFinite(h)&&h>0&&Number.isFinite(s)&&s>=0&&s<=h?100*(s/h)**2:NaN}
function residualHeight(h,s){const p=varianceFraction(h,s);return Number.isFinite(p)?Math.sqrt(Math.max(0,h.v*h.v-s.v*s.v))*FT:NaN}
function forecastProbability(seg,h,s,source='base'){const d=evaluate(seg,h,s);if(source==='base')return d.prob;if(s.mode!=='live')return NaN;if(source.endsWith('TF')){
 if(source==='bathyTF')d.bathyProb=researchEvaluate(seg,h,s,d).researchBathyStrict;
 return tfFields(d)[source]??NaN;
}if(source==='native')return d.native;if(source==='bathy')return researchEvaluate(seg,h,s,d).researchBathyStrict;return NaN}
root.RCT={tfFields,tfStatus,shiftTF,departure,varianceShare,loadResearch,researchStatus,researchEvaluate,representativeNormal,regression,forecastProbability,nextWindow,startHour,nwpsCoverage,get regional(){return lastRegional},get coverage(){return lastCoverage},evaluate,loadLive,liveStatus,reloadSnapshot,LIVE_KEY,loadGeometry,get geometrySource(){return geometrySource},FT,paths,segments,calc,clean,read,save,category,timeline,aggregate,readOverrides,saveOverrides,KEY,OV,zone,dateOf};
})(globalThis);
