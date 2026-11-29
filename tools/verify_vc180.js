// VC180: online room settings reach the game: fruit count override, action event selection, same seed = same board, no crash while time runs.
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const h=fs.readFileSync(root+'/tools/verify_engine_node.js','utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
const z=C.ZF;let fail=0,checks=0;const ok=(c,m)=>{checks++;if(!c){fail++;console.log('FAIL',m);}};
C.window.ZF_ONLINE172={tick:()=>{},gameEnded:r=>{C.__ended=r;},gameClosed:()=>{},price:()=>0,useTool:()=>{}};
const sig=()=>JSON.stringify(z.G.hang.map(e=>[e.id,e.kind,Math.round(e.x),Math.round(e.y)]));
// 1) fruit count override on every style/level/count
for(const [st,lvl] of [['race',10],['race',60],['race',150],['action',21],['action',60],['speed',51],['speed',100],['speed',200]]){
  const base=(z.onlinePrepare(lvl,99,60000,st),z.G.total);
  for(const cnt of [20,30,50,80,120]){
    if(st==='speed'&&cnt<50)continue;
    z.onlinePrepare(lvl,99,60000,st,{count:cnt});const G=z.G,vis=G.hang.filter(e=>!e.bomb).length;
    ok(G.total===cnt,st+' L'+lvl+' count '+cnt+': total is '+G.total);
    ok(G.cfg.types<=cnt/2,st+' L'+lvl+' count '+cnt+': types '+G.cfg.types+' <= pairs');
    ok(vis>=Math.min(cnt,12),st+' L'+lvl+' count '+cnt+': '+vis+' hanging fruit built');
    const a=sig();z.onlinePrepare(lvl,99,60000,st,{count:cnt});ok(sig()===a,st+' L'+lvl+' count '+cnt+': same seed same board');
    z.onlineGo();z.advance(3);const G2=z.G;if(!(G2.state==='play'||G.state==='lost'||G.state==='won'))console.log('state',G2.state);ok(G2.state==='play'||G2.state==='lost'||G2.state==='won',st+' L'+lvl+' count '+cnt+': runs 3s');
  }
  z.onlinePrepare(lvl,99,60000,st,{count:0});ok(z.G.total===base,st+' L'+lvl+': count 0 = automatic ('+z.G.total+' vs '+base+')');
}
// 2) odd or out-of-range counts are normalised
z.onlinePrepare(60,5,60000,'race',{count:41});ok(z.G.total===40,'odd count rounds down to even ('+z.G.total+')');
z.onlinePrepare(60,5,60000,'race',{count:5000});ok(z.G.total!==5000,'out of range count ignored');
z.onlinePrepare(60,5,60000,'race',{count:'abc'});ok(z.G.total>0,'garbage count ignored');
// 3) action events
for(const evs of [['wind'],['monkey','bee'],['falcon'],['spider','vortex'],['monkey','falcon','bee','wind','spider','vortex']]){
  z.onlinePrepare(60,7,300000,'action',{count:60,events:evs});const G=z.G,seq=G.cfg.action143.sequence;
  ok(JSON.stringify(seq)===JSON.stringify(evs),'events '+evs+' -> sequence '+seq);
  ok(G.cfg.bee===(evs.includes('bee')?1:0)&&G.cfg.bird===(evs.includes('falcon')?1:0),'bee/falcon flags follow the selection for '+evs);
  z.onlineGo();let err=null;try{z.advance(45);}catch(e){err=e;}ok(!err,'45s with events '+evs+(err?' ERR '+err.message:''));
}
z.onlinePrepare(60,7,300000,'action',{events:['zzz']});ok(z.G.cfg.action143.sequence.length===6,'unknown events fall back to all six');
z.onlinePrepare(60,7,300000,'action',{});ok(z.G.cfg.action143.sequence.length===6,'no selection = all six');
// 4) classic play untouched afterwards
z.menu();z.start(60,'classic');const c1=sig();z.menu();z.start(60,'classic');ok(sig()===c1&&z.G.total>0,'classic L60 unchanged after online (total '+z.G.total+')');
console.log(fail?'FAILED '+fail+' of '+checks:'ALL OK '+checks+' checks');process.exitCode=fail?1:0;
`);
