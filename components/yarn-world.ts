import * as T from "three";
import { anchors, folioCardPoint, folioTabs, frameCamera, recapAnchors, rowCenters, sceneWeights, smooth,
  calendarX, transitionHandle, yarnColors, yarnCurves, type Project, type YarnFrame, type YarnRenderer } from "./yarn-shapes";
import { campusMiniature } from "./campus-miniature";
import { studyFolio } from "./study-folio";

function pathsGeometry() {
  const geometry = new T.BufferGeometry(), indices: number[] = [], points = yarnCurves[0][0].length, sides = 7;
  const total = points * sides * yarnCurves.length;
  const address = new Float32Array(total * 3);
  for (let phase = 0; phase < 3; phase++) {
    const positions = new Float32Array(total * 3), normals = new Float32Array(total * 3);
    for (const [i, stages] of yarnCurves.entries()) {
      const path = stages[phase].map(point => new T.Vector3(...point));
      const tangent = new T.Vector3(), side = new T.Vector3(), normal = new T.Vector3(), vertical = new T.Vector3(0, 1, 0);
      for (let k = 0; k < points; k++) {
        tangent.copy(path[Math.min(points - 1, k + 1)]).sub(path[Math.max(0, k - 1)]).normalize();
        side.crossVectors(tangent, vertical).normalize();
        for (let j = 0; j < sides; j++) {
          const angle = j * Math.PI * 2 / sides, index = (i * points + k) * sides + j;
          normal.copy(vertical).multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
          normal.toArray(normals, index * 3);
          const taper = .63 + .37 * Math.sin(Math.PI * k / (points - 1));
          normal.multiplyScalar(taper * (phase === 2 ? .057 : .041)).add(path[k]).toArray(positions, index * 3);
          if (phase !== 0) continue;
          address.set([k / (points - 1), j / sides, i], index * 3);
          if (k < points - 1) {
            const next = index - j + (j + 1) % sides;
            indices.push(index, next, index + sides, next, next + sides, index + sides);
          }
        }
      }
    }
    const suffix = ["", "Calendar", "Comparison"][phase];
    geometry.setAttribute(`position${suffix}`, new T.BufferAttribute(positions, 3));
    geometry.setAttribute(`normal${suffix}`, new T.BufferAttribute(normals, 3));
  }
  geometry.setAttribute("address", new T.BufferAttribute(address, 3));
  geometry.setIndex(indices);
  return geometry;
}

const vertex = /* glsl */ `
attribute vec3 positionCalendar, normalCalendar, positionComparison, normalComparison, address;
uniform float progress;
varying vec3 vAddress, vNormal;
varying float vMoving, vOpen;
void main() {
  float stepAt = mod(address.z,7.0)/6.0;
  float a = smoothstep(stepAt*.18,.79+stepAt*.21,progress);
  float b = smoothstep(1.0+(1.0-stepAt)*.16,1.84+(1.0-stepAt)*.16,progress);
  vec3 point = mix(mix(position,positionCalendar,a),positionComparison,b);
  vMoving = max(sin(a*3.14159),sin(b*3.14159));
  vOpen = smoothstep(.70,.98,a);
  point.y += vMoving * (.11 + .10*sin(address.x*3.14159));
  vNormal = normalize(mix(mix(normal,normalCalendar,a),normalComparison,b)+vec3(.0001));
  vAddress = address;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(point,1.0);
}`;

const fragment = /* glsl */ `
uniform vec3 colors[4];
uniform vec3 idleInk;
uniform float progress, selected, skill;
uniform float states[28], currentMarks[28];
varying vec3 vAddress, vNormal;
varying float vMoving, vOpen;
void main() {
  int id = int(vAddress.z+.5);
  float compare = smoothstep(1.62,2.0,progress);
  vec3 ink = colors[id/7];
  float status = max(0.0,states[id]);
  float filled = .47 + .15*status;
  if (states[id] < 0.0) filled = mix(.25,filled,compare);
  if (selected >= 0.0 && selected < 28.0) filled *= mix(1.0,.64,smoothstep(.75,1.0,progress)*(1.0-compare));
  float focus = 1.0-step(.1,abs(vAddress.z-selected));
  filled = mix(filled,filled*1.35,focus*(1.0-compare));
  float rowFocus = 1.0-step(.1,abs(float(id/7)-skill));
  float sheen = max(0.0,dot(vNormal,normalize(vec3(-.38,.84,.25))));
  float grain = sin(vAddress.x*410.0+vAddress.y*26.0) * (1.0-smoothstep(1.0,6.0,fwidth(vAddress.x*410.0)));
  vec3 color = ink * filled * (.66+sheen*.53+grain*.045);
  vec3 comparisonInk = mix(idleInk*(.92+.08*sheen),ink*(.83+.17*rowFocus),currentMarks[id]);
  color = mix(color,comparisonInk,compare);
  color += (focus * .10 + vMoving * .15) * vec3(.78,.85,.93);
  gl_FragColor = vec4(color,vOpen);
  #include <colorspace_fragment>
}`;

function panel(width: number, depth: number, r: number, thickness: number) {
  const shape = new T.Shape(), x = width / 2, z = depth / 2;
  shape.moveTo(-x + r, -z); shape.lineTo(x - r, -z); shape.quadraticCurveTo(x, -z, x, -z + r);
  shape.lineTo(x, z - r); shape.quadraticCurveTo(x, z, x - r, z); shape.lineTo(-x + r, z);
  shape.quadraticCurveTo(-x, z, -x, z - r); shape.lineTo(-x, -z + r); shape.quadraticCurveTo(-x, -z, -x + r, -z);
  const model = new T.ExtrudeGeometry(shape, { depth: thickness, bevelSize: .031, bevelThickness: .023, bevelSegments: 3, curveSegments: 6 });
  model.rotateX(-Math.PI / 2);
  const uv = model.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .7, uv.getY(i) * .7);
  return model;
}

function canvasTexture(painter: (context: CanvasRenderingContext2D, n: number) => void, size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  painter(canvas.getContext("2d")!, size);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function weaveWorld(host: HTMLElement, dark: boolean, project: Project, failed: () => void, redraw: () => void): YarnRenderer {
  const canvas = document.createElement("canvas");
  const options = { alpha: true, antialias: true, powerPreference: "high-performance" } as const;
  if (!canvas.getContext("webgl2", options)) throw Error("WebGL 2 unavailable");
  const renderer = new T.WebGLRenderer({ ...options, canvas });
  let shaderError: Error | null = null;
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    shaderError = new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join("\n"));
  };
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, matchMedia("(max-width: 760px)").matches ? 1.2 : 1.5));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = dark ? .97 : 1.01;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  canvas.setAttribute("aria-hidden", "true"); host.append(canvas);
  const world = new T.Scene(), camera = new T.OrthographicCamera(-5, 5, 3, -3, .01, 80);
  const sun = new T.DirectionalLight("#fff0d9", dark ? 2.12 : 2.68);
  sun.position.set(-3.8, 7.9, 2.7);
  sun.castShadow = true;
  const shadowCamera = sun.shadow.camera;
  shadowCamera.left = -6.5; shadowCamera.right = 6.5;
  shadowCamera.top = 5; shadowCamera.bottom = -5;
  const shadowSize=matchMedia("(max-width: 760px)").matches ? 512 : 1024;
  sun.shadow.mapSize.set(shadowSize,shadowSize);
  sun.shadow.autoUpdate=false;
  sun.shadow.normalBias = .010;
  sun.shadow.bias = -.0002;
  sun.shadow.radius = 2.7;
  const edge = new T.DirectionalLight("#cfdef5", .54);
  edge.position.set(3.6, 3, -5);
  world.add(new T.HemisphereLight("#eef4ff", "#7f6553", dark ? .92 : 1.14), sun, edge);
  const materials = new Set<T.Material>(), models = new Set<T.BufferGeometry>();
  const grain = canvasTexture((ctx, size) => {
    ctx.fillStyle = "#faf6ec"; ctx.fillRect(0, 0, size, size);
    let seed = 1237;
    for (let i = 0; i < size * size * 2; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = (seed & 65535) / 65535 * size, y = ((seed >>> 16) & 65535) / 65535 * size;
      ctx.fillStyle = i % 5 ? "#a6acb234" : "#ffffff7d"; ctx.fillRect(x, y, 1 + i % 3, .55);
    }
  });
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  const glowMap = canvasTexture((ctx, size) => {
    const middle = size * .5, fade = ctx.createRadialGradient(middle, middle, 0, middle, middle, middle);
    fade.addColorStop(0, "rgba(255,255,255,.88)"); fade.addColorStop(.38, "rgba(255,255,255,.49)"); fade.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = fade; ctx.fillRect(0, 0, size, size);
  });
  const palette = new Map<string, T.MeshStandardMaterial>();
  function paint(color: string, paper = false, metalness = 0) {
    const name = `${color}:${paper}:${metalness}`;
    if (!palette.has(name)) palette.set(name, new T.MeshStandardMaterial({ color, metalness, roughness: paper ? .88 : .52,
      map: paper ? grain : null, bumpMap: paper ? grain : null, bumpScale: paper ? .031 : 0 }));
    return palette.get(name)!;
  }
  function mesh<G extends T.BufferGeometry, M extends T.Material>(parent: T.Object3D, model: G, material: M, x = 0, y = 0, z = 0) {
    const item = new T.Mesh(model, material); item.position.set(x,y,z); parent.add(item); materials.add(material); models.add(model); return item;
  }
  const plane = new T.PlaneGeometry(1,1);
  function halo(parent: T.Object3D, color: string, opacity: number, size: [number, number], y: number) {
    const item = mesh(parent, plane, new T.MeshBasicMaterial({ color, opacity, map: glowMap, transparent: true, depthWrite: false }), 0, y, 0);
    item.rotation.x = -Math.PI/2; item.scale.set(...size, 1); return item;
  }
  const tablePaint = paint(dark ? "#384343" : "#cbb897", true);
  tablePaint.map = null;
  tablePaint.bumpScale = .0038;
  const table = mesh(world, new T.PlaneGeometry(46,36), tablePaint, 0, -.32, 0);
  const tableUV = table.geometry.getAttribute("uv");
  for (let i=0;i<tableUV.count;i++) tableUV.setXY(i, tableUV.getX(i)*8,tableUV.getY(i)*6);
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  halo(world, "#2b2017", .62, [12,7], -.31);
  const windowLight = halo(world, dark ? "#a6a49a" : "#ffedd2", .23, [11,5], -.30);
  windowLight.material.map = canvasTexture((ctx, size) => {
    const glow = ctx.createRadialGradient(size*.49,size*.44,0,size*.49,size*.44,size*.51);
    glow.addColorStop(0,"#fff"); glow.addColorStop(.65,"#ffffffe0"); glow.addColorStop(1,"#ffffff00");
    ctx.fillStyle=glow;ctx.fillRect(0,0,size,size);
    ctx.globalCompositeOperation="destination-out";
    ctx.fillStyle="#0009";
    ctx.fillRect(size*.28,0,size*.025,size);ctx.fillRect(size*.61,0,size*.034,size);
    ctx.fillRect(0,size*.47,size,size*.039);
  }, 256);
  windowLight.rotation.z=-.36;
  windowLight.position.set(-2.2, -.30, -1.4);
  const lower = paint("#283d49", true), rim = paint("#9e8361", false, .44);
  const page = paint(dark ? "#827b69" : "#d2bb95", true);
  const alternate = paint(dark ? "#a4967c" : "#f2dfb8", true);
  const deck = new T.Group(); world.add(deck);
  mesh(deck,panel(8.83,4.68,.29,.11),lower,0,-.167,0);
  mesh(deck,panel(8.69,4.55,.24,.043),rim,0,-.068,0);
  mesh(deck,panel(8.55,4.41,.21,.077),page,0,-.017,0).receiveShadow = true;
  const eyelet = new T.TorusGeometry(.052,.014,7,16), bead = new T.SphereGeometry(.07,12,8);
  for (const x of [-4.16,4.16]) for (const z of [-2.03,2.03]) {
    const notch=mesh(deck,eyelet,rim,x,.091,z); notch.rotation.x=-Math.PI/2;
  }
  const display = new T.Group(); world.add(display);
  const displayGround = paint(dark ? "#817964" : "#d9bd95", true);
  mesh(display,panel(3.16,2.66,.21,.10),lower,0,-.17,0);
  mesh(display,panel(3.08,2.57,.18,.044),rim,0,-.071,0);
  mesh(display,panel(2.99,2.49,.16,.042),displayGround,0,-.019,0);
  for(const z of [-1.08,1.08]){
    mesh(display,new T.BoxGeometry(2.55,.012,.017),rim,0,.033,z);
    for(const x of [-1.24,1.24]){
      const notch=mesh(display,eyelet,rim,x,.036,z);notch.rotation.x=-Math.PI/2;
    }
  }
  const roomLight = halo(display,"#ffcb86",.0,[2.62,2.31],.039);
  const roomShadow = halo(display,"#12253b",.63,[2.31,2.07],.042);
  roomShadow.position.set(.23,.042,.19);
  const taskLight = new T.PointLight("#ffe0a3",0,3.6,2); display.add(taskLight);
  taskLight.position.set(-.43,1.72,.72);
  const campus = campusMiniature(dark,redraw,glowMap);
  const folio = studyFolio(panel, grain, glowMap, dark);
  const calendar = new T.Group(), compare = new T.Group();
  world.add(campus.root,calendar,compare,folio.root);
  const rowModel=panel(7.97,.76,.12,.072);
  const rowTag=new T.BoxGeometry(.045,.07,.58), rule=new T.BoxGeometry(.014,.012,3.72);
  const leaves = rowCenters.map(z => {
    const leaf = new T.Group(); leaf.position.z=z; calendar.add(leaf); return leaf;
  });
  for (const [i,z] of rowCenters.entries()) {
    const tone=paint(yarnColors[i],false,.18);
    mesh(leaves[i],rowModel,i%2 ? page : alternate,-.03,.068,0).receiveShadow=true;
    mesh(leaves[i],rowTag,tone,-3.88,.14,0);
    mesh(compare,rowModel,i%2 ? page : alternate,-.03,.071,z);
    mesh(compare,rowTag,tone,-3.88,.142,z);
  }
  for(let i=0;i<8;i++) mesh(calendar,rule,paint(dark ? "#7b8f9d" : "#a29d91"),calendarX(i)-.49,.157,-.015);
  const priorFill=paint(dark ? "#9caab6" : "#5e697a",false,.27);
  const priorEmpty=paint(dark ? "#526471" : "#beb7a9",false,.06);
  const previousBar=panel(.72,.12,.055,.016);
  const inset = panel(.86,.59,.09,.013), insetBase = panel(.78,.51,.08,.012);
  const notchPaint = paint(dark ? "#95836a" : "#c2a47a", true);
  for (const [index,[x]] of anchors.slice(0,28).entries()) {
    const leaf=leaves[Math.floor(index/7)];
    mesh(leaf,inset,notchPaint,x,.146,0);
    mesh(leaf,insetBase,alternate,x,.164,0).receiveShadow = true;
  }
  const prior = anchors.slice(0,28).map(([x, , z])=>mesh(compare,previousBar,priorEmpty,x,.20,z+.16));
  const pinMaterial = new T.MeshBasicMaterial({ color: "#c6874e" });
  const pins = anchors.slice(0,28).map(([x, ,z])=>mesh(calendar,bead,pinMaterial,x,.225,z));
  const focusRing = mesh(calendar, new T.RingGeometry(.26,.275,40), new T.MeshBasicMaterial({
    color: "#ca8747", transparent:true, depthWrite:false, side:T.DoubleSide
  }), 0,.223,0);
  focusRing.rotation.x=-Math.PI/2;
  const focusGlow = halo(calendar,"#f39f47",.72,[1.3,.9],.18);
  const todayGlow = halo(calendar,"#eeb070",.27,[.92,4.28],.177);
  const ribbon = halo(world,"#c1e8fd",.0,[1.3,5.9],.246);
  const uniforms = { colors:{value:yarnColors.map(color=>new T.Color(color).multiplyScalar(dark?1.62:1.33))}, idleInk:{value:new T.Color(dark?"#4e6375":"#c7cbcc")}, progress:{value:0}, selected:{value:-1},
    skill:{value:1}, states:{value:Array(28).fill(0)}, currentMarks:{value:Array(28).fill(0)} };
  const paths=mesh(world,pathsGeometry(),new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,transparent:true,depthWrite:false})); paths.frustumCulled=false;
  const temp=new T.Vector3();
  const ray = new T.Raycaster(), pointer = new T.Vector2();
  let width=0,height=0,lost=false;
  let lastFrame: YarnFrame | undefined;
  let shadowPose="";
  function onLost(event: Event){event.preventDefault(); lost=true; failed();}
  canvas.addEventListener("webglcontextlost",onLost);

  function draw(frame: YarnFrame) {
    const w=host.clientWidth,h=host.clientHeight;
    if(lost||!w||!h)return;
    lastFrame=frame;
    if(width!==w||height!==h){width=w;height=h;renderer.setSize(w,h,false);}
    const p=frame.progress, [start,middle,end]=sceneWeights(p);
    const {yaw,pitch}=frame.camera,{half,target,x,z,close}=frameCamera(frame,w/h);
    camera.left=-half*w/h;camera.right=-camera.left;camera.top=half;camera.bottom=-half;
    camera.position.set(x+Math.sin(yaw)*Math.cos(pitch)*14,target+Math.sin(pitch)*14,z+Math.cos(yaw)*Math.cos(pitch)*14);
    camera.lookAt(x,target,z);camera.updateProjectionMatrix();camera.updateMatrixWorld();
    calendar.visible=middle>.04; compare.visible=end>.04;
    campus.update(frame);
    folio.update(frame,close);
    windowLight.position.x=-2.2 + .31 * Math.sin(frame.ambient * .24);
    windowLight.material.opacity=.21 + .035 * Math.sin(frame.ambient * .29);
    const settleRoom=smooth(.36,.90,close);
    deck.position.y=-.80*settleRoom;
    deck.scale.setScalar(1-.17*settleRoom);
    deck.visible=settleRoom<.96;
    const site=campus.station.find(item=>item.id===frame.room);
    display.visible=Boolean(site&&close>.46);
    if(site){
      display.position.set(site.point[0],.04-.27*(1-settleRoom),site.point[2]);
      display.rotation.y=site.root.rotation.y;
      display.scale.setScalar(.78+.22*settleRoom);
    }
    roomLight.material.opacity=(.32+.16*Math.max(0,1-frame.effectAge))*settleRoom;
    taskLight.intensity=settleRoom*(1.18+frame.instrument*.46);
    paths.visible=close<.80 && p>.48;
    leaves.forEach((leaf,i) => {
      const unfold=smooth(.23+i*.095,.84+i*.034,p);
      leaf.rotation.x=-(1-unfold)*1.28;
      leaf.position.y=-(1-unfold)*.31;
      leaf.visible = unfold>.025;
    });
    calendar.scale.y=Math.max(.04,middle);compare.scale.y=Math.max(.04,end);
    calendar.position.y=-.054*(1-middle);compare.position.y=-.052*(1-end);
    prior.forEach((mark,i)=>{mark.material=(frame.prior[Math.floor(i/7)] & (1 << (i%7))) ? priorFill : priorEmpty;});
    pins.forEach((pin,i)=>{pin.visible=frame.states[i]>0;pin.scale.setScalar(frame.selected===i?1.5:frame.states[i]>1 ? .84 : .64);});
    focusGlow.visible=frame.selected>=0&&middle>.2;
    focusGlow.material.opacity=.55 + (.44 * Math.max(0,1-frame.effectAge));
    todayGlow.visible=frame.todayColumn>=0&&middle>.48;
    if(todayGlow.visible)todayGlow.position.x=calendarX(frame.todayColumn);
    focusRing.visible=focusGlow.visible && frame.effectAge < .65;
    if(focusGlow.visible){
      const [x,,z]=anchors[frame.selected];
      focusGlow.position.x=x; focusGlow.position.z=z;
      focusRing.position.set(x,.223,z);
      focusRing.scale.setScalar(1+frame.effectAge*.75);
      focusRing.material.opacity=.85*(1-frame.effectAge/.65);
    }
    const sweep=Math.abs(Math.sin(Math.PI*p));
    ribbon.position.x=(p%1-.5)*8.4;
    ribbon.material.opacity=sweep*.20;
    uniforms.progress.value=p;uniforms.selected.value=frame.selected;uniforms.skill.value=frame.capSelection;
    uniforms.states.value=frame.states;
    for(let i=0;i<28;i++) uniforms.currentMarks.value[i]=Number(Boolean(frame.activity[Math.floor(i/7)] & (1 << (i%7))));
    function screen(point: number[], id: number, visible: boolean) {
      temp.fromArray(point).project(camera);
      const x=(temp.x+1)*.5*w,y=(1-temp.y)*.5*h;
      project(id,x,y,visible&&x>2&&x<w-2&&y>2&&y<h-2);
    }
    anchors.forEach((point,i)=>screen(point,i,middle>.6));
    recapAnchors.forEach((point,i)=>screen(point,30+i,end>.6));
    folioTabs.forEach((point,index)=>screen(point,50+index,start>.71&&close<.25));
    const focusCard = folioCardPoint(frame.recommendation,p);
    screen([focusCard[0],focusCard[1]+.17,focusCard[2]],55,start>.92&&close<.25&&frame.recommendation>=0);
    rowCenters.forEach((z,i)=>screen([-3.74,.27,z],38+i,middle>.6));
    for(let i=0;i<7;i++)screen([calendarX(i),.21,-2.07],42+i,middle>.6||end>.6);
    screen(transitionHandle(p),29,p<1.84&&close<.2);
    const pose=`${frame.room}:${Math.round(p*38)}:${Math.round(close*29)}:${Math.round(frame.instrument*18)}:${frame.recommendation}:${frame.archived}`;
    if(pose!==shadowPose){sun.shadow.needsUpdate=true;shadowPose=pose;}
    renderer.render(world,camera);
    if(shaderError)throw shaderError;
  }
  return {paint:draw,pick(clientX,clientY){
    if(!lastFrame||lastFrame.progress>.04)return null;
    const box=host.getBoundingClientRect();
    pointer.set((clientX-box.left)*2/box.width-1,1-(clientY-box.top)*2/box.height);
    ray.setFromCamera(pointer,camera);
    if(lastFrame.room){
      const station=campus.station.find(item=>item.id===lastFrame?.room);
      return station?.inside.visible&&ray.intersectObject(station.prop,true).length ? station.id : null;
    }
    return folio.pick(ray);
  },dispose(){
    canvas.removeEventListener("webglcontextlost",onLost);
    models.forEach(model=>model.dispose());materials.forEach(material=>material.dispose());
    campus.dispose();folio.dispose();sun.shadow.dispose();windowLight.material.map?.dispose();grain.dispose();glowMap.dispose();renderer.dispose();if(!lost)renderer.forceContextLoss();canvas.remove();
  }};
}
