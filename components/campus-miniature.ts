import * as T from "three";
import { createTownKit } from "./study-town-model";
import { approach, campusStations, mix, plaza, smooth, yarnColors, type YarnFrame } from "./yarn-shapes";

export function campusMiniature(dark: boolean, redraw: () => void, contactMap: T.Texture) {
  const root = new T.Group();
  const grounds = new T.Group(); root.add(grounds);
  const kit = createTownKit(dark, redraw);
  const models = new Set<T.BufferGeometry>(), materials = new Set<T.Material>();
  const paving = kit.material(dark ? "#667181" : "#b3a994", "card");
  const stone = kit.material(dark ? "#5c7780" : "#d7c4a3", "paper");
  const copper = kit.material("#a57c4d", "clay");
  const soil = kit.material(dark ? "#46586a" : "#aaa37b", "card");
  const leaf = kit.material(dark ? "#647f73" : "#617d68", "cloth");
  const leafTop = kit.material(dark ? "#8da599" : "#8e9f6a", "paper");
  const oak = kit.material("#8f7158", "clay");
  const lampStem = kit.material("#48525b", "clay");
  const amber = kit.material("#ffe2a1", undefined, "#eaa152");
  const jade = kit.material("#b0e0cb", undefined, "#58a989");
  const overdue = kit.material("#ffc392", undefined, "#d97a54");
  const idle = kit.material("#aca39a", "clay");
  const shadows = new T.MeshBasicMaterial({ map: contactMap, color: "#132033", opacity: .49, transparent: true, depthWrite: false });
  const stamp = new T.PlaneGeometry(1,1); models.add(stamp); materials.add(shadows);
  function contact(x:number,y:number,z:number,w:number,d:number,parent=grounds) {
    const b = new T.Mesh(stamp, shadows); b.rotation.x = -Math.PI / 2;
    b.position.set(x,y,z); b.scale.set(w,d,1); parent.add(b);
  }
  function mesh(parent:T.Object3D, model:T.BufferGeometry, paint:T.Material) {
    models.add(model);
    const object = new T.Mesh(model,paint); parent.add(object); return object;
  }
  const center = kit.disc(grounds, paving, plaza[0], .125, plaza[2], .56, .087, 48);
  const inset = kit.disc(grounds, stone, plaza[0], .173, plaza[2], .487, .04, 38);
  center.rotation.y = .12; inset.rotation.y = .12;
  for (const [radius, tone] of [[.34,copper],[.235,paving],[.09,copper]] as const) {
    const ring = mesh(grounds,new T.TorusGeometry(radius,.017,8,46),tone);
    ring.position.set(plaza[0],.200,plaza[2]); ring.rotation.x=-Math.PI/2;
  }
  const routePaint = kit.material(dark ? "#7892a1" : "#9ba4a0", "card");
  const routeSlots = campusStations.map((site,i) => {
    const path = new T.CatmullRomCurve3(Array.from({length:13},(_,k)=> new T.Vector3(...approach(i,k/12))));
    const edge = mesh(grounds,new T.TubeGeometry(path,40,.096,7,false),stone);
    const lane = mesh(grounds,new T.TubeGeometry(path,40,.072,7,false),routePaint);
    edge.scale.y = .30; edge.position.y = .095;
    lane.scale.y = .25; lane.position.y = .119;
    return path;
  });

  const row = [[-3.90,-1.41],[-3.82,.87],[-2.96,1.51],[-1.02,1.64],[.31,-1.73],[1.19,-1.52],[3.09,-1.48],[3.87,.11],[3.83,1.52],[.97,1.52]];
  const foliage = new T.IcosahedronGeometry(1,2), planter = new T.CylinderGeometry(.13,.17,.12,8);
  function batch(model:T.BufferGeometry, paint:T.Material, points:{position:[number,number,number];scale:[number,number,number]}[]) {
    models.add(model);
    const instances = new T.InstancedMesh(model,paint,points.length);
    const dummy = new T.Object3D();
    points.forEach(({position,scale},i)=>{
      dummy.position.set(...position); dummy.scale.set(...scale); dummy.rotation.y = i * 2.3999;
      dummy.updateMatrix(); instances.setMatrixAt(i,dummy.matrix);
    }); grounds.add(instances);
  }
  batch(planter,soil,row.map(([x,z])=>({position:[x,.175,z],scale:[1,1,1]})));
  batch(foliage,leaf,row.map(([x,z],i)=>({position:[x,.38+(i%3)*.039,z],scale:[.135,.17+(i%2)*.06,.135]})));
  batch(foliage,leafTop,row.map(([x,z],i)=>({position:[x+.032,.51+(i%3)*.046,z-.021],scale:[.10,.131,.10]})));
  for (const [x,z] of row) contact(x+.043,.116,z+.032,.45,.34);
  for (const [x,z,angle] of [[-1.26,-.38,.15],[.84,.97,-.13],[2.0,1.55,.09]]) {
    const bench = new T.Group(); bench.position.set(x,.113,z); bench.rotation.y=angle; grounds.add(bench);
    contact(0,.006,0,.57,.22,bench);
    for (const end of [-.14,.14]) kit.box(bench,lampStem,end,.053,0,.036,.106,.08);
    for (const slat of [-.045,0,.045]) kit.box(bench,oak,0,.108,slat,.38,.026,.039);
    kit.box(bench,oak,0,.163,-.052,.38,.056,.028);
  }
  const station = campusStations.map(({id,point,turn},index) => {
    const build = kit.building(id);
    build.root.position.set(point[0],point[1],point[2]); build.root.rotation.y=turn;
    const shade = new T.Group(); grounds.add(shade); shade.position.set(point[0],0,point[2]);
    contact(.12,.118,.10,2.16,1.71,shade);
    contact(.12,.172,.15,1.43,.95,build.inside);
    root.add(build.root);
    const lantern = new T.Group(); lantern.position.set(.73,.02,.68); build.outside.add(lantern);
    kit.disc(lantern,lampStem,0,.223,0,.022,.426,10);
    kit.disc(lantern,lampStem,0,.03,0,.059,.064,10);
    kit.box(lantern,lampStem,0,.438,0,.13,.034,.13);
    const glow = kit.box(lantern,idle,0,.388,0,.085,.079,.085);
    const footing = kit.material(yarnColors[index] ?? "#8b6460", "clay");
    kit.box(build.outside,footing,0,.159,.73,.55,.029,.10);
    return {index,id,point,glow,...build};
  });
  const ringPaint = new T.MeshBasicMaterial({ color: "#f8bc66", transparent:true, opacity:.0, depthWrite:false });
  const marker = mesh(grounds,new T.TorusGeometry(.32,.012,9,64),ringPaint); marker.rotation.x=-Math.PI/2;
  const glowPaint = new T.MeshBasicMaterial({ map: contactMap, color:"#ffcb78", transparent:true, opacity:.0, depthWrite:false, blending:T.AdditiveBlending });
  materials.add(ringPaint); materials.add(glowPaint);
  const bed = mesh(grounds,stamp,glowPaint); bed.rotation.x=-Math.PI/2; bed.scale.set(1.55,1.15,1);
  const trace = new T.BufferGeometry(), traces = new Float32Array(15*3);
  trace.setAttribute("position",new T.BufferAttribute(traces,3)); models.add(trace);
  const signal = new T.PointsMaterial({ color:"#f8c57b", size:.074, sizeAttenuation:true, map:contactMap,
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, opacity:0 }); materials.add(signal);
  const flow = new T.Points(trace,signal); flow.frustumCulled=false; grounds.add(flow);

  function update(frame:YarnFrame, visible:number) {
    root.visible = visible>.024;
    const roomWeight=frame.roomMix * (1-smooth(.06,.74,frame.progress));
    const cut = smooth(.42,.97,roomWeight);
    const descend = smooth(.02,.93,1-visible);
    const hint = station.find(site=>site.id===(frame.room??frame.suggested));
    grounds.position.y = -.26*descend - .11*cut;
    grounds.visible = roomWeight < .91;
    for(const site of station){
      const focused=site.id===frame.room;
      const enter=focused?roomWeight:0;
      const inside=enter>.60;
      site.root.visible = visible > .08 && (focused || cut < .85);
      site.root.position.y=site.point[1]-.81*descend-(focused?0:1.04*cut);
      site.root.scale.setScalar(mix(.76,1,visible));
      site.door.rotation.y=-1.63*smooth(.15,.68,enter);
      site.outside.visible=!inside;
      site.outside.position.y=inside?0:-.07*smooth(.52,.61,enter);
      site.outside.scale.y=1-.71*smooth(.44,.62,enter);
      site.inside.visible=inside;
      site.inside.scale.y=mix(.70,1,smooth(.60,.93,enter));
      site.inside.position.y=-.29*(1-smooth(.60,.93,enter));
      const code=frame.stationStates[site.index];
      const paint=code===3?overdue:code===2?jade:code===1?amber:idle;
      site.glow.material=paint; site.lamp.material=paint; site.animateProp(inside?1-(1-frame.instrument)**3:0);
    }
    if(hint){
      const pulse=Math.max(0,1-frame.effectAge/1.40);
      const site=approach(hint.index,.94);
      marker.position.set(site[0],.174,site[2]); bed.position.set(site[0],.175,site[2]);
      marker.scale.setScalar(1+(1-pulse)*.45);
      ringPaint.opacity=(.40+pulse*.48)*visible*(1-cut);
      glowPaint.opacity=(.24+pulse*.42)*visible*(1-cut);
      signal.opacity=pulse*.9*visible*(1-cut);
      signal.color.set(frame.stationStates[hint.index]===3?"#fab984":"#f8c57b");
      flow.visible=signal.opacity>.025;
      if(flow.visible){
        const route=routeSlots[hint.index];
        for(let i=0;i<15;i++){
          const t=(frame.effectAge*.9+i/24)%1;
          const point=route.getPoint(t);
          traces.set([point.x,point.y+.041,point.z],i*3);
        }
        trace.getAttribute("position").needsUpdate=true;
      }
    }else{ringPaint.opacity=0;glowPaint.opacity=0;flow.visible=false;}
  }
  return {root, station, update, dispose(){kit.dispose(); models.forEach(model=>model.dispose()); materials.forEach(material=>material.dispose());}};
}
