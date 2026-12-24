/* 3D dragons for 字龍蛋. Needs vendor/three.min.js, vendor/GLTFLoader.js and models/dragons.js.
   Dragon3D.show(spec, reaction)  draws the big dragon
   Dragon3D.react('yes'|'no')     plays a reaction
   Dragon3D.thumb(spec)           returns a small picture for the nest
   spec = {c: component, k: [main, dark, light], t: topper, stage: 0-3, prog, shiny} */
{
const T=window.THREE,INK='#2b1220',GOLD=['#ffc62e','#d8940f','#fff3bd'];
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
const SIZE=[1,.78,.92,1.02],WIDE=[3.7,4,4.7,5.4]; // world width that must fit on screen, per stage
T.ColorManagement.legacyMode=false;
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
const parse=s=>new Promise((ok,no)=>new T.GLTFLoader().parse(bytes(s),'',ok,no));
const std=(color,o={})=>new T.MeshStandardMaterial({color,roughness:.6,...o});
const ball=(c,x,y,z,sx,sy=sx,sz=sx,o)=>{const m=new T.Mesh(SPHERE,std(c,o));m.position.set(x,y,z);m.scale.set(sx,sy,sz);return m};
const cone=(c,x,y,z,r,h,rz=0)=>{const m=new T.Mesh(new T.ConeGeometry(r,h,14),std(c));m.position.set(x,y,z);m.rotation.z=rz;return m};
const box=(c,x,y,z,a,b,d)=>{const m=new T.Mesh(new T.BoxGeometry(a,b,d),std(c));m.position.set(x,y,z);return m};
const rod=(c,x,y,z,r,h,rz=0,rx=0)=>{const m=new T.Mesh(new T.CylinderGeometry(r,r,h,10),std(c));m.position.set(x,y,z);m.rotation.set(rx,0,rz);return m};
let SPHERE,R,scene,cam,stage,host,ro,rigs={},tex={},pics={},now=null,act=null,actT=0,yaw=0,drag=null,last=0;

/* ---------- Painted textures ---------- */
function canvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=4;return t}
const glyph=(g,c,x,y,s)=>{g.fillStyle=INK;g.textAlign='center';g.textBaseline='middle';g.font=`700 ${s}px "LXGW WenKai TC","BiauKai","Kaiti TC",serif`;g.fillText(c,x,y)};
// The models read their colours from columns 0-4 of a 32px palette: pupils, eyes, body, membrane, horns.
const skin=k=>tex['s'+k]??=(()=>{const t=canvas(32,32,g=>['#ffffff','#ffffff',k[0],k[2],'#fff0cf'].forEach((c,i)=>{g.fillStyle=c;g.fillRect(i,0,1,32)}));t.flipY=false;t.magFilter=t.minFilter=T.NearestFilter;t.generateMipmaps=false;return t})();
const eggSkin=(s,k)=>tex['e'+s.c+s.prog+k]??=canvas(1024,512,g=>{
  g.fillStyle=k[0];g.fillRect(0,0,1024,512);g.fillStyle=k[2];
  for(const [x,y,r] of[[395,130,26],[640,120,20],[350,300,24],[690,290,30],[620,430,20],[420,440,18],[90,200,30],[200,330,24],[860,180,28],[950,340,24],[240,120,18],[800,420,22]]){g.beginPath();g.ellipse(x,y,r,r*.9,0,0,7);g.fill()}
  glyph(g,s.c,512,300,190);
  const pts=[[400,196],[430,160],[462,196],[494,158],[528,198],[562,160],[594,194],[624,158],[656,190],[690,160]],from=[0,3,2,1,0][s.prog]??0,to=[0,6,7,9,10][s.prog]??0;
  if(to){g.strokeStyle=INK;g.lineWidth=9;g.lineJoin=g.lineCap='round';g.beginPath();pts.slice(from,to).forEach(p=>g.lineTo(...p));g.stroke()}
});
const shellSkin=(s,k)=>tex['h'+s.c+k]??=canvas(1024,512,g=>{g.fillStyle=k[2];g.fillRect(0,0,1024,512);g.fillStyle=k[0];for(const [x,y] of[[330,330],[700,300],[150,280],[880,360]]){g.beginPath();g.arc(x,y,30,0,7);g.fill()}glyph(g,s.c,512,235,230)});
const badge=s=>tex['b'+s.c]??=canvas(256,256,g=>{g.fillStyle='#fff6e2';g.fillRect(0,0,256,256);glyph(g,s.c,128,136,186)});

/* ---------- Parts ---------- */
const eggAt=a=>{const y=-Math.cos(a);return new T.Vector2(Math.max(1e-4,Math.sin(a)*(.98-.17*y)),1.32+1.32*y)};
function lathe(to,n){return new T.LatheGeometry(Array.from({length:n+1},(_,i)=>eggAt(to*i/n)),48,-Math.PI)}
function makeEgg(){
  const g=new T.Group(),e=new T.Mesh(lathe(Math.PI,40),std('#fff',{roughness:.35}));e.position.y=.22;g.add(e);g.userData.egg=e;
  const nest=new T.Group(),br=['#c98a4a','#8d5526','#e0a866'];
  for(let i=0;i<4;i++){const t=new T.Mesh(new T.TorusGeometry(1.12+i*.09,.17,8,30),std(br[i%3],{roughness:.9}));t.rotation.x=Math.PI/2;t.position.y=.12+i*.13;nest.add(t)}
  for(let i=0;i<46;i++){const a=i*2.4,r=1.3+(i%4)*.05,t=rod(br[i%3],Math.sin(a)*r,.14+(i%5)*.11,Math.cos(a)*r,.045,1.1);t.rotation.set(0,a,Math.PI/2+((i*7)%5-2)*.13);nest.add(t)}
  g.add(nest);return g;
}
function makeShell(){
  const geo=lathe(1.62,14),p=geo.attributes.position,n=15;
  for(let s=0;s<=48;s++){const i=s*n+n-1;p.setY(i,p.getY(i)+(s%6<3?s%6:6-s%6)*.12-.12)}
  geo.computeVertexNormals();
  return new T.Mesh(geo,std('#fff',{side:T.DoubleSide,roughness:.4}));
}
// Built with the origin on top of the head, about 0.5 units tall.
const TOPPER={
 bun:()=>[ball('#fff3dc',0,.1,0,.36,.24,.36),ball('#fff3dc',0,.32,0,.09,.1,.09),...[0,1,2,3,4,5].map(i=>{const a=i*Math.PI/3;return ball('#e6c08c',Math.sin(a)*.2,.27,Math.cos(a)*.2,.03,.07,.03)})],
 leaf:()=>{const a=ball('#8ed14f',-.2,.2,0,.26,.09,.15),b=ball('#5fae3a',.2,.24,0,.26,.09,.15);a.rotation.z=-.6;b.rotation.z=.7;return[a,b,rod('#4f8d31',0,.04,0,.035,.24)]},
 fin:()=>[-.22,0,.22].map((z,i)=>{const m=cone('#ffc24a',0,.16,z,.15,[.36,.52,.36][i]);m.scale.x=.4;return m}),
 drop:()=>[ball('#8fd6ff',0,.17,0,.2,.2,.2,{roughness:.1}),cone('#8fd6ff',0,.4,0,.165,.34)],
 hat:()=>[ball('#e8502e',0,.02,0,.42,.36,.42),rod('#e8502e',0,.02,.06,.56,.06),box('#ffe0b8',0,.2,0,.12,.38,.72)],
 cube:()=>[box('#ffd2dc',-.22,.16,0,.24,.34,.24),box('#ffd2dc',.22,.16,0,.24,.34,.24)],
 cross:()=>[rod('#ffe08a',0,.28,0,.06,.74,.72),rod('#ffe08a',0,.28,.1,.06,.74,-.72)],
 crown:()=>[rod('#ffc93c',0,.07,0,.33,.18),...[0,1,2,3,4,5].map(i=>{const a=i*Math.PI/3;return cone('#ffc93c',Math.sin(a)*.26,.27,Math.cos(a)*.26,.09,.28)}),ball('#db3f3a',0,.09,.33,.07)],
 spike:()=>[-.3,-.1,.1,.3].map((x,i)=>cone('#f7c873',x,.17,0,.11,[.36,.52,.52,.36][i],-x*1.3)),
 stone:()=>{const m=new T.Mesh(new T.TorusGeometry(.19,.1,10,24),std('#d8c9a3'));m.position.y=.24;const n=new T.Mesh(new T.TorusGeometry(.06,.07,8,16),std('#a8946a'));n.position.y=.24;return[m,n]}
};
async function makeRig(src,chestY){
  const g=await parse(src),root=g.scene,ray=new T.Raycaster(),bones={};let mesh;
  root.traverse(o=>{if(o.isSkinnedMesh)mesh=o;if(o.isBone)bones[o.name.replace(/[^A-Za-z0-9]/g,'')]=o});
  mesh.frustumCulled=false;mesh.material=std('#fff',{roughness:.55,side:T.DoubleSide});
  const mixer=new T.AnimationMixer(root),clips=Object.fromEntries(g.animations.map(a=>[a.name,mixer.clipAction(a)]));
  clips.Flying_Idle.play();mixer.update(.01);root.updateMatrixWorld(true);
  const hit=(o,d)=>{ray.set(new T.Vector3(...o),new T.Vector3(...d));return ray.intersectObject(mesh)[0]};
  // Find the chest and crown by probing the surface, then pin things to those bones.
  const chest=hit([0,chestY,5],[0,0,-1]),top=hit([0,6,.12],[0,-1,0]);
  const tag=new T.Group(),rim=rod('#ffc93c',0,0,0,.29,.1,0,Math.PI/2),face=new T.Mesh(new T.CircleGeometry(.245,32),new T.MeshBasicMaterial());
  face.position.z=.056;tag.add(rim,face);tag.position.copy(chest?chest.point:new T.Vector3(0,1.8,.4));tag.position.z+=.03;if(chestY>1.6){tag.position.y-=.2;tag.position.z-=.1;tag.scale.setScalar(.85)}tag.rotation.x=-.12;
  const hat=new T.Group();hat.position.copy(top?top.point:new T.Vector3(0,3,0));hat.position.y-=.05;
  const eyes=new T.Group();
  for(const x of[-1,1])eyes.add(ball(INK,x*.37,2.32,.455,.105,.135,.09,{roughness:.2}),ball('#fff',x*.37-.035,2.375,.54,.035,.035,.02,{emissive:'#fff',emissiveIntensity:.6}));
  root.add(tag,hat,eyes);root.updateMatrixWorld(true);bones.Torso.attach(tag);bones.Head.attach(hat);bones.Head.attach(eyes);
  const rest=Object.fromEntries(['Head','Wing1L','Wing1R'].map(b=>[b,bones[b].scale.clone()]));
  const holder=new T.Group();holder.add(root);
  return{holder,root,mesh,mixer,clips,bones,rest,tag,face,hat};
}

/* ---------- Dressing a model for one dragon ---------- */
function dress(s){
  const k=s.shiny?GOLD:s.k;
  for(const c of[...stage.children])stage.remove(c);
  if(!s.stage){const e=rigs.egg;e.userData.egg.material.map=eggSkin(s,k);e.userData.egg.material.needsUpdate=true;stage.add(e);return}
  const r=rigs[s.stage===3?'adult':'young'],baby=s.stage===1,m=r.mesh.material;
  m.map=skin(k);m.metalness=s.shiny?.25:0;m.roughness=s.shiny?.28:.55;m.needsUpdate=true;
  r.face.material.map=badge(s);r.face.material.needsUpdate=true;r.tag.visible=!baby;
  r.hat.clear();r.hat.add(...TOPPER[s.t]());
  r.root.position.y=baby?-.42:s.stage===2?-.7:.05;r.root.position.z=baby?-.12:0;r.baby=baby;
  stage.add(r.holder);
  if(baby){const h=rigs.shell;h.material.map=shellSkin(s,k);h.material.needsUpdate=true;stage.add(h)}
}
function pose(s,dt){
  if(!s.stage)return;
  const r=rigs[s.stage===3?'adult':'young'];
  r.mixer.update(dt);
  // Hatchlings: big head, tiny wings. Set from the rest size, since the mixer skips unchanged values.
  for(const [b,f] of[['Head',1.22],['Wing1L',.5],['Wing1R',.5]])r.bones[b].scale.copy(r.rest[b]).multiplyScalar(r.baby?f:1);
}
function clip(name){
  if(!now?.stage||still)return;
  const r=rigs[now.stage===3?'adult':'young'],a=r.clips[name],idle=r.clips.Flying_Idle;
  for(const c of Object.values(r.clips))if(c!==idle)c.stop();
  a.reset().setLoop(T.LoopRepeat,name==='Fast_Flying'?2:1);a.clampWhenFinished=false;a.fadeIn(.12).play();idle.setEffectiveWeight(.05);
  r.mixer.addEventListener('finished',function f(){r.mixer.removeEventListener('finished',f);idle.reset().setEffectiveWeight(1).fadeIn(.2).play()});
}
function frame(w,h){
  // Ground sits 9% above the bottom edge, whatever the shape of the scene.
  const H=Math.max(4.1,WIDE[now?.stage??0]/(w/h)),d=H/2/Math.tan(cam.fov*Math.PI/360);
  cam.aspect=w/h;cam.position.set(0,H*.41+.5,d);cam.lookAt(0,H*.41,0);cam.updateProjectionMatrix();
}
function fit(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;R.setPixelRatio(Math.min(devicePixelRatio,2));R.setSize(w,h,false);frame(w,h);if(now)paint(performance.now(),0)}
function draw(t){
  requestAnimationFrame(draw);
  const dt=Math.min(.05,(t-last)/1000||0);last=t;
  if(now&&!document.hidden)paint(t,dt);
}
function paint(t,dt){
  pose(now,still?0:dt);
  if(!drag)yaw*=.94;
  let y=0,rz=0,sc=SIZE[now.stage];
  if(act&&!still){
    const p=(t-actT)/(act==='grow'?900:600);
    if(p>=1)act=null;
    else if(act==='yes'){y=Math.sin(p*Math.PI)*.35;if(!now.stage)rz=Math.sin(p*12)*.08}
    else if(act==='no')rz=Math.sin(p*14)*.07*(1-p);
    else{const q=p-1;sc*=Math.max(.05,1+2.7*q**3+1.7*q**2)}
  }
  const bob=now.stage>1&&!still?Math.sin(t/900)*.05:0;
  stage.position.y=y+bob;stage.rotation.set(0,yaw+(still?0:Math.sin(t/2600)*.16),rz);stage.scale.setScalar(sc);
  const sh=scene.userData.shadow;sh.scale.setScalar([1.75,1.1,1.05,1.3][now.stage]*(1-y*.4));
  R.render(scene,cam);
}
function thumb(s){
  const key=[s.c,s.stage,s.stage?'':s.prog,s.shiny,s.k].join();
  if(pics[key])return pics[key];
  const keep=now,sh=scene.userData.shadow;
  dress(s);if(s.stage)pose(s,0);
  stage.position.y=0;stage.rotation.set(0,s.stage?.25:0,0);stage.scale.setScalar([1.35,1.05,1.1,.95][s.stage]);sh.visible=false;
  R.setPixelRatio(1);R.setSize(220,220,false);
  cam.aspect=1;cam.position.set(0,2.2,9.2);cam.lookAt(0,1.75,0);cam.updateProjectionMatrix();
  R.render(scene,cam);pics[key]=R.domElement.toDataURL();
  sh.visible=true;if(keep)dress(keep);fit();
  return pics[key];
}
async function start(el){
  host=el;SPHERE=new T.SphereGeometry(1,24,16);
  R=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  R.outputEncoding=T.sRGBEncoding;R.setClearColor(0,0);
  scene=new T.Scene();cam=new T.PerspectiveCamera(26,1,.1,100);stage=new T.Group();
  scene.add(stage,new T.HemisphereLight('#fff4dc','#b0506a',.95));
  const sun=new T.DirectionalLight('#fff0d0',.95);sun.position.set(-4,6,6);
  const rim=new T.DirectionalLight('#ff9a6b',.7);rim.position.set(5,3,-4);scene.add(sun,rim);
  const sh=new T.Mesh(new T.CircleGeometry(1,40),new T.MeshBasicMaterial({color:'#35142a',transparent:true,opacity:.45,depthWrite:false}));
  sh.rotation.x=-Math.PI/2;sh.position.y=.005;scene.add(sh);scene.userData.shadow=sh;
  rigs.egg=makeEgg();rigs.shell=makeShell();
  [rigs.young,rigs.adult]=await Promise.all([makeRig(DRAGON_MODELS.young,1.75),makeRig(DRAGON_MODELS.adult,1.42)]);
  const c=R.domElement;c.id='gl';c.setAttribute('aria-hidden','true');host.append(c);fit();
  ro=new ResizeObserver(fit);ro.observe(host);
  // Drag to turn the dragon, tap to say hello.
  c.addEventListener('pointerdown',e=>{drag={x:e.clientX,yaw,far:0};c.setPointerCapture(e.pointerId)});
  c.addEventListener('pointermove',e=>{if(drag){const d=e.clientX-drag.x;drag.far=Math.max(drag.far,Math.abs(d));yaw=drag.yaw+d*.012}});
  const up=()=>{if(drag&&drag.far<6)api.react('yes');drag=null;yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw))};
  c.addEventListener('pointerup',up);c.addEventListener('pointercancel',()=>drag=null);
  requestAnimationFrame(draw);
}
const api={
  start,thumb,
  show(s,a){now={...s};dress(now);fit();if(a)api.react(a)},
  react(a){act=a;actT=performance.now();clip({yes:'Yes',no:'No',grow:'Fast_Flying'}[a])},
  repaint(){for(const t of Object.values(tex))t.dispose();tex={};pics={};if(now){dress(now);fit()}}
};
window.Dragon3D=api;
}
