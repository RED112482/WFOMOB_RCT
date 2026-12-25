/* RCT shared simulation engine — experimental only. */
(function(root){
'use strict';
const FT=3.280839895,paths=[
['Dauphin Island',[[30.237,-88.315],[30.242,-88.270],[30.243,-88.225],[30.245,-88.176],[30.242,-88.124],[30.248,-88.090]]],
['Fort Morgan / Gulf Shores',[[30.225,-88.016],[30.226,-87.980],[30.229,-87.935],[30.234,-87.890],[30.239,-87.840],[30.244,-87.790],[30.246,-87.740],[30.249,-87.690],[30.254,-87.640],[30.261,-87.590],[30.267,-87.555]]],
['Orange Beach / Perdido Key',[[30.268,-87.546],[30.273,-87.510],[30.281,-87.460],[30.286,-87.420],[30.296,-87.365],[30.303,-87.320]]],
['Pensacola Beach / Navarre / Okaloosa Island',[[30.317,-87.300],[30.320,-87.260],[30.326,-87.210],[30.331,-87.155],[30.337,-87.100],[30.344,-87.040],[30.351,-86.980],[30.359,-86.920],[30.365,-86.860],[30.372,-86.800],[30.379,-86.740],[30.387,-86.675],[30.391,-86.610],[30.391,-86.565],[30.387,-86.520]]],
['Destin',[[30.385,-86.507],[30.383,-86.485],[30.381,-86.455],[30.378,-86.425],[30.377,-86.400]]]],logistic=z=>100/(1+Math.exp(-z)),rel=(d,n)=>((d-n+540)%360)-180;
const dist=(a,b)=>{const r=Math.PI/180,dlat=(b[0]-a[0])*r,dlon=(b[1]-a[1])*r,v=Math.sin(dlat/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dlon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(v),Math.sqrt(Math.max(0,1-v)))};
const segments=[];for(const [name,pts] of paths)for(let j=1;j<pts.length;j++){const a=pts[j-1],b=pts[j],n=Math.max(1,Math.ceil(dist(a,b)*FT/1000));for(let k=0;k<n;k++){const p=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],q=p(k/n),r=p((k+1)/n),mid=p((k+.5)/n),bearing=Math.atan2((r[1]-q[1])*Math.cos(mid[0]*Math.PI/180),r[0]-q[0])*180/Math.PI;segments.push({id:segments.length,name,q,r,mid,normal:(bearing+450)%360,length:dist(q,r)*FT,region:mid[1]<-87.518?'AL':'FL'})}}
function calc(s,h,ep=0){const x=(s.mid[1]+88.315)/1.915;const hs=.78+.47*Math.sin(h/18+x*5)+.15*Math.cos(x*10-h/30),period=7+2*Math.sin(h/29+x*3),dir=180+47*Math.sin(h/31+x*2),tide=.26*Math.sin(h/4.1+x*.8),wind=12+8*Math.sin(h/22+x*4),windDir=(145+h*1.2+x*45)%360,a=rel(dir,s.normal),rad=a*Math.PI/180,z=1.05+3.51*Math.log(hs)-.027*Math.abs(a)-1.70*tide;return {hs:hs*FT,period,dir,tide:tide*FT,wind,windDir,a,lo:logistic(z),hi:logistic(z+.42),prob:logistic(z+.42*Number(ep)),energy:hs*hs*period*FT*FT,along:hs*hs*Math.sin(rad)*Math.cos(rad)*FT*FT};}
const zone='America/Chicago',fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}),parts=t=>Object.fromEntries(fmt.formatToParts(new Date(t)).map(p=>[p.type,p.value])),dateOf=t=>{const p=parts(t);return p.year+'-'+p.month+'-'+p.day};
function plusDate(date,n){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function boundary(date){const target=Date.parse(date+'T06:00:00Z');for(let t=target;t<=target+8*3600000;t+=3600000){const p=parts(t);if(dateOf(t)===date&&p.hour==='06')return t}throw Error('Invalid forecast date')}
function timeline(date){const start=boundary(date),end=boundary(plusDate(date,6)),out=[];for(let t=start;t<end;t+=3600000){const p=parts(t),hour=Number(p.hour),local=dateOf(t),day=Math.round((Date.parse(local+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000)-(hour<6?1:0),period=hour<6?3:hour<12?0:hour<18?1:2;out.push({t,h:out.length,slot:day*4+period})}return out}
const KEY='RCT_shared_sim_v1',OV='RCT_graphic_overrides_v1';
function clean(s={}){const m=Math.max(1,Math.min(99,Number(s.moderate)||25)),h=Math.max(m+1,Math.min(100,Number(s.high)||50));let date=String(s.date||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)date=dateOf(Date.now());return {date,moderate:m,high:h,ep:Number(s.ep)===1?1:0,hour:Math.max(0,Math.floor(Number(s.hour)||0))}}
function read(){try{return clean(JSON.parse(root.localStorage.getItem(KEY)||'{}'))}catch(e){return clean()}}
function save(s){const v=clean(s);try{root.localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}return v}
function category(p,s){return p<s.moderate?'Low':p<s.high?'Moderate':'High'}
function aggregate(s){const out={};for(const r of ['AL','FL'])for(let i=0;i<24;i++)out[r+'_'+i]=null;for(const h of timeline(s.date)){for(const seg of segments){const k=seg.region+'_'+h.slot,p=calc(seg,h.h,s.ep).prob;out[k]=out[k]===null?p:Math.max(out[k],p)}}return out}
function readOverrides(date){try{const a=JSON.parse(root.localStorage.getItem(OV)||'{}');return a[date]||{}}catch(e){return {}}}
function saveOverrides(date,values){try{const a=JSON.parse(root.localStorage.getItem(OV)||'{}');a[date]=values;root.localStorage.setItem(OV,JSON.stringify(a))}catch(e){}}
root.RCT={FT,paths,segments,calc,clean,read,save,category,timeline,aggregate,readOverrides,saveOverrides,KEY,OV,zone,dateOf};
})(globalThis);
