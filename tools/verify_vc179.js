// VC179: (1) deadlock fix still works with the new layout (a fruit resting on a hanging fruit must not block it)
//        (2) every level keeps the area above the mouth clear of hanging fruit
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const h=fs.readFileSync(root+'/tools/verify_engine_node.js','utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m);}else console.log('ok',m);};
const z=C.ZF;
for(const n of [6,21,33,60,100]){
 z.start(n,'classic');const G=z.G;
 const vis=G.hang.filter(e=>z.isVisible(e)&&!e.bomb&&!e.caged&&!e.stung&&!e.ice&&!e.plate).sort((a,b)=>b.y-a.y);
 const B=vis[0],A=vis.find(e=>e!==B&&Math.abs(e.x-B.x)>G.r*3);
 if(!A||!B){ok(false,'level '+n+' found two fruits');continue;}
 for(const e of G.hang.slice()){if(e!==A&&e!==B&&!e.bomb){if(e.hb){C.Matter.Composite.remove(G.engine.world,e.hb);e.hb=null;}G.hang.splice(G.hang.indexOf(e),1);G.remaining--;}}
 G.total=G.remaining;
 A.x=B.x;A.y=B.y-G.r*2.1;if(A.hb)C.Matter.Body.setPosition(A.hb,{x:A.x,y:A.y});
 ok(z.release(A),'level '+n+': upper fruit released');z.advance(4);
 const p=A.body&&A.body.position;
 let taps=0,rel=false;for(;taps<8&&!rel;taps++){rel=z.release(B)&&B.state==='fall';z.advance(.5);}
 z.advance(5);
 ok(B.state==='fall'||B.state==='collected'||B.state==='removed','level '+n+': lower fruit released after '+taps+' tap(s)');
}
let worst=1e9;for(let n=1;n<=300;n++){z.start(n,'classic');const G=z.G;const m=Math.max(...G.hang.filter(e=>!e.bomb&&z.isVisible(e)).map(e=>e.y));worst=Math.min(worst,(G.mouthY-m)/G.r);}
ok(worst>=8,'lowest visible hanging fruit is >= 8 radii above the mouth on all 300 levels (min '+worst.toFixed(2)+')');
console.log(fail?'FAILED':'ALL OK');process.exitCode=fail?1:0;
`);
