// VC175: a fruit resting on a hanging fruit must not deadlock the hanging one (level 6: lemon on blueberry, last two fruits)
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const h=fs.readFileSync(root+'/tools/verify_engine_node.js','utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m);}else console.log('ok',m);};

const z=C.ZF;z.start(6,'classic');const G=z.G;
const A=G.hang.find(e=>e.ord===30),B=G.hang.find(e=>e.ord===24);
for(const e of G.hang.slice()){if(e!==A&&e!==B&&!e.bomb){if(e.hb){C.Matter.Composite.remove(G.engine.world,e.hb);e.hb=null;}G.hang.splice(G.hang.indexOf(e),1);G.remaining--;}}
G.total=G.remaining;
ok(z.release(A),'lemon released');z.advance(4);
const p=A.body.position;ok(Math.hypot(p.x-B.x,p.y-B.y)<G.r*1.02*1.9&&A.body.speed<0.05,'lemon rests on the hanging blueberry inside its spawn zone');
let n=0;while(B.state==='hang'&&n++<40){z.release(B);z.advance(0.5);}
ok(B.state==='fall'&&n<=6,'blueberry released after '+n+' tap(s)');z.advance(8);
ok(A.body.position.y>G.mouthY-G.r*2&&B.body.position.y>G.mouthY-G.r*3,'both fruits reached the channel');

process.exitCode=fail?1:0;console.log(fail?'FAILED':'ALL OK');
`);
