// Automated prospective beach-point forecasts. No private observations.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const started=new Date();
const engine=await fs.readFile('rct-core.js','utf8');
const cache=new Map(),inputs=new Map(),errors=[];
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const realFetch=globalThis.fetch;
const capturedFetch=async (url,opts={})=>{
 const key=String(url);
 if(cache.has(key))return new Response(cache.get(key),{status:200});
 try{
  let body;
  if(key.startsWith('data/'))body=await fs.readFile(key.split('?')[0],'utf8');
  else{
   const res=await realFetch(key,{...opts,headers:{...opts.headers,'User-Agent':'RCT-MOB research forecast archive (github.com/RED112482/WFOMOB_RCT)'}});
   if(!res.ok)throw Error('HTTP '+res.status);
   body=await res.text();
  }
  JSON.parse(body);cache.set(key,body);
  inputs.set(key,{retrieved_at:new Date().toISOString(),sha256:hash(body),body:key.startsWith('data/')?undefined:JSON.parse(body)});
  return new Response(body,{status:200});
 }catch(e){errors.push({url:key,error:String(e.message)});throw e}
};
const storage=new Map();
const context=vm.createContext({console,fetch:capturedFetch,AbortSignal,Intl,Date,Math,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
vm.runInContext(engine,context);
const R=context.RCT,window=R.nextWindow(started.getTime()),state=R.clean({...window,mode:'live',autoStart:true,ep:0,moderate:25,high:50});
const beaches=[['Dauphin Island',30.248,-88.17],['Fort Morgan',30.229,-87.98],['Gulf Shores',30.249,-87.69],['Orange Beach',30.269,-87.59],['Perdido Key',30.296,-87.43],['Pensacola Beach',30.331,-87.14],['Navarre Beach',30.377,-86.86],['Fort Walton Beach',30.394,-86.61],['Okaloosa Island',30.394,-86.60],['Destin',30.384,-86.45]];
await Promise.all([R.loadGeometry(),R.loadLive(state.date,true)]);
let bathyStatus=null;try{bathyStatus=await R.loadResearch(true)}catch(e){errors.push({source:'BATHY',error:String(e.message)})}
const distance=(a,b)=>Math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*111195*Math.cos(a[0]*Math.PI/180));
const points=beaches.map(([name,lat,lon])=>{let best=null,d=Infinity;for(const s of R.segments){const x=distance([lat,lon],s.mid);if(x<d){best=s;d=x}}return {name,target:[lat,lon],segment:best,offset_m:d}});
const variants=['base','native','bathy','baseTF','nativeTF','bathyTF'];
const rows=[];
const timeline=R.timeline(state.date);
const availableAt=new Date();
for(const p of points){
 if(!p.segment||p.offset_m>5000)continue;
 for(const t of timeline){
  if(t.t<availableAt.getTime())continue; // never score retrospective hours
  const d=R.evaluate(p.segment,t.h,state),b=R.researchEvaluate(p.segment,t.h,state,d);
  const vals=Object.fromEntries(variants.map(k=>[k,R.forecastProbability(p.segment,t.h,state,k)]));
  const ep1={...state,ep:1};
  const alternate=Object.fromEntries(['base','bathy','baseTF','bathyTF'].map(k=>[k,R.forecastProbability(p.segment,t.h,ep1,k)]));
  rows.push({beach:p.name,valid:new Date(t.t).toISOString(),probabilities:vals,ep1:alternate,inputs:{hs:d.hs,dir:d.dir,period:d.period,tide:d.tide,departure:d.departure,relativeAngle:d.a,swell:d.totalSwellHs,wind:d.wind,windDir:d.windDir,baseSource:d.waveSource,nwpsRun:d.nwpsRun,ndfdUpdated:d.updated,bathyAngle:b.researchBathyAngle,bathyOffset:b.researchOffset},segment:p.segment.id});
 }
}
const coverage=Object.fromEntries(variants.map(k=>[k,rows.filter(x=>Number.isFinite(x.probabilities[k])).length]));
if(!rows.length||!Object.values(coverage).some(n=>n>0))throw Error('No prospective valid probabilities; refusing empty archive');
const finished=new Date();
const out={schema:1,kind:'automated_prospective_beach_forecast',source_commit:revision,started_at:started.toISOString(),available_at:finished.toISOString(),forecast_date:state.date,settings:state,geometry_source:R.geometrySource,geometry:R.paths,points,bathyStatus,liveStatus:R.liveStatus(state.date),tfStatus:R.tfStatus(),variants,coverage,errors,inputs:Object.fromEntries(inputs),rows:rows.filter(x=>Date.parse(x.valid)>=finished.getTime())};
const folder='archive/forecasts/'+finished.toISOString().slice(0,10);
await fs.mkdir(folder,{recursive:true});
const path=folder+'/'+finished.toISOString().replace(/[:.]/g,'-')+'.json';
await fs.writeFile(path,JSON.stringify(out));
console.log('Forecast archive',path,'rows',out.rows.length,'coverage',coverage,'geometry',out.geometry_source);
