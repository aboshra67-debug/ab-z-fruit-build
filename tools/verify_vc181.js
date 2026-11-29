// VC181: wooden divider on early levels. (1) divider levels list, (2) cross-half pairs (one fruit each side of the divider) still match, (3) nothing hangs under/against the bar, (4) no lost rounds.
const fs=require('fs'),path=require('path');const root=process.env.ZF_ROOT||path.resolve(__dirname,'..');
const h=fs.readFileSync(path.resolve(__dirname,'verify_engine_node.js'),'utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
const z=C.ZF;let fail=0,checks=0;const ok=(c,m)=>{checks++;if(!c){fail++;console.log('FAIL',m);}};
const free=e=>e.state==='hang'&&z.isVisible(e)&&!e.bomb&&!e.caged&&!e.stung&&!e.ice&&!e.plate;
const divs=[];for(let n=1;n<=300;n++){z.start(n,'classic');if(z.G.divider)divs.push(n);}
ok(divs.slice(0,14).join()==='8,12,15,19,23,26,30,34,37,41,45,50,55,60','early divider levels ('+divs.slice(0,14)+')');
ok(divs.length===62,'62 divider levels in 300 ('+divs.length+')');
let pairs=0,matched=0,lost=0,tight=0;
for(const n of divs.filter(n=>n<=100)){
  for(let trial=0;trial<2;trial++){
    z.start(n,'classic');const G=z.G,dv=G.divider;
    for(const e of G.hang){if(!e.bomb&&z.isVisible(e)&&Math.abs(e.x-dv.x)<dv.w/2+G.r*1.2&&e.y<dv.bottom+G.r)tight++;}
    const fr=G.hang.filter(free);let A=null,B=null;
    for(const a of fr){if(a.x>=dv.x)continue;const b=fr.find(q=>q.kind===a.kind&&q.x>dv.x&&q!==a);if(b&&(!A||a.y>A.y)){A=a;B=b;}}
    if(!A){continue;}
    pairs++;z.release(A);z.advance(1.2);z.release(B);z.advance(14);
    const done=s=>s==='collected'||s==='removed'||s==='gone';
    if(G.state==='lost')lost++;
    if(done(A.state)&&done(B.state)||G.popped>0)matched++;
  }
}
console.log('cross-half pairs',pairs,'matched',matched,'lost',lost,'fruit too close to the bar',tight);
ok(tight===0,'no hanging fruit within a radius of the bar');
ok(lost===0,'no lost rounds');
ok(pairs>=20&&matched>=pairs*0.6,'cross-half pairs match ('+matched+'/'+pairs+')');
console.log(fail?'FAILED '+fail+' of '+checks:'ALL OK '+checks+' checks');process.exitCode=fail?1:0;
`);
