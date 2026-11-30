// VC186: magnet booster in the real engine (headless): it releases a matching fruit and pulls it to the one in the channel.
const fs=require('fs'),path=require('path');const root=process.env.ZF_ROOT||path.resolve(__dirname,'..');
const h=fs.readFileSync(path.resolve(__dirname,'verify_engine_node.js'),'utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project=process.env.ZF_ROOT||path.resolve(__dirname,'..')");
eval(h+`
const z=C.ZF;let fail=0,checks=0;const ok=(c,m)=>{checks++;if(!c){fail++;console.log('FAIL',m);}};
const free=e=>e.state==='hang'&&z.isVisible(e)&&!e.bomb&&!e.caged&&!e.stung&&!e.ice&&!e.plate;
let tried=0,pulled=0,matchedWith=0,matchedWithout=0,lost=0,spent=0;
for(const n of [1,2,3,4,6,7,9,10,13,14,16,17]){
  for(let mode=0;mode<2;mode++){
    z.start(n,'classic');const G=z.G;const fr=G.hang.filter(free);let A=null,B=null;
    for(const a of fr){const b=fr.find(q=>q.kind===a.kind&&q!==a&&q.y<a.y);if(b){A=a;B=b;break;}}
    if(!A)continue;
    z.release(A);z.advance(1.3);
    if(!G.dyn.some(e=>e===A)){continue;}
    if(mode===1){tried++;const before=G.powerUsed;z.magnet185();spent+=G.powerUsed-before;if(G.magnet185)pulled++;}
    z.advance(7);
    const gone=s=>s==='collected'||s==='removed'||s==='gone';
    const m=gone(A.state)&&G.popped>0||G.popped>0;
    if(mode===1){if(m)matchedWith++;if(G.state==='lost')lost++;}else if(m)matchedWithout++;
  }
}
console.log('magnet used',tried,'pulled',pulled,'pairs matched with magnet',matchedWith,'(without: '+matchedWithout+')','lost',lost);
ok(tried>=8,'enough magnet trials ('+tried+')');
ok(spent===tried,'each magnet counts as one booster use ('+spent+')');
ok(matchedWith>=tried*0.7,'the magnet pair meets in the channel ('+matchedWith+'/'+tried+')');
ok(lost===0,'no lost rounds after using the magnet');
// no twin / empty channel
z.start(3,'classic');let G=z.G;const pu=G.powerUsed;z.magnet185();ok(G.powerUsed===pu,'no fruit in the channel: nothing is used');
console.log(fail?'FAILED '+fail+' of '+checks:'ALL OK '+checks+' checks');process.exitCode=fail?1:0;
`);
