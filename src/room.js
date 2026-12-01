import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPainterly } from './painterly.js';

// The entire room is modelled locally. No image, model, or texture downloads.
export function createRoom(container, { onReady, onSelect } = {}) {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  renderer.domElement.setAttribute('aria-label', '可拖动旋转的立体房间');
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const camera = new THREE.OrthographicCamera(-6.5, 6.5, 5, -5, 0.1, 100);
  const initialPosition = new THREE.Vector3(11, 10, 14);
  camera.position.copy(initialPosition);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.6, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = Math.PI / 4.2;
  controls.maxPolarAngle = Math.PI / 2.7;
  controls.minAzimuthAngle = 0.18;
  controls.maxAzimuthAngle = 1.25;
  controls.autoRotateSpeed = 0.38;
  controls.update();

  let progress = 0, night = false, nightMix = 0, disposed = false, raf = 0, ready = false;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastTime = performance.now(), elapsed = 0;
  const revealGroups = [], animated = [], lights = [], selectable = [], resources = new Set();
  const room = new THREE.Group();
  scene.add(room);

  const palette = { wood: '#b68a5d', woodLight: '#d7b68a', walnut: '#79543d', cream: '#f5eddb', sage: '#8e9d7b', green: '#536b48', terracotta: '#c78365', brass: '#c5a16a', dark: '#39443d' };
  const materials = new Map();
  function mat(color, roughness = 0.85, extra = {}) {
    const key = `${color}-${roughness}-${JSON.stringify(extra)}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
    return materials.get(key);
  }
  function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, shadows = true) {
    resources.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function box(parent, w, h, d, color, x = 0, y = 0, z = 0, r = 0.025) {
    return addMesh(parent, r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3)) : new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color) : color, x, y, z);
  }
  function cyl(parent, rt, rb, h, color, x = 0, y = 0, z = 0, sides = 32) {
    return addMesh(parent, new THREE.CylinderGeometry(rt, rb, h, sides), typeof color === 'string' ? mat(color) : color, x, y, z);
  }
  function ball(parent, sx, sy, sz, color, x = 0, y = 0, z = 0) {
    const m = addMesh(parent, new THREE.SphereGeometry(1, 20, 12), typeof color === 'string' ? mat(color) : color, x, y, z);
    m.scale.set(sx, sy, sz); return m;
  }
  function tube(parent, points, radius, color, segments = 24) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    return addMesh(parent, new THREE.TubeGeometry(curve, segments, radius, 7, false), typeof color === 'string' ? mat(color) : color);
  }
  function group(parent, x = 0, y = 0, z = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
  }
  function chapter(month, name, description) {
    const g = group(room);
    g.userData.info = { month, name, description };
    g.visible = false; g.scale.setScalar(0.0001);
    revealGroups.push({ g, month, scale: 0, velocity: 0 });
    selectable.push(g); return g;
  }

  function canvasTexture(draw, w = 256, h = 256) {
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    resources.add(texture); return texture;
  }
  const shadowTexture = canvasTexture((ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(64,42,26,.35)'); g.addColorStop(.48, 'rgba(64,42,26,.17)'); g.addColorStop(1, 'rgba(64,42,26,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
  function shadow(parent, x, z, w, d, y = .065, opacity = 1) {
    const material = opacity === 1 ? shadowMaterial : shadowMaterial.clone();
    if (opacity !== 1) { material.opacity = opacity; resources.add(material); }
    const s = addMesh(parent, new THREE.PlaneGeometry(w, d), material, x, y, z, false);
    s.rotation.x = -Math.PI / 2; s.receiveShadow = false; s.raycast = () => {}; return s;
  }
  shadow(scene, 0, .1, 12.5, 10, -.405, .2);

  const woodTexture = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#c3a174'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      const x = (i * 71.3) % w;
      ctx.beginPath(); ctx.strokeStyle = `rgba(116,77,39,${.025 + (i % 4) * .012})`; ctx.lineWidth = i % 5 === 0 ? 2 : .6;
      ctx.moveTo(x, 0); ctx.bezierCurveTo(x + 6, h / 3, x - 7, h * .7, x + 2, h); ctx.stroke();
    }
  }, 128, 512);
  woodTexture.wrapS = woodTexture.wrapT = THREE.RepeatWrapping;
  const floorMaterials = ['#bba17b', '#b19970', '#c3a77b', '#a78c66', '#b59d73'].map(color => new THREE.MeshStandardMaterial({ color, map: woodTexture, roughness: .85 }));
  floorMaterials.forEach(m => resources.add(m));
  box(room, 8.08, .36, 6.65, '#684d34', 0, -.18, 0, .055);
  box(room, 8.13, .07, 6.7, '#997749', 0, -.03, 0, .035);
  for (let col = 0; col < 16; col++) {
    for (let row = 0; row < 4; row++) {
      const z0 = -3.25 + row * 2.15 - (col % 2) * 1.075;
      const a = Math.max(-3.25, z0), b = Math.min(3.25, z0 + 2.15);
      if (b > a) box(room, .489, .035, b - a - .012, floorMaterials[(col * 3 + row) % 5], -3.75 + col * .5, .025, (a + b) / 2, .005);
    }
  }
  // A room grown into the roots of a gentle old tree.
  const wallMaterial = mat('#60735a');
  const backMaterial = mat('#5e765c');
  box(room, .18, 3.65, 6.6, wallMaterial, -4, 1.85, 0, .08);
  function archShape(x1,x2,bottom,spring,top){
    const shape=new THREE.Shape();shape.moveTo(x1,bottom);shape.lineTo(x2,bottom);shape.lineTo(x2,spring);
    shape.bezierCurveTo(x2,top,(x1+x2)/2+.48,top,(x1+x2)/2,top);
    shape.bezierCurveTo((x1+x2)/2-.48,top,x1,top,x1,spring);shape.closePath();return shape;
  }
  const wallShape=new THREE.Shape();wallShape.moveTo(-4,0);wallShape.lineTo(4,0);wallShape.lineTo(4,3.8);wallShape.lineTo(-4,3.8);wallShape.closePath();
  const opening=archShape(-.55,3.05,1.36,2.55,3.5);wallShape.holes.push(new THREE.Path(opening.getPoints(48)));
  addMesh(room,new THREE.ExtrudeGeometry(wallShape,{depth:.16,bevelEnabled:false}),backMaterial,0,.04,-3.34);
  const forestTexture=canvasTexture((ctx,w,h)=>{
    const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#28494a');g.addColorStop(.6,'#608b78');g.addColorStop(1,'#b3bd8c');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    for(let layer=0;layer<3;layer++)for(let i=0;i<7;i++){
      const x=((i*87+layer*37)%w),trunk=6+layer*4;ctx.strokeStyle=['#719886','#507869','#355e50'][layer];ctx.lineWidth=trunk;ctx.beginPath();ctx.moveTo(x,h);ctx.bezierCurveTo(x-15,h*.65,x+13,h*.3,x-8,-20);ctx.stroke();
      for(let j=0;j<4;j++){ctx.lineWidth=trunk*.35;ctx.beginPath();ctx.moveTo(x,h*(.18+j*.19));ctx.lineTo(x+(j%2?1:-1)*(35+layer*10),h*(.05+j*.19));ctx.stroke();}
    }
    const haze=ctx.createLinearGradient(0,h*.52,0,h);haze.addColorStop(0,'rgba(189,200,151,0)');haze.addColorStop(1,'rgba(189,200,151,.35)');ctx.fillStyle=haze;ctx.fillRect(0,0,w,h);
    // The distant windmill is there before the knight mistakes it for a giant.
    const wx=w*.78,wy=h*.72;ctx.fillStyle='#496c59';ctx.beginPath();ctx.moveTo(wx-9,wy+30);ctx.lineTo(wx-5,wy-5);ctx.lineTo(wx+5,wy-5);ctx.lineTo(wx+9,wy+30);ctx.closePath();ctx.fill();ctx.strokeStyle='#405e4e';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(wx-20,wy-20);ctx.lineTo(wx+20,wy+20);ctx.moveTo(wx+20,wy-20);ctx.lineTo(wx-20,wy+20);ctx.stroke();
    ctx.fillStyle='#f4e8b1';ctx.beginPath();ctx.arc(w*.68,h*.23,w*.085,0,Math.PI*2);ctx.fill();
    for(let i=0;i<40;i++){ctx.globalAlpha=.2+(i%4)*.15;ctx.fillStyle='#f8e7a8';ctx.beginPath();ctx.arc((i*61)%w,(i*43)%h,1.1+(i%3)*.6,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
  },512,384);
  const skyMaterial = new THREE.MeshBasicMaterial({map:forestTexture,color:'#ffffff'});resources.add(skyMaterial);
  const windowGeometry=new THREE.ShapeGeometry(opening,48);
  const windowPositions=windowGeometry.attributes.position;
  const windowUV=windowGeometry.attributes.uv;
  for(let i=0;i<windowPositions.count;i++)windowUV.setXY(i,(windowPositions.getX(i)+.55)/3.6,(windowPositions.getY(i)-1.36)/2.14);
  windowUV.needsUpdate=true;
  addMesh(room,windowGeometry,skyMaterial,0,.04,-3.30,false);
  const hillMaterial=mat('#8fa58a'),farHillMaterial=mat('#9dae93');
  const sunMaterial = new THREE.MeshBasicMaterial({color:'#fff2c0'});resources.add(sunMaterial);
  const archPoints=opening.getPoints(48).map(v=>[v.x,v.y+.04,-3.1]);
  tube(room,archPoints,.085,'#795b3d',100);
  tube(room,[[1.25,1.42,-3.08],[1.25,2.55,-3.08],[1.25,3.5,-3.08]],.045,'#9f8053',20);
  tube(room,[[-.48,2.06,-3.08],[1.25,2.15,-3.08],[2.98,2.06,-3.08]],.045,'#a58a60',24);
  box(room,3.95,.15,.49,'#aa8756',1.25,1.35,-3.01,.08);
  tube(room,[[-3.92,.16,3.2],[-3.9,.17,0],[-3.9,.17,-3.15],[0,.17,-3.12],[3.9,.17,-3.12]],.09,'#756044',48);
  function leaf(parent,w,h,color,x=0,y=0,z=0,rz=0){
    const g=group(parent,x,y,z);g.rotation.z=rz;
    const shape=new THREE.Shape();shape.moveTo(0,0);shape.bezierCurveTo(-w*.7,h*.22,-w*.5,h*.78,0,h);shape.bezierCurveTo(w*.5,h*.78,w*.7,h*.22,0,0);
    const geo=new THREE.ShapeGeometry(shape,16);const points=geo.attributes.position;
    for(let i=0;i<points.count;i++)points.setZ(i,Math.sin(points.getY(i)/h*Math.PI)*w*.15);geo.computeVertexNormals();
    addMesh(g,geo,mat(color,.95,{side:THREE.DoubleSide}));
    const edgePoints=shape.getPoints(32).map(v=>new THREE.Vector3(v.x,v.y,Math.sin(v.y/h*Math.PI)*w*.15+.008));
    const edgeGeo=new THREE.BufferGeometry().setFromPoints(edgePoints);resources.add(edgeGeo);
    const edgeMat=new THREE.LineBasicMaterial({color:'#405437',transparent:true,opacity:.38});resources.add(edgeMat);
    g.add(new THREE.LineLoop(edgeGeo,edgeMat));
    tube(g,[[0,0,.015],[0,h*.5,w*.15+.02],[0,h,.015]],.012,'#b7b775',12);
    for(let i=1;i<5;i++)for(const side of [-1,1])tube(g,[[0,h*(.13+i*.13),w*.15],[side*w*(.4-i*.035),h*(.22+i*.13),w*.08]],.007,'#a6af6b',6);
    return g;
  }
  function mushroom(parent,x,y,z,size=1,color='#d4a268',glowing=false){
    const g=group(parent,x,y,z);g.scale.setScalar(size);
    tube(g,[[0,0,0],[-.045,.3,0],[.03,.65,0]],.09,'#d2bd8b',18);
    const profile=[[0,.78],[.13,.77],[.3,.69],[.43,.56],[.44,.51],[.34,.47],[.12,.49],[0,.51]].map(a=>new THREE.Vector2(...a));
    const cap=addMesh(g,new THREE.LatheGeometry(profile,40),mat(color,.8,{emissive:glowing?'#b88539':'#000000',emissiveIntensity:glowing?.24:0}));
    cap.scale.set(1.04,1,.94);cap.rotation.z=.045;
    for(let i=0;i<7;i++){const a=i*2.4,r=.12+(i%3)*.07;ball(g,.035,.014,.04,'#f3dfb3',Math.cos(a)*r,.76-r*.53,Math.sin(a)*r);}
    return g;
  }
  function moss(parent,x,z,w=1,d=1,y=.075){
    const m=ball(parent,w,.055,d,'#6d8051',x,y,z);m.castShadow=false;
    for(let i=0;i<8;i++)ball(parent,.1,.045,.08,['#71834e','#84945b','#9aa467'][i%3],x+Math.cos(i*2.4)*w*.7,y+.025,z+Math.sin(i*2.4)*d*.7);
  }
  // Irregular trunks, branches and leaves form the architecture, not a flat wallpaper.
  for(const [x,z,h] of [[-4,-3.24,4.5],[-4,3.17,3.9],[3.99,-3.24,4.25]]){
    tube(room,[[x,0,z],[x-.08,.8,z+.06],[x+.06,2,z],[x-.09,h,z]],.17,'#765338',32);
    for(let i=0;i<3;i++)tube(room,[[x,.35,z],[x+Math.cos(i*2.1)*.24,.1,z+Math.sin(i*2.1)*.25],[x+Math.cos(i*2.1)*.44,.05,z+Math.sin(i*2.1)*.5]],.08,'#765338',12);
    for(let i=0;i<3;i++)tube(room,[[x+.12,.2,z-.04+i*.06],[x+.08,1.6,z-.05+i*.06],[x+.09,3.6,z-.06+i*.06]],.012,'#9b7950',20);
  }
  tube(room,[[-4,3.9,3.2],[-4.1,4.15,1.4],[-4,4.25,-1],[-3.95,4.5,-3.25],[-1.8,4.2,-3.26],[.4,4.05,-3.26],[2.1,4.18,-3.26],[4,4.25,-3.26]],.11,'#795a3b',60);
  for(let i=0;i<14;i++){
    const back=i<9,x=back?-4+i*.95:-4.1,z=back?-3.35:-2.7+(i-9)*1.15,y=4.13+(i%3)*.08;
    const l=leaf(room,.65,1.2+(i%3)*.2,['#526f45','#6c854d','#849453'][i%3],x,y,z,back?-.7+i*.13:-.4);
    l.rotation.x=back?-.55:-.2;l.rotation.y=back?.1:-Math.PI/2;
  }
  // Living ivy climbs the outside edge of the window and the tree's left wall.
  for(const offset of [0,1]){
    const pts=[];for(let i=0;i<=18;i++){const t=i/18,x=offset?-.8+Math.sin(t*8)*.16:-3.82,z=offset?-2.98:2.6-t*4.8;pts.push([x,.3+t*3.5,z]);if(i%2===0){const l=leaf(room,.16,.36,'#8a9b5c',x,.3+t*3.5,z,.5*Math.sin(i));if(!offset)l.rotation.y=Math.PI/2;}}
    tube(room,pts,.022,'#8f9550',32);
  }
  moss(room,-3.5,2.92,.45,.25);moss(room,3.53,-2.95,.45,.24);moss(room,-3.6,-2.9,.33,.28);
  mushroom(room,-3.65,0,2.9,.48,'#d6a16c');mushroom(room,3.7,0,-2.9,.4,'#c8a071');
  const sunPatchMaterial = new THREE.MeshBasicMaterial({color:'#dfddb0',transparent:true,opacity:.08,depthWrite:false});resources.add(sunPatchMaterial);
  const sunPatch=addMesh(room,new THREE.PlaneGeometry(3.2,3.5),sunPatchMaterial,1.1,.052,-.15,false);sunPatch.rotation.x=-Math.PI/2;sunPatch.rotation.z=-.25;

  function legs(parent, width, depth, y, height, color = palette.walnut, radius = .045) {
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) cyl(parent, radius, radius * .72, height, color, x, y, z, 12);
  }
  function pillow(parent, x, y, z, w, d, color, rotation = 0) {
    const p = box(parent, w, .22, d, color, x, y, z, .1); p.rotation.y = rotation;
    const seam = box(parent, w * .88, .018, d * .88, color, x, y + .108, z, .06); seam.rotation.y = rotation;
    return p;
  }
  function book(parent, x, y, z, w, h, d, color, lean = 0) {
    const g = group(parent, x, y, z); g.rotation.z = lean;
    box(g, w, h, d, color, 0, h / 2, 0, .008);
    box(g, w * .72, h - .045, d * .98, '#e8dfc9', 0, h / 2, .008, .002);
    box(g, w, h, .027, color, 0, h / 2, d / 2, .003);
    box(g, w * .55, .012, .032, '#dfccb0', 0, h * .72, d / 2 + .002, .003);
    return g;
  }
  function pot(parent, x, y, z, scale = 1, color = '#bb8062', kind = 'leafy') {
    const g = group(parent, x, y, z); g.scale.setScalar(scale);
    cyl(g, .18, .13, .31, color, 0, .155, 0);
    cyl(g, .186, .186, .045, color, 0, .303, 0);
    cyl(g, .153, .153, .016, '#605142', 0, .326, 0);
    if (kind === 'cactus') {
      cyl(g, .075, .075, .4, '#7b8d62', 0, .52, 0); ball(g, .075, .075, .075, '#7b8d62', 0, .72, 0);
      tube(g, [[0,.49,0],[.13,.52,0],[.14,.67,0]], .045, '#8b9b6d');
    } else {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, height = .55 + (i % 3) * .14, spread = .16 + (i % 2) * .13;
        const dx = Math.cos(a) * spread, dz = Math.sin(a) * spread;
        tube(g, [[0,.3,0],[dx * .3,height * .75,dz * .3],[dx,height,dz]], .012, '#64734a', 10);
        const leaf = ball(g, .1, .22, .038, ['#6e8554','#8b9c67','#617d52'][i % 3], dx, height, dz);
        leaf.rotation.set(Math.sin(a) * .55, a, -Math.cos(a) * .65);
      }
      animated.push({ type: 'plant', mesh: g, base: g.rotation.z, phase: x * 3 + z });
    }
    return g;
  }
  function mug(parent, x, y, z, color = '#ebd9b5') {
    const g = group(parent, x, y, z);
    cyl(g, .105, .087, .16, color, 0, .08, 0);
    cyl(g, .085, .085, .012, '#75533c', 0, .165, 0);
    const handle = addMesh(g, new THREE.TorusGeometry(.065, .018, 8, 18), mat(color), .105, .09, 0);
    handle.rotation.y = 0;
    for (let i = 0; i < 2; i++) {
      const steam = tube(g, [[i * .05-.025,.2,0],[i * .05,.28,.01],[i * .05-.02,.39,0]], .009, new THREE.MeshBasicMaterial({ color: '#fff7e7', transparent: true, opacity: .38, depthWrite: false }), 12);
      resources.add(steam.material); animated.push({ type: 'steam', mesh: steam, phase: i * 2 });
    }
    return g;
  }

  // 01 — A bed makes the empty shell a place to stay.
  const bedChapter = chapter(7, '披风变成了被子', '冒险的披风，也能变成让小猫安心入睡的被子。');
  const bed = group(bedChapter, -2.35, 0, .5);
  shadow(bed, 0, .1, 3.1, 4.4);
  // An improvised sleeping pallet, never a new showroom bed.
  for(const x of [-.91,.91])box(bed,.19,.27,3.38,'#806449',x,.19,0,.018);
  for(let i=0;i<8;i++){const board=box(bed,2.31+(i%3)*.06,.11,.39,'#a0845e',(i%2)*.035,.37,-1.47+i*.42,.012);board.rotation.y=(i%3-1)*.013;}
  box(bed,2.18,.085,3.08,'#aaa17b',0,.46,.06,.025);
  box(bed,2.16,.055,2.62,'#aa8075',0,.525,.27,.02);
  for(let i=0;i<9;i++)tube(bed,[[-1.08,.56,-.9+i*.28],[-1.16,.43,-.87+i*.28],[-1.12,.34,-.92+i*.28]],.012,'#b59480',5);
  const rolled=pillow(bed,-.1,.59,-1.15,1.15,.3,'#b4a181',.07);rolled.scale.y=.6;
  for(let i=0;i<4;i++)tube(bed,[[-.85+i*.5,.435,1.5],[-.72+i*.5,.435,1.36],[-.76+i*.5,.435,1.13]],.009,'#66533c',8);

  // 02 — A woven rug and a generously padded reading chair.
  const soft = chapter(5, '多一把椅子', '旅人替他包扎伤口，房间里从此多了一把椅子。');
  const chair=group(soft,2.38,0,1.55);chair.rotation.y=-.4;shadow(chair,0,0,2,2);
  for(const x of [-.52,.52])for(const z of [-.5,.5])tube(chair,[[x,.08,z],[x*.95,.35,z*.8],[x*.7,.67,z*.7]],.045,'#816542',10);
  const seat=cyl(chair,.65,.6,.17,'#9eae7a',0,.66,0,48);seat.scale.z=.92;
  const chairBack=leaf(chair,.78,1.45,'#799365',0,.62,-.53,0);chairBack.rotation.x=-.15;
  for(const x of [-.65,.65])tube(chair,[[x,.65,.5],[x,.92,.2],[x,.99,-.3],[x*.7,.9,-.55]],.04,'#92744b',20);

  box(chair,.31,.025,.26,'#b8a580',-.2,.758,.13,.007).rotation.y=.2;
  for(let i=0;i<5;i++)tube(chair,[[-.37+i*.06,.778,.02],[-.34+i*.06,.778,.07]],.006,'#675c43',3);
  for(let i=0;i<5;i++)cyl(chair,.061,.061,.017,'#c2af83',-.5,.23+i*.03,.46,10);
  tube(chair,[[.12,.91,-.48],[.04,1.14,-.48],[.13,1.28,-.49],[.06,1.48,-.5]],.012,'#5f6546',12);
  // 03 — Three different pots, each with its own silhouette.
  const plants = chapter(8, '种下旅途里的种子', '曾经的锅盔翻了过来，盛住了旅途里带回的种子。');
  const helmetSeedlings=group(plants,-.72,.82,-1.12);
  cyl(helmetSeedlings,.22,.22,.012,'#695b43',0,0,0,24);
  for(let i=0;i<4;i++){const x=(i-1.5)*.07;const shoot=leaf(helmetSeedlings,.09,.27+(i%2)*.1,'#a7b77d',x,0,0,(i-1.5)*.4);shoot.rotation.y=i*.7;}
  // 04 — The window becomes a workspace.
  const work = chapter(1, '一本骑士小说', '一本骑士小说，让他相信窗外也有等待自己的冒险。');
  const desk = group(work, 1.15, 0, -2.44);
  shadow(desk,0,0,3.9,2.15);
  for(let i=0;i<3;i++){const plank=box(desk,3.14+(i%2)*.09,.13,.37,'#a88c63',(i-1)*.025,1.14+(i%2)*.012,-.39+i*.39,.012);plank.rotation.y=(i-1)*.014;}
  for(const x of [-1.13,1.13]){
    box(desk,.55,.98,.87,'#8b7150',x,.59,0,.015);
    for(let i=0;i<4;i++)box(desk,.6,.16,.035,'#b0976c',x,.24+i*.22,.46,.008);
    tube(desk,[[x-.27,.2,.48],[x+.26,1.03,.48]],.035,'#6c5940',5);
  }
  for(let i=0;i<4;i++)tube(desk,[[-1.4+i*.7,1.217,.37],[-1.22+i*.7,1.217,.27],[-1.28+i*.7,1.217,.08]],.009,'#67553d',6);
  for(const x of [-1.34,1.32])for(const z of [-.4,.4])cyl(desk,.021,.021,.015,'#655c4d',x,1.218,z,8);
  // A readable, open knight's novel is the first thing that arrives.
  const novel=group(desk,-.52,1.24,.03);novel.rotation.y=-.16;
  box(novel,1.0,.055,.71,'#a37658',0,0,0,.018);
  box(novel,.475,.045,.65,'#eadab5',-.25,.047,0,.01).rotation.z=.055;
  box(novel,.475,.045,.65,'#f1e2be',.25,.047,0,.01).rotation.z=-.055;
  const bookTexture=canvasTexture((ctx,w,h)=>{
    ctx.fillStyle='#efdfb8';ctx.fillRect(0,0,w,h);ctx.fillStyle='#786247';ctx.font='16px serif';ctx.fillText('THE KNIGHT',w*.1,h*.13);
    ctx.strokeStyle='#8d7857';ctx.lineWidth=2;
    for(let i=0;i<10;i++){ctx.beginPath();ctx.moveTo(w*.07,h*(.22+i*.055));ctx.lineTo(w*.43-(i%3)*7,h*(.22+i*.055));ctx.stroke();}
    ctx.fillStyle='#997b54';ctx.beginPath();ctx.ellipse(w*.73,h*.61,w*.13,h*.08,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.arc(w*.69,h*.36,w*.035,0,Math.PI*2);ctx.fill();ctx.fillRect(w*.675,h*.38,w*.045,h*.18);
    ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(w*.79,h*.65);ctx.lineTo(w*.82,h*.82);ctx.moveTo(w*.65,h*.65);ctx.lineTo(w*.61,h*.81);ctx.moveTo(w*.76,h*.6);ctx.lineTo(w*.84,h*.43);ctx.lineTo(w*.88,h*.46);ctx.moveTo(w*.7,h*.45);ctx.lineTo(w*.83,h*.2);ctx.stroke();
  },384,256);
  const bookMaterial=new THREE.MeshBasicMaterial({map:bookTexture});resources.add(bookMaterial);
  const bookPage=addMesh(novel,new THREE.PlaneGeometry(.92,.61),bookMaterial,0,.078,0,false);bookPage.rotation.x=-Math.PI/2;
  box(novel,.016,.008,.2,'#ba805f',.02,.08,.39,.002);
  cyl(desk,.075,.1,.12,'#53645b',.25,1.27,-.22,12);
  const quill=leaf(desk,.08,.55,'#d6c7a8',.25,1.33,-.22,-.5);quill.rotation.x=.2;
  const workChair=group(work,1.05,0,-1.28);
  for(let i=0;i<3;i++){const a=i*2.094; tube(workChair,[[Math.cos(a)*.32,.04,Math.sin(a)*.32],[Math.cos(a)*.22,.55,Math.sin(a)*.22]],.04,'#92724e',8);}
  cyl(workChair,.43,.41,.13,'#b29464',0,.64,0,40);

  // The first quest leaves practical, recognizable traces in the room.
  const knightGear=chapter(2,'树枝长矛和锅盔','一根树枝、一口小锅，也足够让他相信自己是骑士。');
  const gearStump=group(knightGear,-.72,0,-1.12);
  cyl(gearStump,.29,.35,.5,'#96764f',0,.31,0,12);cyl(gearStump,.32,.32,.04,'#b39a70',0,.58,0,32);
  const helmet=group(knightGear,-.72,.82,-1.12);helmet.rotation.x=Math.PI;
  const helmetMaterial=mat('#64736a',.78);
  addMesh(helmet,new THREE.CylinderGeometry(.25,.19,.19,24,1,true),helmetMaterial,0,.095,0);
  cyl(helmet,.19,.19,.025,helmetMaterial,0,.008,0,24);
  const helmetRim=addMesh(helmet,new THREE.TorusGeometry(.25,.018,7,32),mat('#a5ab87'),0,.19,0);helmetRim.rotation.x=Math.PI/2;
  for(const x of [-.27,.27]){const handle=addMesh(helmet,new THREE.TorusGeometry(.075,.018,7,18),helmetMaterial,x,.13,0);handle.rotation.y=Math.PI/2;}
  tube(helmet,[[-.14,.16,.21],[-.07,.08,.22],[.01,.13,.23],[.08,.05,.2]],.009,'#b6a177',10);
  box(helmet,.12,.055,.018,'#a0a487',-.1,.09,.224,.004).rotation.z=.3;
  for(const x of [-.145,-.055])ball(helmet,.012,.012,.008,'#514f43',x,.09,.24);
  const intactSpear=group(knightGear,-1.05,.07,-.3);intactSpear.rotation.z=-.16;
  tube(intactSpear,[[0,0,0],[.035,.8,.02],[0,1.7,0]],.028,'#a68a5c',20);
  const spearTip=leaf(intactSpear,.1,.32,'#baad79',0,1.62,0,0);
  for(let i=0;i<4;i++)cyl(intactSpear,.037,.037,.015,'#d4c394',0,1.55+i*.025,0,10);
  const cape=group(knightGear,-3.86,1.38,2.28);cape.rotation.y=Math.PI/2;
  const capeShape=new THREE.Shape();capeShape.moveTo(-.22,.65);capeShape.quadraticCurveTo(0,.72,.22,.65);capeShape.lineTo(.37,-.51);capeShape.quadraticCurveTo(0,-.66,-.37,-.51);capeShape.closePath();
  addMesh(cape,new THREE.ShapeGeometry(capeShape,20),mat('#aa8075',1,{side:THREE.DoubleSide}),0,0,0);
  ball(cape,.04,.04,.025,'#d4bc7e',0,.58,.03);
  const returnHome=chapter(4,'风车不是巨人','他带回一只小风车，也带回折断的长矛。');
  const windmill=group(returnHome,-1.0,.09,-2.32);
  cyl(windmill,.14,.24,.75,'#c1a273',0,.375,0,8);
  addMesh(windmill,new THREE.ConeGeometry(.24,.27,8),mat('#a68359'),0,.88,0);
  box(windmill,.11,.18,.018,'#88704e',0,.2,.225,.02);
  const sails=group(windmill,0,.77,.24);sails.rotation.z=.45;
  for(let i=0;i<4;i++){
    const sail=group(sails);sail.rotation.z=i*Math.PI/2;
    box(sail,.035,.53,.025,'#806c48',0,.23,0,.006);
    box(sail,.115,.3,.025,'#dfcda2',.055,.32,.015,.006);
    for(let j=0;j<3;j++)box(sail,.13,.012,.03,'#a28c61',.055,.22+j*.095,.02,.002);
  }
  ball(sails,.055,.055,.045,'#95774d',0,0,.04);
  const brokenSpear=group(returnHome,-.95,.1,-.16);brokenSpear.rotation.y=.35;
  tube(brokenSpear,[[-.04,0,-.42],[0,.02,.2]],.028,'#a68a5c',10);
  tube(brokenSpear,[[.17,.015,-.25],[.31,.015,.25]],.028,'#a68a5c',10);
  const brokenTip=leaf(brokenSpear,.1,.27,'#baad79',.31,.02,.23,0);brokenTip.rotation.x=Math.PI/2;
  for(let i=0;i<4;i++)box(brokenSpear,.085,.025,.025,'#e5dabc',-.01,.025,-.13+i*.04,.008);
  const bandage=cyl(soft,.1,.1,.12,'#eee2c1',-.44,.68,-1.1,24);bandage.rotation.z=Math.PI/2;

  // 05 — Small, imperfect stacks make the shelves feel lived in.
  const reading = chapter(9, '朋友寄来的信', '慢慢把喜欢的书搬进来。每一本，都有留在这里的理由。');
  const shelf = group(reading,-2.53,0,-2.78);
  shadow(shelf,0,0,2.2,1.3);
  for (const x of [-.87,.87]) box(shelf,.105,2.65,.6,'#ba9369',x,1.4,0,.02);
  tube(shelf,[[-.85,.25,-.29],[.8,2.65,-.29]],.045,'#806847',8);
  for (const [i,y] of [.2,.85,1.5,2.15,2.75].entries()){const board=box(shelf,1.84+(i%3)*.055,.095,.65,'#a88c63',(i%2)*.025,y,0,.008);board.rotation.z=(i%3-1)*.018;tube(shelf,[[-.7,y+.052,.31],[-.53,y+.052,.21],[-.59,y+.052,.12]],.008,'#69583e',6);}
  const bookColors=['#8e9f8a','#c88e6e','#e6d4ab','#a1b0b3','#806e5c','#aeac88'];
  for(let row=0;row<3;row++) for(let i=0;i<7;i++) {
    const h=.33+((i*7+row*3)%5)*.035;
    book(shelf,-.69+i*.17,.252+row*.65,.055,.12,h,.35,bookColors[(i+row)%6],i===6?-.12:0);
  }
  book(shelf,-.59,2.202,.05,.13,.35,.36,'#c28d6e');
  book(shelf,-.42,2.202,.05,.13,.41,.36,'#9ca78a',-.08);
  box(shelf,.43,.23,.3,'#ad9673',.45,2.36,.04,.015);tube(shelf,[[.45,2.22,-.11],[.45,2.51,-.11],[.45,2.51,.2],[.45,2.22,.2]],.012,'#ded0a4',8);
  box(reading,.36,.055,.48,'#c58e70',-1.04,.18,2.49,.012).rotation.y=.1;
  box(reading,.4,.06,.45,'#879a85',-1.04,.24,2.49,.012).rotation.y=-.12;

  const gallery=chapter(3,'第一次远行的地图','他把第一次远行的路线，认真画进一张地图。');
  const mapTexture=canvasTexture((ctx,w,h)=>{
    ctx.fillStyle='#dbc89c';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#a28a60';ctx.lineWidth=3;ctx.strokeRect(13,13,w-26,h-26);
    ctx.strokeStyle='#82916b';ctx.lineWidth=3;
    for(let i=0;i<8;i++){const x=35+(i*71)%(w-70),y=55+(i*39)%(h-100);ctx.beginPath();ctx.moveTo(x-12,y+18);ctx.lineTo(x,y-13);ctx.lineTo(x+12,y+18);ctx.stroke();}
    ctx.strokeStyle='#b4805d';ctx.setLineDash([7,7]);ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(w*.22,h*.78);ctx.bezierCurveTo(w*.75,h*.71,w*.21,h*.32,w*.73,h*.26);ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle='#796a4d';ctx.lineWidth=3;const x=w*.74,y=h*.28;ctx.beginPath();ctx.moveTo(x-12,y+37);ctx.lineTo(x-7,y);ctx.lineTo(x+7,y);ctx.lineTo(x+12,y+37);ctx.closePath();ctx.stroke();ctx.beginPath();ctx.moveTo(x-24,y-20);ctx.lineTo(x+24,y+20);ctx.moveTo(x+24,y-20);ctx.lineTo(x-24,y+20);ctx.stroke();
    ctx.fillStyle='#806e4f';ctx.font='15px serif';ctx.fillText('THE FIRST JOURNEY',w*.11,h*.12);
    ctx.beginPath();ctx.arc(w*.22,h*.78,7,0,Math.PI*2);ctx.fill();
  },320,384);
  const mapMaterial=new THREE.MeshBasicMaterial({map:mapTexture,transparent:true});resources.add(mapMaterial);
  const mapContext=mapTexture.image.getContext('2d'),mapClean=mapContext.getImageData(0,0,320,384);let mapDamaged=false;
  function damageMap(value){if(value===mapDamaged)return;mapDamaged=value;mapContext.putImageData(mapClean,0,0);if(value){
    mapContext.save();mapContext.globalCompositeOperation='destination-out';mapContext.beginPath();mapContext.moveTo(0,0);mapContext.lineTo(43,0);mapContext.lineTo(28,24);mapContext.lineTo(38,38);mapContext.lineTo(0,58);mapContext.fill();mapContext.beginPath();mapContext.moveTo(320,384);mapContext.lineTo(265,384);mapContext.lineTo(289,357);mapContext.lineTo(284,343);mapContext.lineTo(320,330);mapContext.fill();mapContext.restore();
    mapContext.strokeStyle='rgba(72,64,48,.65)';mapContext.lineWidth=3;mapContext.beginPath();mapContext.moveTo(0,205);mapContext.lineTo(92,192);mapContext.lineTo(143,216);mapContext.lineTo(157,200);mapContext.stroke();mapContext.fillStyle='rgba(83,74,51,.2)';mapContext.beginPath();mapContext.ellipse(256,305,42,29,.4,0,Math.PI*2);mapContext.fill();
  }mapTexture.needsUpdate=true;}
  const journeyMap=group(gallery,-3.87,2.45,.37);journeyMap.rotation.y=Math.PI/2;
  addMesh(journeyMap,new THREE.PlaneGeometry(1.35,1.6),mapMaterial,0,0,.02,false);
  for(const y of [-.83,.83]){const rod=cyl(journeyMap,.035,.035,1.51,'#9b7e50',0,y,.025,12);rod.rotation.z=Math.PI/2;}
  tube(journeyMap,[[-.58,.86,0],[0,1.03,0],[.58,.86,0]],.012,'#b49b6b',12);

  // 07 — Coffee, a tiny table, and absolutely nothing urgent.
  const coffee=chapter(11,'一张地图，两碗热汤','旧地图铺在桌上，两碗热汤陪着朋友听他讲旅途。');
  const table=group(coffee,.65,0,1.65);
  shadow(table,0,0,1.75,1.65);
  for(let i=0;i<4;i++){const oldDoor=box(table,1.44+(i%2)*.04,.1,.27,'#9b8058',(i%3)*.015,.62,-.42+i*.28,.008);oldDoor.rotation.y=(i-1.5)*.008;}for(let i=0;i<3;i++)tube(table,[[-.6+i*.45,.677,-.46],[-.49+i*.45,.677,-.31],[-.55+i*.45,.677,-.2]],.009,'#65533b',6);box(table,.08,.015,.18,'#5e6153',.62,.683,.21,.005);
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3+.2;const l=cyl(table,.045,.032,.55,'#a67c52',Math.cos(a)*.4,.32,Math.sin(a)*.4,12);l.rotation.z=Math.cos(a)*-.13;l.rotation.x=Math.sin(a)*.13;}
  // The old journey map is now useful as a tablecloth, under two bowls of soup.
  const cloth=addMesh(table,new THREE.PlaneGeometry(.8,.69),mapMaterial,0,.679,0,false);cloth.rotation.x=-Math.PI/2;cloth.rotation.z=.12;
  function soup(parent,x,z){
    const bowl=cyl(parent,.14,.08,.105,'#ddc69b',x,.746,z,32);
    cyl(parent,.118,.118,.012,'#c99758',x,.802,z,32);
    for(let i=0;i<3;i++)ball(parent,.015,.006,.01,'#7c9364',x+Math.cos(i*2.4)*.055,.812,z+Math.sin(i*2.4)*.055);
    const steam=tube(parent,[[x,.83,z],[x+.025,.94,z],[x-.015,1.07,z]],.008,new THREE.MeshBasicMaterial({color:'#fff7e7',transparent:true,opacity:.35,depthWrite:false}),12);resources.add(steam.material);animated.push({type:'steam',mesh:steam,phase:x*3});
  }
  soup(table,-.22,-.1);soup(table,.24,.12);
  mug(table,-.25,.68,.3,'#a3af89');mug(table,.29,.68,-.27,'#dfc99c');

  // 08 — Bottles of gathered starlight, pressed leaves and growing crystals.
  const collecting=chapter(9,'朋友带来的小礼物','把森林里的小小奇遇，装进玻璃瓶和记忆里。');
  function potion(parent,x,y,z,color,scale=1){
    const g=group(parent,x,y,z);g.scale.setScalar(scale);
    const glass=mat(color,.3,{metalness:.05,emissive:color,emissiveIntensity:.13});
    ball(g,.13,.18,.13,glass,0,.17,0);cyl(g,.055,.07,.16,glass,0,.37,0);
    cyl(g,.059,.059,.065,'#a78655',0,.47,0,12);tube(g,[[-.07,.34,0],[0,.31,.073],[.07,.34,0]],.013,'#d3bd87',12);
  }
  function crystal(parent,x,y,z,color,scale=1){
    const g=group(parent,x,y,z);g.scale.setScalar(scale);
    const m=mat(color,.4,{emissive:color,emissiveIntensity:.25});
    cyl(g,.11,.13,.36,m,0,.18,0,5);addMesh(g,new THREE.ConeGeometry(.11,.23,5),m,0,.475,0);
  }
  potion(collecting,1.65,1.24,-2.5,'#9ab9ae',1.1);potion(collecting,1.96,1.24,-2.65,'#c4aec7',.8);potion(collecting,2.25,1.24,-2.7,'#d8bc7d',.7);
  const tray=cyl(collecting,.31,.31,.045,'#ae925e',2.22,1.25,-2.43,40);
  crystal(collecting,2.2,1.27,-2.42,'#b3b8d1',.65);crystal(collecting,2.4,1.27,-2.45,'#c8b8d8',.4);
  potion(collecting,-2.17,2.81,-2.77,'#a8bea1',.7);
  crystal(collecting,-2.8,2.81,-2.77,'#c0b7d4',.7);


  const letters=group(collecting,-1.05,2.5,-3.07);
  tube(letters,[[-.4,.39,0],[0,.33,0],[.4,.39,0]],.009,'#b7a47c',16);
  for(let i=0;i<3;i++){
    const letter=group(letters,(i-1)*.29,.15-(i%2)*.1,.02);letter.rotation.z=(i-1)*-.1;
    box(letter,.25,.32,.018,['#e9d7b3','#d7d5b6','#e3c6b5'][i],0,0,0,.007);
    for(let j=0;j<4;j++)box(letter,.14-(j%2)*.025,.008,.006,'#9b8c6b',0,.06-j*.034,.013,.001);
    ball(letter,.024,.024,.009,'#b78069',.06,-.1,.016);
    box(letter,.035,.07,.025,'#a48e64',0,.18,.015,.006);
  }
  // 09 — A sleeping cat (with a gently breathing belly).
  const pets=chapter(6,'被带回家的小猫','它选中了最暖的地方。从今天起，这也是它的家。');
  const catBed=group(pets,.05,0,2.75);
  shadow(catBed,0,0,1.4,1.1);
  const basket=cyl(catBed,.48,.42,.13,'#b8a07e',0,.14,0,48);basket.scale.z=.8;
  const edge=addMesh(catBed,new THREE.TorusGeometry(.42,.06,10,48),mat('#c4ae8c'),0,.22,0);edge.rotation.x=Math.PI/2;edge.scale.y=.8;
  const cushion=ball(catBed,.4,.075,.31,'#ede1c8',0,.23,0);
  const cat=group(catBed,0,.29,0);cat.rotation.y=-.5;
  const body=ball(cat,.29,.15,.21,'#c8996d',.035,.06,0);
  ball(cat,.16,.15,.14,'#d3aa7e',-.2,.105,.055);
  const ear1=addMesh(cat,new THREE.ConeGeometry(.065,.14,3),mat('#c7986f'),-.27,.255,.015);ear1.rotation.z=.15;
  const ear2=addMesh(cat,new THREE.ConeGeometry(.065,.14,3),mat('#c7986f'),-.13,.255,.03);ear2.rotation.z=-.15;
  ball(cat,.025,.018,.018,'#a16f59',-.225,.105,.189);
  tube(cat,[[-.27,.143,.177],[-.24,.135,.189],[-.215,.143,.185]],.007,'#705b45',8);
  tube(cat,[[-.17,.147,.177],[-.145,.139,.183],[-.125,.147,.174]],.007,'#705b45',8);
  tube(cat,[[.22,.05,-.06],[.3,.03,.1],[.14,.02,.23],[-.04,.03,.18]],.055,'#b98760',20);
  animated.push({type:'cat',mesh:body});

  // 10 — Golden mushroom lanterns give the room its own tiny sunset.
  const lamps=chapter(10,'点亮蘑菇灯','蘑菇帽下藏着暖光。天黑了，小屋才刚刚醒来。');
  const standing=mushroom(lamps,3.3,0,.05,2.05,'#cba06c',true);
  tube(lamps,[[3.03,.08,.06],[3.09,.63,.05],[3.04,1.23,.04],[3.26,1.35,.04]],.035,'#a68a5c',20);
  for(let i=0;i<6;i++)cyl(lamps,.058,.058,.025,'#d4c394',3.08,.54+i*.03,.05,10);
  const lampSpearTip=leaf(lamps,.1,.27,'#baad79',3.05,1.04,.04,-.4);
  const lampLight=new THREE.PointLight('#ffd08c',0,5,1.8);lampLight.position.set(3.3,1.25,.05);lamps.add(lampLight);lights.push({light:lampLight,month:10,power:6});
  const bedside=group(lamps,-.82,0,-.75);
  cyl(bedside,.33,.39,.5,'#95744e',0,.3,0,12);cyl(bedside,.37,.37,.05,'#b49a6f',0,.575,0,40);
  mushroom(bedside,0,.61,0,.68,'#c99d72',true);
  const bedsideLight=new THREE.PointLight('#ffdca2',0,3,2);bedsideLight.position.set(-.82,1,-.75);lamps.add(bedsideLight);lights.push({light:bedsideLight,month:10,power:3});
  mushroom(lamps,2.95,.06,2.87,.55,'#d2aa82',true);mushroom(lamps,3.35,.06,2.93,.38,'#d4b291',true);

  // 11 — Layered fabric adds the last little bit of softness.
  const textiles=chapter(7,'披风里的好梦','加一条毯子，再多放两个抱枕。冬天来了，也只想窝在这里。');
  const blanket=group(textiles,-2.35,0,.5);
  box(blanket,2.22,.035,.9,'#aa8075',0,.59,1.1,.012);
  box(blanket,.045,.25,.9,'#a77970',1.08,.47,1.1,.012);
  box(blanket,.41,.014,.32,'#b9a07e',.35,.617,1.12,.003).rotation.y=.13;
  for(let i=0;i<7;i++)tube(blanket,[[.16+i*.06,.63,.94],[.19+i*.06,.63,1.0]],.006,'#695d49',3);
  for(let i=0;i<11;i++)tube(blanket,[[-1.02+i*.2,.61,1.54],[-.99+i*.2,.57,1.62],[-1.02+i*.2,.54,1.66]],.011,'#c1a18d',5);
  // The same faded cape now keeps the rescued cat warm.
  box(textiles,.77,.025,.59,'#aa8075',.05,.255,2.75,.055);
  for(let i=0;i<5;i++)box(textiles,.018,.025,.59,'#c6a294',-.22+i*.14,.272,2.75,.003);
  const slippers=group(textiles,-.93,.08,1.7);
  for(const x of [0,.28]){const slipper=ball(slippers,.105,.045,.22,'#d8c4a1',x,.04,0);box(slippers,.17,.08,.21,'#e8d9bd',x,.08,-.05,.06);}

  // 12 — A string of lights, a curtain, and a room full of little stories.
  const final=chapter(12,'终于，是家的模样','没有一夜之间的完美。只是把喜欢的生活，一点一点搬进房间。');
  const wirePoints=[];
  for(let i=0;i<=36;i++){
    const x=-3.65+i*7.3/36;
    const y=3.5-.28*Math.sin((i/36)*Math.PI);
    wirePoints.push([x,y,-3.04]);
    if(i%3===0){
      tube(final,[[x,y,-3.04],[x,y-.1,-3.04]],.009,'#a19c78',4);
      const bulbMat=new THREE.MeshStandardMaterial({color:'#fff0be',emissive:'#ffd183',emissiveIntensity:.9,roughness:.4});resources.add(bulbMat);
      ball(final,.045,.062,.045,bulbMat,x,y-.15,-3.04);
      animated.push({type:'bulb',mesh:bulbMat,phase:i*.6});
    }
  }
  tube(final,wirePoints,.012,'#979976',60);
  for(const side of [-.69,3.16]){
    const vine=[];for(let i=0;i<9;i++){const y=3.4-i*.2,x=side+Math.sin(i*.8)*.09;vine.push([x,y,-2.93]);const l=leaf(final,.14,.35,i%2?'#98aa71':'#7e9966',x,y,-2.91,i%2?.8:-.8);}
    tube(final,vine,.016,'#9c9e67',30);
  }
  const fairyLight=new THREE.PointLight('#ffe1a2',0,7,2);fairyLight.position.set(0,3,-2.8);final.add(fairyLight);lights.push({light:fairyLight,month:12,power:3});

  const ambient = new THREE.HemisphereLight('#fff0cd','#839076',2.15);scene.add(ambient);
  const key = new THREE.DirectionalLight('#ffe4b3',3.1);key.position.set(-1,9,5);scene.add(key);
  key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-7;key.shadow.camera.right=7;key.shadow.camera.top=7;key.shadow.camera.bottom=-7;key.shadow.camera.near=.5;key.shadow.camera.far=25;key.shadow.normalBias=.035;key.shadow.bias=-.00015;key.shadow.radius=5;
  key.target.position.set(0,0,0);scene.add(key.target);
  const fill=new THREE.DirectionalLight('#c2d6c4',1.2);fill.position.set(5,5,-3);scene.add(fill);

  // Low-contrast drifting motes bring the otherwise still room to life.
  const motePositions=new Float32Array(48*3);
  for(let i=0;i<48;i++){motePositions[i*3]=Math.sin(i*24.3)*3.8;motePositions[i*3+1]=.3+(i*1.13)%3.3;motePositions[i*3+2]=Math.cos(i*6.7)*2.9;}
  const moteGeometry=new THREE.BufferGeometry();moteGeometry.setAttribute('position',new THREE.BufferAttribute(motePositions,3));resources.add(moteGeometry);
  const glowTexture=canvasTexture((ctx,w,h)=>{
    const g=ctx.createRadialGradient(w/2,h/2,1,w/2,h/2,w/2);g.addColorStop(0,'rgba(255,247,185,1)');g.addColorStop(.2,'rgba(255,233,150,.85)');g.addColorStop(.5,'rgba(249,214,130,.24)');g.addColorStop(1,'rgba(249,214,130,0)');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  },64,64);
  const moteMat=new THREE.PointsMaterial({color:'#ffe6a5',map:glowTexture,size:.13,transparent:true,opacity:.8,depthWrite:false,blending:THREE.AdditiveBlending});resources.add(moteMat);
  const motes=new THREE.Points(moteGeometry,moteMat);room.add(motes);

  const paperTexture=canvasTexture((ctx,w,h)=>{
    ctx.fillStyle='#f8f5e8';ctx.fillRect(0,0,w,h);
    for(let i=0;i<2400;i++){ctx.fillStyle=i%2?'rgba(105,100,74,.09)':'rgba(255,255,248,.5)';ctx.fillRect((i*73.3)%w,(i*127.7)%h,.8,1.4);}
    for(let i=0;i<70;i++){ctx.strokeStyle='rgba(114,104,79,.035)';ctx.beginPath();ctx.moveTo((i*37)%w,(i*91)%h);ctx.lineTo((i*37)%w+8,(i*91)%h+3);ctx.stroke();}
  },256,256);
  paperTexture.wrapS=paperTexture.wrapT=THREE.RepeatWrapping;paperTexture.repeat.set(3,2);
  wallMaterial.map=paperTexture;wallMaterial.needsUpdate=true;backMaterial.map=paperTexture;backMaterial.needsUpdate=true;
  const outlineMaterial=new THREE.LineBasicMaterial({color:'#5e5139',transparent:true,opacity:.22});resources.add(outlineMaterial);
  const outlineTargets=[];
  room.traverse(object=>{if(!object.isMesh || !object.geometry || object.geometry.type!=='BoxGeometry')return;const p=object.geometry.parameters;if(p.width>1 || p.height>1)outlineTargets.push(object);});
  for(const mesh of outlineTargets){const geo=new THREE.EdgesGeometry(mesh.geometry,35);resources.add(geo);mesh.add(new THREE.LineSegments(geo,outlineMaterial));}
  // One small paper-winged butterfly drifts above the moss carpet.
  const butterfly=group(final,1.25,1.8,.65);
  for(const side of [-1,1]){
    const wing=leaf(butterfly,.16,.32,'#c7b7ce',0,0,0,side*.9);wing.rotation.y=side*.3;wing.userData.side=side;
    animated.push({type:'wing',mesh:wing,phase:side});
  }
  tube(butterfly,[[0,-.06,.01],[0,.18,.01]],.012,'#8c7864',6);
  animated.push({type:'butterfly',mesh:butterfly});

  // Paper-cut actors carry the story: a hopeful young elf and a passing traveler.
  // Their flat, irregular outlines deliberately read as drawn puppets, not toys.
  function paperPiece(parent,points,color,z=0){
    const shape=new THREE.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
    return addMesh(parent,new THREE.ShapeGeometry(shape),mat(color,1,{side:THREE.DoubleSide}),0,0,z);
  }
  function elfActor(cloakColor,traveler=false){
    const actor=group(room);actor.visible=false;
    const body=group(actor);
    const ink='#554f43',skin=traveler?'#d5bb92':'#e2c6a0';
    paperPiece(body,[[-.18,.47],[-.15,.08],[-.23,.035],[-.22,-.015],[-.02,-.015],[.015,.46]],ink,.012);
    paperPiece(body,[[.02,.45],[.08,.04],[.05,-.025],[.28,-.025],[.26,.03],[.18,.11],[.18,.48]],ink,.014);
    const cloak=paperPiece(body,[[-.14,1.02],[-.31,.83],[-.41,.25],[-.28,.2],[-.16,.24],[-.03,.18],[.1,.24],[.22,.2],[.35,.27],[.26,.88],[.12,1.02]],cloakColor,.02);
    tube(body,[[-.1,.94],[-.18,.68],[-.21,.31]].map(([x,y])=>[x,y,.038]),.009,'#c7a68c',10);
    tube(body,[[.1,.92,.04],[.16,.65,.04],[.2,.31,.04]],.008,'#bca88b',10);
    paperPiece(body,[[-.25,.86],[-.38,.56],[-.31,.47],[-.24,.53],[-.13,.86]],cloakColor,.05);
    paperPiece(body,[[.2,.87],[.4,.72],[.36,.62],[.28,.64],[.1,.81]],cloakColor,.05);
    paperPiece(body,[[.36,.73],[.43,.71],[.45,.65],[.38,.61],[.34,.65]],skin,.06);
    paperPiece(body,[[-.32,.51],[-.28,.52],[-.25,.46],[-.28,.4],[-.35,.43]],skin,.06);
    const head=group(body,0,1.08,.045);
    const faceShape=new THREE.Shape();faceShape.moveTo(-.13,.12);faceShape.quadraticCurveTo(-.18,-.02,-.07,-.12);faceShape.quadraticCurveTo(.1,-.16,.16,-.025);faceShape.lineTo(.2,.005);faceShape.lineTo(.15,.04);faceShape.quadraticCurveTo(.15,.17,-.13,.12);
    addMesh(head,new THREE.ShapeGeometry(faceShape,24),mat(skin,1,{side:THREE.DoubleSide}));
    paperPiece(head,[[-.13,.05],[-.29,.15],[-.18,-.03],[-.1,-.02]],skin,.005);
    paperPiece(head,[[.13,.06],[.27,.15],[.2,-.01],[.1,-.035]],skin,.005);
    paperPiece(head,[[-.17,.06],[-.14,.2],[.09,.24],[.17,.1],[.05,.12],[.01,.02],[-.03,.1],[-.08,.06]],traveler?'#877154':'#85704f',.013);
    paperPiece(head,[[-.24,.13],[-.12,.3],[.01,.53],[.05,.35],[.22,.21],[.2,.12],[.01,.15]],traveler?'#6f8966':'#8c9c68',.022);
    tube(head,[[-.23,.14,.032],[0,.17,.032],[.21,.13,.032]],.012,'#c3b584',12);
    tube(head,[[.065,.005,.035],[.09,.003,.035]],.009,ink,4);
    tube(head,[[.06,-.07,.035],[.105,-.075,.035]],.006,'#a17b64',4);
    if(traveler){
      paperPiece(body,[[-.23,.7],[-.42,.73],[-.44,.43],[-.28,.39]],'#a78d64',.06);
      tube(body,[[-.2,.94,.07],[.23,.42,.07]],.025,'#bba579',10);
      tube(body,[[.45,.05,.04],[.46,.55,.04],[.42,1.19,.04]],.022,'#8d7552',16);
    }
    shadow(actor,0,0,.88,.56,.07,.45);
    return {actor,body,head,cloak};
  }
  const hero=elfActor('#a57769');
  const traveler=elfActor('#67816e',true);
  const heroPos=new THREE.Vector3(),travelerPos=new THREE.Vector3();
  const actorBeats=[
    {p:0,hero:[.2,.06,-.75],friend:[2.7,.06,.3],slump:0},
    {p:3,hero:[.2,.06,-.75],friend:[2.7,.06,.3],slump:0},
    {p:4,hero:[-.44,.06,.3],friend:[2.7,.06,.3],slump:1},
    {p:5,hero:[-.1,.06,.35],friend:[1.25,.06,.45],slump:.35},
    {p:6,hero:[-.45,.06,1.8],friend:[1.9,.06,1.3],slump:.32},
    {p:7,hero:[-.45,.06,1.8],friend:[1.9,.06,1.3],slump:.23},
    {p:8,hero:[.15,.06,-.35],friend:[1.9,.06,1.3],slump:.12},
    {p:9,hero:[.1,.06,.5],friend:[1.8,.06,1.0],slump:0},
    {p:10,hero:[.05,.06,.8],friend:[1.85,.06,1.6],slump:0},
    {p:11,hero:[-.12,.06,1.65],friend:[1.83,-.05,1.67],slump:.08},
    {p:12,hero:[-.12,.06,1.65],friend:[1.83,-.05,1.67],slump:.08},
  ];
  const friendshipLight=new THREE.PointLight('#ffc279',0,5.5,1.7);friendshipLight.position.set(.65,1.8,.65);scene.add(friendshipLight);
  // In the young knight's imagination, the windmill throws a giant's shadow.
  const giantShadow=group(room,-3.875,1.55,.25);giantShadow.rotation.y=Math.PI/2;
  const giantShadowMaterial=new THREE.MeshBasicMaterial({color:'#384954',transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide});resources.add(giantShadowMaterial);
  function shadowPiece(points,parent=giantShadow){const shape=new THREE.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();const mesh=addMesh(parent,new THREE.ShapeGeometry(shape),giantShadowMaterial,0,0,0,false);mesh.receiveShadow=false;return mesh;}
  shadowPiece([[-.45,-1.42],[-.22,.4],[0,.68],[.22,.4],[.45,-1.42]]);
  const giantArms=group(giantShadow,0,.4,.005);
  for(let i=0;i<4;i++){const blade=group(giantArms);blade.rotation.z=i*Math.PI/2;shadowPiece([[-.07,.03],[-.07,1.17],[-.24,1.17],[-.23,.58],[.02,.58],[.07,.03]],blade);}
  giantShadow.visible=false;

  const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
  let pointerDown=null;
  function down(event){pointerDown={x:event.clientX,y:event.clientY};}
  function up(event){
    if(!pointerDown || Math.hypot(event.clientX-pointerDown.x,event.clientY-pointerDown.y)>6){pointerDown=null;return;}
    pointerDown=null;
    const bounds=renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX-bounds.left)/bounds.width)*2-1,-((event.clientY-bounds.top)/bounds.height)*2+1);
    raycaster.setFromCamera(pointer,camera);
    const intersections=raycaster.intersectObjects(selectable.filter(g=>g.visible && g.scale.x>.7),true);
    let info=null;
    for(const hit of intersections){let p=hit.object;while(p&&!p.userData.info)p=p.parent;if(p){info=p.userData.info;break;}}
    onSelect?.(info);
  }
  renderer.domElement.addEventListener('pointerdown',down);
  renderer.domElement.addEventListener('pointerup',up);

  // Illustration renderer replaces the physically rendered final image.
  const painterly=createPainterly(renderer,scene,camera);
  function resize(){
    const width=container.clientWidth||800,height=container.clientHeight||600,aspect=width/height;
    const heightSpan=Math.max(10.6,11.9/aspect);
    camera.left=-heightSpan*aspect/2;camera.right=heightSpan*aspect/2;camera.top=heightSpan/2;camera.bottom=-heightSpan/2;
    camera.updateProjectionMatrix();renderer.setSize(width,height,false);painterly.resize(width,height);
  }
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(container);resize();
  const lightBeats=[
    {p:0,key:'#e5e3ca',sky:'#e0e5de',wall:'#8c9d8b',ambient:2.8,direct:1.55,warm:-.1,sat:.66,blue:0,lamp:0},
    {p:1,key:'#ffe3ae',sky:'#f2e6c5',wall:'#929e7b',ambient:2.7,direct:2.05,warm:.7,sat:.78,blue:0,lamp:0},
    {p:3,key:'#ffe0a0',sky:'#f3dfb0',wall:'#969e77',ambient:2.65,direct:2.3,warm:.9,sat:.83,blue:0,lamp:0},
    {p:4,key:'#b9d0df',sky:'#b2c4dc',wall:'#7d9698',ambient:1.3,direct:.48,warm:-.8,sat:.55,blue:1,lamp:0},
    {p:5,key:'#e5d9bd',sky:'#c8d1d6',wall:'#899a8a',ambient:2.5,direct:1.55,warm:.1,sat:.7,blue:.35,lamp:.1},
    {p:7,key:'#f5dbaf',sky:'#d7dcce',wall:'#8e9c7d',ambient:2.55,direct:1.9,warm:.5,sat:.76,blue:0,lamp:.2},
    {p:8,key:'#e4e7b5',sky:'#d7e6bc',wall:'#8caa79',ambient:2.65,direct:2.05,warm:.3,sat:.87,blue:0,lamp:.15},
    {p:9,key:'#eddbbe',sky:'#c6c6d5',wall:'#8d9a80',ambient:2.5,direct:1.7,warm:.4,sat:.8,blue:0,lamp:.3},
    {p:10,key:'#f4d4ac',sky:'#a8b1d0',wall:'#91927f',ambient:1.9,direct:1.25,warm:.75,sat:.82,blue:0,lamp:.65},
    {p:12,key:'#ffdda9',sky:'#a1a6ca',wall:'#9a9c82',ambient:1.85,direct:1.2,warm:.95,sat:.85,blue:0,lamp:.9},
  ];
  lightBeats.forEach(b=>{b.key=new THREE.Color(b.key);b.sky=new THREE.Color(b.sky);b.wall=new THREE.Color(b.wall);});
  let storyLight=0;
  const lightColor=new THREE.Color(),skyColor=new THREE.Color(),wallColor=new THREE.Color();
  // A few drawn rain streaks belong to the defeat, and disappear as warmth returns.
  const rainMaterial=new THREE.LineBasicMaterial({color:'#c4d5e0',transparent:true,opacity:0});resources.add(rainMaterial);
  const rainPoints=[];
  for(let i=0;i<24;i++){const x=-.38+(i*.37)%3.25,y=1.58+(i*.29)%1.4;rainPoints.push(new THREE.Vector3(x,y,-3.07),new THREE.Vector3(x-.045,y-.18,-3.07));}
  const rainGeometry=new THREE.BufferGeometry().setFromPoints(rainPoints);resources.add(rainGeometry);
  const rain=new THREE.LineSegments(rainGeometry,rainMaterial);room.add(rain);
  function frame(now){
    if(disposed)return;
    const dt=Math.min((now-lastTime)/1000,.04);lastTime=now;elapsed+=dt;
    storyLight+=(progress-storyLight)*Math.min(1,dt*2.5);
    let beatIndex=0;while(beatIndex<lightBeats.length-2&&storyLight>lightBeats[beatIndex+1].p)beatIndex++;
    const from=lightBeats[beatIndex],to=lightBeats[beatIndex+1];
    const phase=THREE.MathUtils.smoothstep(storyLight,from.p,to.p);
    const blend=name=>THREE.MathUtils.lerp(from[name],to[name],phase);
    const lanternGlow=Math.max(blend('lamp'),night?.9:0);
    nightMix+=(lanternGlow-nightMix)*Math.min(1,dt*2.5);
    for(const entry of revealGroups){
      const target=THREE.MathUtils.smoothstep(progress,entry.month-.85,entry.month-.08);
      const force=(target-entry.scale)*75-entry.velocity*13;
      entry.velocity+=force*dt;entry.scale+=entry.velocity*dt;
      if(reducedMotion){entry.scale=target;entry.velocity=0;}
      if(Math.abs(entry.scale-target)<.0001 && Math.abs(entry.velocity)<.001){entry.scale=target;entry.velocity=0;}
      const s=Math.max(.0001,entry.scale);entry.g.scale.setScalar(s);entry.g.position.y=(1-s)*.55;
      entry.g.visible=s>.003;
    }
    let actorIndex=0;while(actorIndex<actorBeats.length-2&&storyLight>actorBeats[actorIndex+1].p)actorIndex++;
    const actorFrom=actorBeats[actorIndex],actorTo=actorBeats[actorIndex+1],actorT=THREE.MathUtils.smoothstep(storyLight,actorFrom.p,actorTo.p);
    heroPos.fromArray(actorFrom.hero).lerp(new THREE.Vector3(...actorTo.hero),actorT);travelerPos.fromArray(actorFrom.friend).lerp(new THREE.Vector3(...actorTo.friend),actorT);
    hero.actor.position.copy(heroPos);traveler.actor.position.copy(travelerPos);
    const heroScale=THREE.MathUtils.smoothstep(progress,.12,.65),friendScale=THREE.MathUtils.smoothstep(progress,4.15,4.85);
    hero.actor.visible=heroScale>.01;hero.actor.scale.setScalar(Math.max(.001,heroScale)*1.12);
    traveler.actor.visible=friendScale>.01;traveler.actor.scale.setScalar(Math.max(.001,friendScale)*1.1);
    hero.actor.rotation.y=controls.getAzimuthalAngle()+.05;traveler.actor.rotation.y=controls.getAzimuthalAngle()-.12;
    const slump=THREE.MathUtils.lerp(actorFrom.slump,actorTo.slump,actorT);
    hero.body.rotation.z=-slump*.42;hero.head.rotation.z=-slump*.36;hero.body.scale.y=1-slump*.23;
    traveler.head.rotation.z=progress<6?-.13:.05;
    const fearful=THREE.MathUtils.smoothstep(progress,1.15,1.85)*(1-THREE.MathUtils.smoothstep(progress,4.1,4.8));
    giantShadow.visible=fearful>.01;giantShadowMaterial.opacity=fearful*(.16+blend('blue')*.2);
    giantShadow.scale.setScalar(1+blend('blue')*.16);giantArms.rotation.z=.38+(reducedMotion?0:elapsed*.1);
    friendshipLight.intensity=THREE.MathUtils.smoothstep(progress,4.15,5.1)*(1-THREE.MathUtils.smoothstep(progress,7.1,8))*3.3;
    damageMap(progress>=3.15);
    intactSpear.visible=progress<3.15;
    journeyMap.visible=progress<10.15;
    brokenSpear.visible=progress<9.15;
    cape.visible=progress<6.15;
    const helmetPlanter=THREE.MathUtils.smoothstep(progress,7.15,7.85);
    helmet.rotation.x=Math.PI*(1-helmetPlanter);helmet.position.y=.82-.2*helmetPlanter;
    for(const a of reducedMotion?[]:animated){
      if(a.type==='wing')a.mesh.rotation.y=a.phase*(.4+Math.sin(elapsed*5)*.5);
      if(a.type==='butterfly'){a.mesh.position.y=1.8+Math.sin(elapsed*.8)*.15;a.mesh.position.x=1.25+Math.sin(elapsed*.45)*.3;}
      if(a.type==='plant')a.mesh.rotation.z=a.base+Math.sin(elapsed*.7+a.phase)*.012;
      if(a.type==='steam'){a.mesh.position.y=(Math.sin(elapsed*1.7+a.phase)+1)*.025;a.mesh.material.opacity=.17+(Math.sin(elapsed*1.7+a.phase)+1)*.09;}
      if(a.type==='record')a.mesh.rotation.y=elapsed*.2;
      if(a.type==='cat')a.mesh.scale.y=.15*(1+Math.sin(elapsed*1.55)*.025);
      if(a.type==='bulb')a.mesh.emissiveIntensity=.55+nightMix*.8+Math.sin(elapsed*1.2+a.phase)*.12;
    }
    for(const a of lights)a.light.intensity=a.power*(.1+nightMix*1.15)*THREE.MathUtils.smoothstep(progress,a.month-.8,a.month);
    lightColor.copy(from.key).lerp(to.key,phase);key.color.copy(lightColor);
    skyColor.copy(from.sky).lerp(to.sky,phase);skyMaterial.color.copy(skyColor);
    wallColor.copy(from.wall).lerp(to.wall,phase);backMaterial.color.copy(wallColor);
    ambient.intensity=blend('ambient');key.intensity=blend('direct');fill.intensity=.9;
    fill.color.set(blend('blue')>.4?'#b2c6d5':'#d8ddc9');
    rainMaterial.opacity=blend('blue')*.42;rain.position.y=reducedMotion?0:-((elapsed*.11)%.13);
    sunPatchMaterial.opacity=.045*(1-blend('blue'));
    motes.rotation.y=reducedMotion?0:Math.sin(elapsed*.08)*.025;
    for(let i=0;i<48;i++)motePositions[i*3+1]=.3+((i*1.13+(reducedMotion?0:elapsed)*.025)%3.3);
    moteGeometry.attributes.position.needsUpdate=true;
    controls.update();painterly.render({warmth:blend('warm'),saturation:blend('sat'),exposure:1.08-blend('blue')*.4,melancholy:blend('blue')});
    if(!ready){ready=true;onReady?.();}
    raf=requestAnimationFrame(frame);
  }
  raf=requestAnimationFrame(frame);

  return {
    setProgress(value){progress=THREE.MathUtils.clamp(Number(value)||0,0,12);},
    setNight(value){night=Boolean(value);},
    resetView(){controls.autoRotate=false;camera.position.copy(initialPosition);controls.target.set(0,1.6,0);controls.update();},
    setAutoRotate(value){controls.autoRotate=Boolean(value);},
    dispose(){
      disposed=true;cancelAnimationFrame(raf);resizeObserver.disconnect();controls.dispose();
      renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',up);
      scene.traverse(object=>{if(object.geometry)resources.add(object.geometry);if(object.material){const list=Array.isArray(object.material)?object.material:[object.material];list.forEach(m=>resources.add(m));}});
      resources.forEach(resource=>resource.dispose?.());materials.forEach(material=>material.dispose());painterly.dispose();renderer.dispose();renderer.domElement.remove();
    },
  };
}
