/* 3D dragons for 字龍蛋. Needs vendor/three.min.js, vendor/GLTFLoader.js, models/dragons.js and models/light.js.
   Dragon3D.show(spec, reaction)  draws the big dragon
   Dragon3D.react('yes'|'no')     plays a reaction
   Dragon3D.transform(from, to, chars, done)  hatches or evolves with effects; done() runs at the burst
   Dragon3D.fruit(kind, done, help, thrown) puts a fruit in the scene to toss; done(true) if the dragon catches it, done(false) if it misses; help = misses so far, each lets it reach further; thrown() runs as it leaves the hand
   Dragon3D.toss()                throws it to the middle, without dragging
   Dragon3D.thumb(spec)           returns a small picture for the nest
   spec = {c: component, k: [main, dark, light], t: topper, stage: 0-3, prog, shiny} */
{
const KAI='"ZiLong Kai","BiauKai","DFKai-SB","Kaiti TC",serif';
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
let SPHERE,R,scene,cam,stage,host,ro,rigs={},tex={},pics={},now=null,act=null,actT=0,yaw=0,drag=null,last=0,fx=[],fxg,morph=null,jolt=0,sharp=2,pace=16,seen=0,fruit=null,happyTo=0,ateAt=-1e9,room=0,romp={x:0,y:0,turn:0,tilt:0,twirl:0};

/* ---------- Painted textures ---------- */
function canvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=4;return t}
const glyph=(g,c,x,y,s)=>{g.fillStyle=INK;g.textAlign='center';g.textBaseline='middle';g.font=`${s}px ${KAI}`;g.fillText(c,x,y);g.lineJoin='round';g.strokeStyle=INK;g.lineWidth=s*.022;g.strokeText(c,x,y)};
// The models read their colours from columns 0-4 of a 32px palette: pupils, eyes, body, membrane, horns.
const skin=k=>tex['s'+k]??=(()=>{const t=canvas(32,32,g=>['#ffffff','#ffffff',k[0],k[2],'#fff0cf'].forEach((c,i)=>{g.fillStyle=c;g.fillRect(i,0,1,32)}));t.flipY=false;t.magFilter=t.minFilter=T.NearestFilter;t.generateMipmaps=false;return t})();
/* ---------- Scales ---------- */
// Height (0-1) of overlapping, staggered scales. One scale is 1 wide and shows 1 row; its tip points towards +y.
function scaleAt(x,y){
  const top=Math.floor(y)-1,at=row=>{const q=x+(row&1)*.5,u=q-Math.floor(q)-.5,v=y-row;return{u,v,edge:1+Math.cos(u*Math.PI)**.75-v}};
  let a=at(top);if(a.edge<=0)a=at(top+1);
  const e=Math.min(1,a.edge/.3);
  return e*(2-e)*(.45+.4*a.v/2+.15*Math.cos(a.u*Math.PI));
}
// Tile of 8 x 10 scales: red = height, green and blue = slope, so the shader needs one read per side.
const scales=()=>FX.scales??=(()=>{
  const n=256,h=new Float32Array(n*n),d=new Uint8Array(n*n*4),b=v=>Math.max(0,Math.min(255,Math.round(127.5+v*6*127.5)));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)h[y*n+x]=scaleAt(x/n*8,y/n*10);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const w=(i,j)=>h[(j+n)%n*n+(i+n)%n],i=(y*n+x)*4;d[i]=h[y*n+x]*255;d[i+1]=b((w(x+1,y)-w(x-1,y))/2);d[i+2]=b((w(x,y+1)-w(x,y-1))/2);d[i+3]=255}
  const t=new T.DataTexture(d,n,n);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
})();
/* Dragon skin: scales on the body, plates on the belly, rings on the horns, fine creases on the wings.
   The pattern is placed by each point's resting position, so it stays put on the skin while the dragon moves. */
function scaly(m){
  const u=m.userData.u={scales:{value:scales()},back:{value:new T.Color()}};
  m.extensions={derivatives:true};m.customProgramCacheKey=()=>'scaly';
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,u);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRest,vRestN;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRest=position;vRestN=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vRest,vRestN;uniform sampler2D scales;uniform vec3 back;
vec3 slope(vec4 c){return vec3(c.r,(c.gb-.5)*FINE);}`.replace('FINE',(2/6*256).toFixed(1)))
    .replace('#include <map_fragment>',`#include <map_fragment>
float part=floor(vUv.x*32.),hgt=1.;vec3 dH=vec3(0.),rn=normalize(vRestN);
if(part>1.5){
  float belly=step(2.5,part)*step(part,3.5)*step(abs(vRest.x),.5)*step(0.,vRest.z),wing=step(2.5,part)*step(part,3.5)*(1.-belly);
  if(part>3.5||belly>.5){
    float f=part>3.5?17.:9.,c=fract(vRest.y*f),e=smoothstep(0.,.22,c);
    hgt=e*(1.-.35*c);dH.y=(c<.22?1.:-.35)*f*(part>3.5?.006:.012);
    diffuseColor.rgb*=mix(.74,1.04,hgt);
  }else{
    float size=wing>.5?2.3:1.3;vec3 q=vRest*size,w=pow(abs(rn),vec3(6.));w/=w.x+w.y+w.z;
    vec3 a=slope(texture2D(scales,vec2(q.z,-q.y))),b=slope(texture2D(scales,vec2(q.x,-q.z))),c=slope(texture2D(scales,vec2(q.x,-q.y)));
    hgt=a.x*w.x+b.x*w.y+c.x*w.z;
    // Softer on the face, so the eyes and mouth stay easy to read.
    float soft=wing>.5?.3:1.-.55*smoothstep(.25,.6,vRest.z)*smoothstep(1.75,1.95,vRest.y);
    dH=(vec3(0.,-a.z,a.y)*w.x+vec3(b.y,0.,-b.z)*w.y+vec3(c.y,-c.z,0.)*w.z)*size*.022*soft;
    if(wing<.5){
      float blot=sin(vRest.x*5.1+sin(vRest.y*4.3))*sin(vRest.y*5.7+vRest.z*3.9)*.5+.5;
      diffuseColor.rgb=mix(diffuseColor.rgb,back,soft*(.55*smoothstep(.1,.95,rn.y-rn.z*.35)+.16*blot));
    }
    diffuseColor.rgb*=mix(1.,mix(.5,1.16,hgt),soft);
  }
}`)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(.55-hgt)*.45*step(1.5,part),.12,1.);')
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
{vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),r1=cross(py,normal),r2=cross(normal,px);
float det=dot(px,r1)*faceDirection;
normal=normalize(abs(det)*normal-sign(det)*(dot(dH,dFdx(vRest))*r1+dot(dH,dFdy(vRest))*r2));}`);
  };
  return m;
}
// Eggs and shells: rows of scales that narrow towards the ends and fade out behind the character (gy = its height).
const EGG=[34,34,300],HALF=[34,17,178];
const eggBumps=([cols,rows,gy])=>FX['bump'+rows]??=(()=>{
  const t=canvas(1024,512,g=>{const d=g.createImageData(1024,512);
    for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
      const far=Math.min(1,Math.max(0,(Math.hypot(x-512,y-gy)-88)/60)),f=.2+.8*far*far*(3-2*far),h=(.86+(scaleAt(x/1024*cols,y/512*rows)-.86)*f)*255,i=(y*1024+x)*4;
      d.data[i]=d.data[i+1]=d.data[i+2]=h;d.data[i+3]=255}
    g.putImageData(d,0,0)});
  t.encoding=T.LinearEncoding;return t})();
// Shade between the scales, painted into the colour as well so it shows from any angle.
const shade=(g,kind)=>{g.save();g.globalCompositeOperation='multiply';g.globalAlpha=.5;g.drawImage(eggBumps(kind).image,0,0);g.restore()};
const eggSkin=(s,k)=>tex['e'+s.c+s.prog+k]??=canvas(1024,512,g=>{
  g.fillStyle=k[0];g.fillRect(0,0,1024,512);g.fillStyle=k[2];
  for(const [x,y,r] of[[395,130,26],[640,120,20],[350,300,24],[690,290,30],[620,430,20],[420,440,18],[90,200,30],[200,330,24],[860,180,28],[950,340,24],[240,120,18],[800,420,22]]){g.beginPath();g.ellipse(x,y,r,r*.9,0,0,7);g.fill()}
  shade(g,EGG);glyph(g,s.c,512,300,190);
  const pts=[[400,196],[430,160],[462,196],[494,158],[528,198],[562,160],[594,194],[624,158],[656,190],[690,160]],from=[0,3,2,1,0][s.prog]??0,to=[0,6,7,9,10][s.prog]??0;
  if(to){g.strokeStyle=INK;g.lineWidth=9;g.lineJoin=g.lineCap='round';g.beginPath();pts.slice(from,to).forEach(p=>g.lineTo(...p));g.stroke()}
});
const shellSkin=(s,k)=>tex['h'+s.c+k]??=canvas(1024,512,g=>{g.fillStyle=k[2];g.fillRect(0,0,1024,512);g.fillStyle=k[0];for(const [x,y] of[[330,330],[700,300],[150,280],[880,360]]){g.beginPath();g.arc(x,y,30,0,7);g.fill()}shade(g,HALF);glyph(g,s.c,512,178,200)});
const badge=s=>tex['b'+s.c]??=canvas(256,256,g=>{g.fillStyle='#fff6e2';g.fillRect(0,0,256,256);glyph(g,s.c,128,136,186)});

/* ---------- Parts ---------- */
const eggAt=a=>{const y=-Math.cos(a);return new T.Vector2(Math.max(1e-4,Math.sin(a)*(.98-.17*y)),1.32+1.32*y)};
function lathe(to,n){return new T.LatheGeometry(Array.from({length:n+1},(_,i)=>eggAt(to*i/n)),48,-Math.PI)}
function makeEgg(){
  const g=new T.Group(),e=new T.Mesh(lathe(Math.PI,40),std('#fff',{roughness:.38,bumpMap:eggBumps(EGG),bumpScale:.026}));e.position.y=.22;g.add(e);g.userData.egg=e;
  // A dark core ring covered in 320 thin twigs, laid roughly around the rim.
  const nest=new T.Group(),N=320,br=['#6b4526','#8a5f38','#4a2f1d','#a57e52','#7a5233'].map(c=>new T.Color(c));
  for(let i=0;i<3;i++){const t=new T.Mesh(new T.TorusGeometry(1.08+i*.08,.15,8,36),std('#3a2416',{roughness:1}));t.rotation.x=Math.PI/2;t.position.y=.13+i*.14;nest.add(t)}
  const twigs=new T.InstancedMesh(new T.CylinderGeometry(.012,.026,1,5),std('#fff',{roughness:.95}),N),o=new T.Object3D(),up=new T.Vector3(0,1,0),d=new T.Vector3();
  for(let i=0;i<N;i++){
    const a=Math.random()*6.283,h=Math.random(),q=(Math.random()-.5)*.5,r=1.06+h*.2+Math.random()*.2;
    d.set(Math.cos(a)+Math.sin(a)*q,(Math.random()-.5)*.5,-Math.sin(a)+Math.cos(a)*q).normalize();
    o.position.set(Math.sin(a)*r,.05+h*.52,Math.cos(a)*r);o.quaternion.setFromUnitVectors(up,d);o.scale.set(1,.55+Math.random()*.75,1);
    o.updateMatrix();twigs.setMatrixAt(i,o.matrix);twigs.setColorAt(i,br[i%br.length]);
  }
  twigs.frustumCulled=false;nest.add(twigs);
  const joy=eggSmile();g.add(nest,joy);g.userData.nest=nest;g.userData.joy=joy;return g;
}
function makeShell(){
  const geo=lathe(1.62,14),p=geo.attributes.position,n=15;
  for(let s=0;s<=48;s++){const i=s*n+n-1;p.setY(i,p.getY(i)+(s%6<3?s%6:6-s%6)*.12-.12)}
  geo.computeVertexNormals();
  return new T.Mesh(geo,std('#fff',{side:T.DoubleSide,roughness:.42,bumpMap:eggBumps(HALF),bumpScale:.026}));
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
  mesh.frustumCulled=false;mesh.material=scaly(std('#fff',{roughness:.55,side:T.DoubleSide}));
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
  const joy=smile();root.add(joy);root.updateMatrixWorld(true);bones.Head.attach(joy);
  const rest=Object.fromEntries(['Head','Wing1L','Wing1R'].map(b=>[b,bones[b].scale.clone()]));
  const holder=new T.Group();holder.add(root);
  return{holder,root,mesh,mixer,clips,bones,rest,tag,face,hat,eyes,joy};
}

/* ---------- Happy faces ---------- */
const arc=(x,y,z,q,flip)=>{const m=new T.Mesh(new T.TorusGeometry(q,q*.24,8,24,Math.PI),std(INK,{roughness:.3}));m.position.set(x,y,z);if(flip)m.rotation.z=Math.PI;return m};
const blush=(x,y,z)=>ball('#ff7f86',x,y,z,.1,.06,.04);
// Closed, smiling eyes: a lid in the body colour over each eye, with a curve on top.
function smile(){
  const g=new T.Group(),lid=std('#fff');g.userData.lid=lid;
  for(const x of[-1,1]){const l=new T.Mesh(SPHERE,lid);l.position.set(x*.36,2.32,.35);l.scale.setScalar(.225);g.add(l,arc(x*.38,2.28,.565,.115),blush(x*.47,2.09,.5))}
  g.visible=false;return g;
}
function eggSmile(){const g=new T.Group();g.add(arc(-.27,2.02,.82,.1),arc(.27,2.02,.82,.1),arc(0,1.93,.9,.12,true),blush(-.45,1.87,.77),blush(.45,1.87,.77));g.visible=false;return g}

/* ---------- Fruit ---------- */
const stem=(y,x=0)=>rod('#6b4526',x,y,0,.02,.16),leafy=(x,y)=>{const m=ball('#5fae3a',x,y,0,.12,.05,.07);m.rotation.z=.5;return m};
const shine={roughness:.25};
const FRUIT={
 apple:()=>[ball('#e0322b',-.07,0,0,.24,.26,.25,shine),ball('#e0322b',.07,0,0,.24,.26,.25,shine),stem(.3),leafy(.12,.33)],
 orange:()=>[ball('#ff9420',0,0,0,.28,.27,.28,{roughness:.55}),stem(.27),leafy(.11,.29)],
 grapes:()=>[[-.18,.12],[0,.14],[.18,.12],[-.1,-.03],[.1,-.03],[0,-.18]].flatMap(([x,y],i)=>[ball('#7b3fb0',x,y,i%2?.07:0,.12,.12,.12,shine),ball('#8f52c4',x*.8,y+.02,-.1,.11,.11,.11,shine)]).concat(stem(.3),leafy(.12,.3)),
 peach:()=>[ball('#ff9d8a',-.06,0,0,.24,.26,.24),ball('#ffb79a',.07,0,.01,.23,.26,.24),stem(.28),leafy(.12,.29),leafy(-.1,.27)],
 strawberry:()=>[...(()=>{const m=cone('#e8283c',0,-.1,0,.25,.44);m.rotation.z=Math.PI;return[m,ball('#e8283c',0,.1,0,.255,.15,.255)]})(),...[0,1,2,3,4].map(i=>{const a=i*1.257,m=ball('#4f9d3a',Math.sin(a)*.12,.24,Math.cos(a)*.12,.1,.03,.06);m.rotation.y=a;return m}),...[0,1,2,3,4,5,6,7,8,9,10,11,12,13].map(i=>{const y=.06-(i%3)*.11,a=i*2.4,q=.25*(y+.32)/.44;return ball('#ffe27a',Math.sin(a)*q,y,Math.cos(a)*q,.016,.026,.016)})],
 melon:()=>[ball('#2f8b3d',0,0,0,.3,.28,.3,shine),...[-2,-1,0,1,2].map(i=>{const m=new T.Mesh(new T.TorusGeometry(.297,.018,6,30),std('#17562a'));m.rotation.y=i*.63;m.scale.y=.94;return m}),stem(.3)]
};
const mouth=()=>new T.Vector3(...[[0,1.55,.95],[0,1.5,.85],[0,1.2,.95],[0,2,.98]][now.stage]).add(stage.position);
const emoji=c=>FX['m'+c]??=canvas(128,128,g=>{g.font='92px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(c,64,70)});
const upArrow=()=>FX.up??=canvas(128,128,g=>{g.lineWidth=17;g.lineCap=g.lineJoin='round';for(const c of['#7a2b12','#fff3c4']){g.strokeStyle=c;g.beginPath();g.moveTo(28,74);g.lineTo(64,36);g.lineTo(100,74);g.moveTo(64,40);g.lineTo(64,104);g.stroke();g.lineWidth=9}});
const halfWidth=z=>Math.tan(cam.fov*Math.PI/360)*(cam.position.z-z)*cam.aspect;
const fruitHome=()=>new T.Vector3(Math.min(1.5,halfWidth(2)*.62),.62,2);
/* While there is fruit, the dragon plays: eggs and hatchlings hop about, bigger dragons swoop.
   Once thrown, it dashes for the fruit, but it can only reach so far: a throw aimed well away from it misses. */
const REACH=[.8,.85,.95,1.05];
const span=()=>Math.max(.3,Math.min(1.5,halfWidth(0)-[1.35,1.35,1.5,1.9][now.stage]));
const swing=p=>p<=0||p>=1?0:(1-Math.cos(p*Math.PI))*Math.PI; // one full turn, eased; 0 again at the end
function play(t,dt){
  const party=t-ateAt<1300,want=!still&&!morph&&(fruit||party)?1:0,big=now.stage>1;
  if(room!==want){room+=(want-room)*(1-Math.exp(-dt*5));if(Math.abs(room-want)<.003)room=want;frame(cam.aspect,1)}
  let x=0,y=0,turn=0,tilt=0,speed=6;romp.twirl=0;
  if(want&&fruit&&fruit.state!=='fly'){
    const s=(t-fruit.t0)/1000,a=s*(big?1.7:1.5),A=span();
    x=Math.sin(a)*A;
    if(big){y=.3+Math.sin(a*2)*.32;turn=Math.cos(a)*.6;tilt=-Math.cos(a)*.24}
    else{y=Math.abs(Math.sin(a*3))*(now.stage?.42:.3);tilt=Math.sin(a*3)*(now.stage?.1:.16);turn=Math.cos(a)*.3}
    if(now.stage&&s>2)romp.twirl=swing((s%4.5)/.8);
  }else if(want&&fruit){x=fruit.dash;y=.35;tilt=(romp.x-x)*.25;speed=9}
  else if(want){x=romp.x;y=Math.abs(Math.sin((t-ateAt)/160))*.22;if(now.stage)romp.twirl=swing((t-ateAt-350)/800);else tilt=Math.sin((t-ateAt)/90)*.14}
  const k=1-Math.exp(-dt*speed);
  romp.x+=(x-romp.x)*k;romp.y+=(y-romp.y)*k;romp.turn+=(turn-romp.turn)*k;romp.tilt+=(tilt-romp.tilt)*k;
}
const settle=()=>{room=0;ateAt=-1e9;romp={x:0,y:0,turn:0,tilt:0,twirl:0}};
function putFruit(kind,eaten,help=0,thrown){
  clearFruit();if(!kind)return;fit();
  const o=new T.Group(),a=sprite(upArrow(),'#fff',false);o.add(...FRUIT[kind]());o.scale.setScalar(1.35);fxg.add(o,a);
  fruit={o,a,eaten,thrown,kind,help,home:fruitHome(),state:'wait',t0:performance.now()};o.position.copy(fruit.home);
  R.domElement.style.touchAction='none'; // so an upward flick throws instead of scrolling the page
}
function clearFruit(){if(!fruit)return;fxg.remove(fruit.o,fruit.a);fruit.o.traverse(m=>{if(m.isMesh){m.material.dispose();if(m.geometry!==SPHERE)m.geometry.dispose()}});fruit.a.material.dispose();fruit=null;R.domElement.style.touchAction=''}
function toss(aim=0){
  if(!fruit||fruit.state==='fly')return;
  const gap=aim-romp.x,far=REACH[now.stage]*(1+.3*fruit.help),edge=halfWidth(0)-.3,A=span();
  fruit.hit=Math.abs(gap)<=far;fruit.aim=Math.max(-edge,Math.min(edge,aim));
  fruit.dash=Math.max(-A,Math.min(A,fruit.hit?aim:romp.x+Math.sign(gap)*far*.5));
  fruit.state='fly';fruit.thrown?.();fruit.from=fruit.o.position.clone();fruit.t0=performance.now();fruit.a.visible=false;setTimeout(fruit.hit?eat:splat,still?150:fruit.hit?770:920);
}
// Missed: the fruit hits the ground and bursts, and the dragon shakes its head.
function splat(){
  if(!fruit)return;const{eaten,aim,kind}=fruit,c={apple:'#e0322b',orange:'#ff9420',grapes:'#7b3fb0',peach:'#ff9d8a',strawberry:'#e8283c',melon:'#ff5a5f'}[kind];clearFruit();
  for(let i=0;i<(still?0:16);i++)add(ball(i%4?c:'#fff0c0',0,0,0,1,1,1,{roughness:.3}),{x:aim,y:.2,z:.9,v:[rnd(-1.7,1.7),rnd(1.4,3.4),rnd(-.4,1)],g:-9,life:rnd(.8,1.3),size:rnd(.05,.11),bounce:true});
  act='no';actT=performance.now();clip('No');eaten?.(false);
}
function eat(){
  if(!fruit)return;const{eaten}=fruit,m=mouth();clearFruit();yaw=0;
  happyTo=performance.now()+2300;ateAt=performance.now();act='yes';actT=performance.now();clip('Yes');
  if(!still)for(let i=0;i<10;i++)add(sprite(soft(),['#ffd9a0','#ff9d8a','#fff0c0'][i%3],false),{x:m.x,y:m.y,z:m.z+.3,v:[rnd(-1.6,1.6),rnd(.4,2.2),rnd(.2,.8)],g:-6,life:.7,size:.14});
  add(sprite(emoji('😊'),'#fff',false),{x:m.x+(m.x>.2?-.95:.95),y:m.y+1,z:1.2,v:[0,.2,0],life:2.3,size:.75,grow:.25,wait:.15});
  for(let i=0;i<(still?4:13);i++){const x=rnd(-1.15,1.15);add(sprite(emoji('❤️'),'#fff',false),{x:m.x+x,y:m.y+rnd(-.2,.5),z:1.25,v:[x*.35+rnd(-.2,.2),rnd(.8,1.5),0],life:rnd(1.5,2.3),size:rnd(.26,.5),grow:.3,wait:still?0:i*.07})}
  eaten?.(true);
}
function moveFruit(t){
  if(!fruit)return;const{o,a,state}=fruit,home=fruitHome();
  if(state==='wait'){if(!still)o.position.lerp(new T.Vector3(home.x,home.y+Math.sin(t/260)*.07,home.z),.2);o.rotation.y=still?0:t/900;a.visible=true;a.position.set(o.position.x,o.position.y+.72+(still?0:(t/900%1)*.24),home.z);a.scale.setScalar(.42)}
  else if(state==='hold')a.visible=false;
  else if(!fruit.hit){const p=Math.min(1,(t-fruit.t0)/900);o.position.lerpVectors(fruit.from,new T.Vector3(fruit.aim,.25,.9),p);o.position.y+=Math.sin(p*Math.PI)*2.1;o.rotation.x=p*9}
  else{const p=Math.min(1,(t-fruit.t0)/750),m=mouth();o.position.lerpVectors(fruit.from,m,p);o.position.y+=Math.sin(p*Math.PI)*.9;o.rotation.x=p*9;o.scale.setScalar(1.35*(p>.8?Math.max(.05,(1-p)*5):1))}
}
const ground2=new T.Plane(new T.Vector3(0,0,1),-2),aimer=new T.Raycaster();
function reach(e){const b=R.domElement.getBoundingClientRect();aimer.setFromCamera({x:(e.clientX-b.left)/b.width*2-1,y:1-(e.clientY-b.top)/b.height*2},cam);return aimer.ray.intersectPlane(ground2,new T.Vector3())}

/* ---------- Effects ---------- */
const FX={};
const soft=()=>FX.soft??=canvas(128,128,g=>{const a=g.createRadialGradient(64,64,0,64,64,64);a.addColorStop(0,'#fff');a.addColorStop(.3,'rgba(255,255,255,.65)');a.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=a;g.fillRect(0,0,128,128)});
const star=()=>FX.star??=canvas(128,128,g=>{g.fillStyle='#fff';g.shadowColor='#fff';g.shadowBlur=14;g.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,q=i%2?9:50;g.lineTo(64+Math.sin(a)*q,64-Math.cos(a)*q)}g.fill()});
const beams=()=>FX.beams??=canvas(512,512,g=>{const a=g.createRadialGradient(256,256,20,256,256,256);a.addColorStop(0,'rgba(255,240,190,.95)');a.addColorStop(1,'rgba(255,220,150,0)');g.fillStyle=a;for(let i=0;i<14;i++){const b=i*Math.PI/7,w=i%2?.06:.12;g.beginPath();g.moveTo(256,256);g.arc(256,256,256,b-w,b+w);g.fill()}});
const letter=c=>FX['g'+c]??=canvas(160,160,g=>{g.font=`120px ${KAI}`;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=20;g.strokeStyle='#7a2b12';g.strokeText(c,80,86);g.fillStyle='#fff3c4';g.fillText(c,80,86)});
const rnd=(a,b)=>a+Math.random()*(b-a);
// Every effect is one moving object: v = velocity, g = gravity, grow = size change over its life.
function add(o,{x=0,y=1.4,z=0,v=[0,0,0],g=0,life=1,size=1,grow=0,spin=0,bounce=false,fade=true,wait=0}){
  o.position.set(x,y,z);o.scale.setScalar(size);o.visible=!wait;fxg.add(o);fx.push({o,v:[...v],g,life,size,grow,spin,bounce,fade,age:-wait});
}
const sprite=(map,color,glow=true)=>new T.Sprite(new T.SpriteMaterial({map,color,transparent:true,depthWrite:false,blending:glow?T.AdditiveBlending:T.NormalBlending}));
function sparks(n,colors,speed,y=1.4){
  for(let i=0;i<n;i++){const a=rnd(0,6.28),b=rnd(-.5,1.4),q=rnd(.35,1)*speed;
    add(sprite(i%3?star():soft(),colors[i%colors.length]),{y,z:.3,v:[Math.cos(a)*Math.cos(b)*q,Math.sin(b)*q+1,Math.sin(a)*Math.cos(b)*q*.6],g:-3.2,life:rnd(.7,1.7),size:rnd(.12,.36),grow:-.6,spin:rnd(-4,4)})}
}
function shards(k){
  for(let i=0;i<24;i++){
    const a=rnd(0,6.28),t=rnd(.2,1.7),geo=new T.SphereGeometry(1,3,2,0,rnd(.35,.6),1.2,rnd(.35,.6));geo.center();geo.attributes.uv.array.forEach((v,i,a)=>a[i]=v*.35);
    const m=new T.Mesh(geo,std(i%4?k[0]:k[2],{side:T.DoubleSide,roughness:.4,bumpMap:scales(),bumpScale:.03}));m.rotation.set(rnd(0,6),rnd(0,6),rnd(0,6));
    add(m,{x:Math.sin(a)*Math.sin(t)*.8,y:1.5+Math.cos(t)*1.1,z:Math.cos(a)*Math.sin(t)*.8,v:[Math.sin(a)*rnd(1.5,3.4),rnd(2.4,5.4),Math.cos(a)*rnd(.8,2.4)],g:-10,life:rnd(1.5,2.3),spin:rnd(-9,9),bounce:true});
  }
}
function burst(){
  const{from,to,chars,done}=morph,k=to.shiny?GOLD:to.k;morph=null;
  now={...to};dress(now);act='grow';actT=performance.now();clip('Fast_Flying');fit();jolt=1;
  if(!from.stage)shards(from.k);
  const mid=1.7;
  add(sprite(soft(),'#fffbe8'),{y:mid,z:1.2,life:.4,size:3,grow:3});
  add(sprite(beams(),'#ffffff'),{y:mid,z:-1.6,life:2.8,size:4,grow:.9,spin:.5});
  const ring=new T.Mesh(FX.ring??=new T.RingGeometry(.82,1,64),new T.MeshBasicMaterial({color:'#ffe9a8',transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
  ring.rotation.x=-Math.PI/2;add(ring,{y:.04,life:.8,size:.8,grow:4});
  sparks(to.shiny?110:75,[k[0],k[2],'#ffe08a','#fff6d8'],4.6,mid);
  chars.forEach((c,i)=>{const side=i-(chars.length-1)/2;add(sprite(letter(c),'#fff',false),{x:side*.3,y:mid,z:1,v:[side*.75,3.1-Math.abs(side)*.35,0],g:-2.5,life:2.5,size:.62,wait:.12+i*.09})});
  done?.();
}
function step(dt){
  fx=fx.filter(p=>{
    const o=p.o;p.age+=dt;if(p.age<0)return true;
    const q=p.age/p.life;
    if(q>=1){fxg.remove(o);o.material.dispose();if(o.isMesh&&o.geometry!==FX.ring&&o.geometry!==SPHERE)o.geometry.dispose();return false}
    o.visible=true;p.v[1]+=p.g*dt;o.position.x+=p.v[0]*dt;o.position.y+=p.v[1]*dt;o.position.z+=p.v[2]*dt;
    if(p.bounce&&o.position.y<.06&&p.v[1]<0){o.position.y=.06;p.v=[p.v[0]*.5,-p.v[1]*.32,p.v[2]*.5];p.spin*=.4}
    if(o.isSprite)o.material.rotation+=p.spin*dt;else if(p.spin){o.rotation.x+=p.spin*dt;o.rotation.z+=p.spin*.6*dt}
    o.scale.setScalar(Math.max(.001,p.size*(1+p.grow*q)*(p.bounce?Math.min(1,(1-q)*4):1)));
    if(!p.bounce)o.material.opacity=Math.min(1,(1-q)*(q>.5?2:1.6));
    return true;
  });
}
const skinOf=()=>now.stage?rigs[now.stage===3?'adult':'young'].mesh.material:rigs.egg.userData.egg.material;

/* ---------- Dressing a model for one dragon ---------- */
function dress(s){
  const k=s.shiny?GOLD:s.k;
  for(const c of[...stage.children])stage.remove(c);
  for(const g of[rigs.egg.userData.egg,rigs.young.mesh,rigs.adult.mesh])g.material.emissiveIntensity=0;
  if(!s.stage){const e=rigs.egg;e.userData.egg.material.map=eggSkin(s,k);e.userData.egg.material.needsUpdate=true;e.add(e.userData.nest);stage.add(e);return}
  const r=rigs[s.stage===3?'adult':'young'],baby=s.stage===1,m=r.mesh.material;
  m.map=skin(k);m.userData.u.back.value.set(k[1]);m.metalness=s.shiny?.25:0;m.roughness=s.shiny?.28:.55;m.needsUpdate=true;
  r.face.material.map=badge(s);r.face.material.needsUpdate=true;r.tag.visible=!baby;
  r.joy.userData.lid.color.set(k[0]);
  r.hat.clear();r.hat.add(...TOPPER[s.t]());
  r.root.position.y=baby?-.24:s.stage===2?-.7:.05;r.root.position.z=baby?-.12:0;r.baby=baby;
  stage.add(r.holder);
  if(baby){const h=rigs.shell;h.material.map=shellSkin(s,k);h.material.needsUpdate=true;h.position.y=.18;const n=rigs.egg.userData.nest;stage.add(h,n)}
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
  const H=Math.max(4.1,WIDE[now?.stage??0]/(w/h))*(1+.25*room),d=H/2/Math.tan(cam.fov*Math.PI/360);
  cam.aspect=w/h;cam.position.set(0,H*.41+.5,d);cam.userData.y=H*.41+.5;cam.lookAt(0,H*.41,0);cam.updateProjectionMatrix();
}
function fit(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;R.setPixelRatio(Math.min(devicePixelRatio,sharp));R.setSize(w,h,false);frame(w,h);if(now)paint(performance.now(),0)}
function draw(t){
  requestAnimationFrame(draw);
  const gap=t-last,dt=Math.min(.1,gap/1000||0);last=t;
  // On slow devices, draw fewer pixels until the motion is smooth.
  if(!document.hidden&&gap<250){pace+=(gap-pace)*.05;if(++seen>50&&pace>27&&sharp>1){sharp=Math.max(1,Math.min(sharp,devicePixelRatio)*.7);seen=0;pace=16;fit()}}
  if(now&&!document.hidden)paint(t,dt);
}
function paint(t,dt){
  const joy=t<happyTo&&!morph,rig=now.stage?rigs[now.stage===3?'adult':'young']:null;
  if(rig){rig.joy.visible=joy;rig.eyes.visible=!joy}else rigs.egg.userData.joy.visible=joy;
  play(t,dt);moveFruit(t);
  pose(now,still?0:dt);
  if(!drag)yaw*=.94;
  let y=0,rz=0,sc=SIZE[now.stage],turn=0;step(dt);
  if(act&&!still){
    const p=(t-actT)/(act==='grow'?900:600);
    if(p>=1)act=null;
    else if(act==='yes'){y=Math.sin(p*Math.PI)*.35;if(!now.stage)rz=Math.sin(p*12)*.08}
    else if(act==='no')rz=Math.sin(p*14)*.07*(1-p);
    else{const q=p-1;sc*=Math.max(.05,1+2.7*q**3+1.7*q**2)}
  }
  if(morph){
    const p=Math.min(1,(t-morph.t0)/morph.len),m=skinOf();
    m.emissive.set('#ffdf8a');m.emissiveIntensity=p*p*1.5;
    if(!now.stage){const beat=Math.abs(Math.sin(p*3*Math.PI))**.6;rz=Math.sin(t*.05)*(.03+.1*p)*beat;y=beat*.16*p;sc*=1+.05*p}
    else{turn=p**3*19;y=p*p*.35;sc*=1+.06*Math.sin(t*.02)*p}
    // Light gathers in towards the egg or dragon.
    if(dt&&Math.random()<.35+p*.5){const a=rnd(0,6.28),q=rnd(1.5,2.4);add(sprite(soft(),'#ffe6a0'),{x:Math.cos(a)*q,y:1.5+Math.sin(a)*q,z:.6,v:[-Math.cos(a)*q*1.7,-Math.sin(a)*q*1.7,0],life:.55,size:rnd(.12,.26)})}
    halo.material.opacity=p*.85;halo.scale.setScalar(3+p*2.6);halo.position.y=1.5+y;
  }else halo.material.opacity=0;
  jolt=Math.max(0,jolt-dt*2.2);cam.position.x=Math.sin(t*.07)*jolt*.12;cam.position.y=cam.userData.y+Math.cos(t*.09)*jolt*.1;
  const bob=now.stage>1&&!still?Math.sin(t/900)*.05:0;
  stage.position.set(romp.x,y+bob+romp.y,0);stage.rotation.set(0,turn+yaw+romp.turn+romp.twirl+(still?0:Math.sin(t/2600)*.16),rz+romp.tilt);stage.scale.setScalar(sc);
  const sh=scene.userData.shadow;sh.position.x=romp.x;sh.scale.setScalar([1.75,1.75,1.05,1.3][now.stage]*(1-Math.min(1,y+romp.y)*.4));
  R.render(scene,cam);
}
function thumb(s){
  const key=[s.c,s.stage,s.stage?'':s.prog,s.shiny,s.k].join();
  if(pics[key])return pics[key];
  for(const g of['young','adult']){rigs[g].joy.visible=false;rigs[g].eyes.visible=true}rigs.egg.userData.joy.visible=false;
  const keep=now,sh=scene.userData.shadow;
  dress(s);if(s.stage)pose(s,0);
  stage.position.set(0,0,0);stage.rotation.set(0,s.stage?.25:0,0);stage.scale.setScalar([1.35,1.02,1.1,.95][s.stage]);sh.visible=fxg.visible=halo.visible=false;
  R.setPixelRatio(1);R.setSize(220,220,false);
  cam.aspect=1;cam.position.set(0,2.2,9.2);cam.lookAt(0,1.75,0);cam.updateProjectionMatrix();
  R.render(scene,cam);pics[key]=R.domElement.toDataURL();
  sh.visible=fxg.visible=halo.visible=true;if(keep)dress(keep);fit();
  return pics[key];
}
let halo;
async function start(el){
  host=el;SPHERE=new T.SphereGeometry(1,24,16);
  R=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  R.outputEncoding=T.sRGBEncoding;R.setClearColor(0,0);
  scene=new T.Scene();cam=new T.PerspectiveCamera(26,1,.1,100);stage=new T.Group();
  scene.add(stage,new T.HemisphereLight('#ffe9e0','#8a4a4a',.4));
  const sun=new T.DirectionalLight('#fff2dc',1.15);sun.position.set(-4,6,6);
  const rim=new T.DirectionalLight('#ffb35c',1.6);rim.position.set(4,3.5,-5);scene.add(sun,rim);
  const sh=new T.Mesh(new T.PlaneGeometry(2.7,2.7),new T.MeshBasicMaterial({map:soft(),color:'#1c0c14',transparent:true,opacity:.85,depthWrite:false}));
  sh.rotation.x=-Math.PI/2;sh.position.y=.005;scene.add(sh);scene.userData.shadow=sh;
  fxg=new T.Group();halo=sprite(soft(),'#ffdf9a');halo.position.z=-1.2;halo.material.opacity=0;scene.add(fxg,halo);
  // Light everything with the same sunrise that is in the photo.
  const sky=await new T.TextureLoader().loadAsync(DRAGON_LIGHT),pm=new T.PMREMGenerator(R);
  sky.mapping=T.EquirectangularReflectionMapping;sky.encoding=T.sRGBEncoding;scene.environment=pm.fromEquirectangular(sky).texture;sky.dispose();pm.dispose();
  rigs.egg=makeEgg();rigs.shell=makeShell();
  [rigs.young,rigs.adult]=await Promise.all([makeRig(DRAGON_MODELS.young,1.75),makeRig(DRAGON_MODELS.adult,1.42)]);
  const c=R.domElement;c.id='gl';c.setAttribute('aria-hidden','true');host.append(c);fit();
  ro=new ResizeObserver(fit);ro.observe(host);
  // Drag to turn the dragon, tap to say hello.
  c.addEventListener('pointerdown',e=>{
    if(fruit&&fruit.state==='wait'){const p=reach(e);if(p&&p.distanceTo(fruit.o.position)<.75){fruit.state='hold';fruit.grab={y:p.y,x:e.clientX,cy:e.clientY,far:0,log:[]};c.setPointerCapture(e.pointerId);return}}
    drag={x:e.clientX,yaw,far:0};c.setPointerCapture(e.pointerId)});
  c.addEventListener('pointermove',e=>{
    if(fruit?.state==='hold'){const p=reach(e),g=fruit.grab;if(p){fruit.o.position.set(p.x,Math.max(.3,p.y),2);g.far=Math.max(g.far,Math.hypot(e.clientX-g.x,e.clientY-g.cy));g.log.push([performance.now(),p.y,p.x]);if(g.log.length>6)g.log.shift()}return}
    if(drag){const d=e.clientX-drag.x;drag.far=Math.max(drag.far,Math.abs(d));yaw=drag.yaw+d*.012}});
  const up=()=>{
    if(fruit?.state==='hold'){
      // A flick lands where it was aimed, a tap goes to the middle. A tiny nudge doesn't count, so nobody loses a fruit by accident.
      const g=fruit.grab,a=g.log[0],b=g.log.at(-1),speed=a&&b&&b[0]>a[0]?(b[1]-a[1])/(b[0]-a[0])*1000:0;
      if(g.far<8||speed>1.2||fruit.o.position.y-g.y>.5)toss(g.far<8?0:fruit.o.position.x+(a&&b&&b[0]>a[0]?(b[2]-a[2])/(b[0]-a[0])*250:0));else fruit.state='wait';return;
    }
    if(drag&&drag.far<6)api.react('yes');drag=null;yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw))};
  c.addEventListener('pointerup',up);c.addEventListener('pointercancel',()=>{drag=null;if(fruit?.state==='hold')fruit.state='wait'});
  requestAnimationFrame(draw);
}
const api={
  start,thumb,toss,
  fruit:putFruit,
  show(s,a){now={...s};dress(now);fit();if(a)api.react(a)},
  transform(from,to,chars,done){
    if(still){api.show(to);done?.();return}
    now={...from};settle();dress(now);fit();act=null;yaw=0;
    chars.forEach(letter);
    const warm=new T.Scene();warm.environment=scene.environment;warm.add(new T.Mesh(SPHERE,std('#fff',{side:T.DoubleSide})),sprite(beams(),'#fff'),sprite(star(),'#fff'),...chars.map(c=>sprite(letter(c),'#fff',false)));
    for(const o of warm.children)if(o.material.map)R.initTexture(o.material.map);
    R.compile(warm,cam);
    morph={from,to,chars,done,t0:performance.now(),len:from.stage?1500:2100};
    setTimeout(burst,morph.len);
  },
  react(a){if(morph)return;if(a==='yes'&&now&&!still)sparks(12,['#ffe08a','#fff6d8',now.k[2]],2.4,1.9);act=a;actT=performance.now();clip({yes:'Yes',no:'No',grow:'Fast_Flying'}[a])},
  repaint(){for(const t of Object.values(tex))t.dispose();tex={};pics={};if(now){dress(now);fit()}}
};
window.Dragon3D=api;
}
