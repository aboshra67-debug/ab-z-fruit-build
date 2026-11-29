// VC176: pair-drop test over many levels. For each level, take up to 3 visible same-kind pairs, drop A then B,
// and check they reach the channel and pop. Compare trees with ZF_ROOT. args: from to
const fs=require('fs'),path=require('path');const root=process.env.ZF_ROOT||path.resolve(__dirname,'..');
const h=fs.readFileSync(path.resolve(__dirname,'verify_engine_node.js'),'utf8').split('let solver=')[0].replace("const project=path.resolve(__dirname,'..')","const project='"+root+"'");
eval(h+`
const a=Number(process.argv[2]||1),b=Number(process.argv[3]||300);const z=C.ZF;let tot=0,okc=0,lostc=0;const bad=[];let tsum=0,tn=0;
const free=e=>e.state==='hang'&&z.isVisible(e)&&!e.bomb&&!e.caged&&!e.stung&&!e.ice&&!e.plate;
for(let n=a;n<=b;n++){
 for(let trial=0;trial<3;trial++){
  z.start(n,'classic');const G=z.G;
  const fr=G.hang.filter(free).sort((p,q)=>q.y-p.y); // lowest first: least blocked
  const used=new Set();let pairs=[];
  for(const f of fr){if(used.has(f))continue;const m=fr.find(g=>g!==f&&!used.has(g)&&g.kind===f.kind);if(m){used.add(f);used.add(m);pairs.push([f,m]);}}
  const pr=pairs[trial];if(!pr)continue;tot++;
  const rem0=G.remaining;let t=0;z.release(pr[0]);z.advance(1.5);z.release(pr[1]);
  for(;t<12&&G.state==='play'&&G.remaining===rem0;t+=.25)z.advance(.25);
  if(G.state==='lost'){lostc++;bad.push(n+'.'+trial+':lost');}
  else if(G.remaining<=rem0-2){okc++;tsum+=t;tn++;}
  else bad.push(n+'.'+trial+':nomatch');
 }
}
console.log(JSON.stringify({pairs:tot,matched:okc,lost:lostc,avgMatchWait:+(tsum/Math.max(1,tn)).toFixed(2)}),bad.slice(0,40).join(' '));
`);
