// VC177: two fruits bridging the channel mouth must get unstuck (counts fruits still at rest above the mouth after ADV seconds)
const fs=require('fs');const path=require('path');const root=process.env.ZF_ROOT||path.resolve(__dirname,'..');
const h=fs.readFileSync(path.resolve(__dirname,'verify_engine_node.js'),'utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
const z=C.ZF;let stuck=0,tot=0;const rows=[];
for(const lvl of [1,6,27,50,100,200]){
 for(let dx=-0.6;dx<=0.61;dx+=0.1){
  z.start(lvl,'classic');const G=z.G;
  const fr=G.hang.filter(e=>z.isVisible(e)&&!e.bomb).slice(0,2);
  for(const e of G.hang.slice()) if(!fr.includes(e)&&e.hb){C.Matter.Composite.remove(G.engine.world,e.hb);e.hb=null;}
  const A=fr[0],B=fr[1];const cx=(G.chL+G.chR)/2, y=G.mouthY-G.r*3.2;
  for(const [e,sx] of [[A,-1],[B,1]]){e.x=cx+sx*(G.r*1.05+dx*G.r);e.y=y;if(e.hb){C.Matter.Body.setPosition(e.hb,{x:e.x,y:e.y});}}
  z.release(A);z.release(B);z.advance(Number(process.env.ADV||3));
  const out=G.dyn.filter(e=>e.body.position.y<G.mouthY-G.r*.4&&e.body.speed<.05);
  tot++;if(out.length>=1){stuck++;rows.push(lvl+':'+dx.toFixed(1)+' '+out.map(e=>Math.round(e.body.position.x)+','+Math.round(e.body.position.y)).join(' ')+' mouth '+Math.round(G.mouthY)+' ch '+Math.round(G.chL)+'-'+Math.round(G.chR));}
 }}
console.log('stuck',stuck,'/',tot);console.log(rows.slice(0,8).join('\\n'));
if(stuck>4){console.log('FAIL too many jams');process.exitCode=1}else console.log('ALL OK');
`);
//if(stuck>4){console.log('FAIL too many jams');process.exitCode=1}else console.log('ALL OK');
