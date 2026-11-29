// VC178: match motion timing + wider early mouth
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const h=fs.readFileSync(root+'/tools/verify_engine_node.js','utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m);}else console.log('ok',m);};
const z=C.ZF;
z.start(1,'classic');let G=z.G;const w1=G.cw;z.start(15,'classic');const w15=z.G.cw;z.start(60,'classic');const w60=z.G.cw;
ok(w1>w15&&w15===w60,'mouth: level1 '+w1+'px wider than level15 '+w15+'px == level60 '+w60+'px (original 1.2x)');
z.start(1,'classic');G=z.G;const rem=G.remaining;const x=(G.chL+G.chR)/2,y=G.floorY-G.r*1.2;
G.collecting=[{items:[{kind:2,x:x,y:y-G.r*1.1,angle:0},{kind:2,x:x,y:y+G.r*.3,angle:0}],t:0,dur:.73}];
z.advance(.5);ok(G.collecting.length===1&&G.remaining===rem,'pair still animating at 0.5s');
z.advance(.3);ok(G.collecting.length===0&&G.remaining===rem-2,'pair counted after 0.73s');
ok(G.basketBounce>0&&G.basketBounce<=.18,'basket pulse running ('+G.basketBounce.toFixed(2)+')');
console.log(fail?'FAILED':'ALL OK');process.exitCode=fail?1:0;
`);
