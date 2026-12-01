import * as T from "three";
import { campusStations, folioCardPoint, folioTabs, mix, smooth, yarnColors, type YarnFrame } from "./yarn-shapes";

export function studyFolio(panel: (w: number, d: number, r: number, depth: number) => T.BufferGeometry,
  grain: T.Texture, contact: T.Texture, dark: boolean) {
  const root = new T.Group();
  const cover = new T.Group();
  const pages = new T.Group();
  const tabs = new T.Group();
  root.add(pages, cover, tabs);
  cover.position.set(0, .315, -1.41);
  const geometry = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  function material(color: string, roughness: number, relief = 0, metalness = 0) {
    const paint = new T.MeshStandardMaterial({ color, roughness, metalness, map: relief ? grain : null,
      bumpMap: relief ? grain : null, bumpScale: relief });
    materials.add(paint);
    return paint;
  }
  function mesh<M extends T.Material>(parent: T.Object3D, model: T.BufferGeometry, paint: M, x = 0, y = 0, z = 0) {
    const item = new T.Mesh(model, paint);
    item.position.set(x, y, z);
    item.receiveShadow = true;
    parent.add(item);
    geometry.add(model);
    materials.add(paint);
    return item;
  }
  const linen = document.createElement("canvas");
  linen.width = linen.height = 256;
  const weave = linen.getContext("2d")!;
  weave.fillStyle="#f5efe2"; weave.fillRect(0,0,256,256);
  for(let i=0;i<256;i+=4) {
    weave.fillStyle=i%12 ? "#938d8124" : "#938d8143"; weave.fillRect(i,0,1.6,256);
    weave.fillStyle=i%16 ? "#7f7d7021" : "#7f7d7048"; weave.fillRect(0,i,256,1.4);
    weave.fillStyle="#ffffff8c"; weave.fillRect(i+1.8,0,1,256);
  }
  const linenMap=new T.CanvasTexture(linen);
  linenMap.colorSpace=T.SRGBColorSpace;
  linenMap.wrapS=linenMap.wrapT=T.RepeatWrapping;
  linenMap.anisotropy=8;
  const cloth = material(dark ? "#334759" : "#243e51", .93, .028);
  cloth.map=cloth.bumpMap=linenMap;
  const edge = material("#172b38", .89, .018);
  const ivory = material(dark ? "#baa890" : "#e8d6a9", .91, .012);
  const cut = material(dark ? "#8e7d66" : "#bba578", .92, .014);
  const foil = material("#d5ab64", .41, 0, .40);
  const paper = material(dark ? "#ccb78d" : "#fff0cb", .83, .019);
  const sealPaint = material("#537b65", .57);
  const leaf = panel(6.46, 2.98, .16, .027);
  mesh(pages, panel(6.72, 3.15, .19, .072), edge, 0, .092, 0).castShadow = true;
  for (let i = 0; i < 7; i++) mesh(pages, leaf, i % 3 === 1 ? cut : ivory, (i % 3 - 1) * .025, .16 + i * .023, (i % 2 - .5) * .036);
  const lid = mesh(cover, panel(6.7, 3.10, .21, .082), cloth, 0, 0, 1.41);
  lid.castShadow = true;
  mesh(cover, panel(6.32, 2.76, .18, .011), edge, 0, .084, 1.41);
  mesh(cover, panel(6.24, 2.68, .18, .011), cloth, 0, .102, 1.41);
  const paperEdge = new T.BoxGeometry(6.30, .0022, .010);
  for (let i=0; i<15; i++) mesh(pages,paperEdge,i%3 ? ivory : cut, (i%4-1.5)*.009,.162+i*.011,1.495 + i%3*.004);
  const spine = new T.CylinderGeometry(.097, .097, 6.48, 18);
  mesh(tabs, spine, edge, 0, .32, -1.48).rotation.z = Math.PI / 2;
  const loop = new T.TorusGeometry(.118, .018, 8, 23);
  for (const x of [-2.86, -1.44, 1.44, 2.86]) mesh(tabs, loop, foil, x, .34, -1.48).rotation.y = Math.PI / 2;
  const seam = new T.BoxGeometry(5.95,.012,.011);
  for (const z of [.21,2.61]) mesh(cover,seam,foil,0,.113,z);
  const tabShape=panel(.98,.64,.13,.042);
  const tabMeshes=folioTabs.map((point,i)=>mesh(tabs,tabShape,
    material(yarnColors[i] ?? "#88654d", .83, .015),point[0],.265,point[2]+.045));
  const rivet=new T.SphereGeometry(.038,12,8);
  const corner=new T.BoxGeometry(.035,.026,.24);
  for (const x of [-3.20,3.20]) for (const z of [.14,2.75]) {
    mesh(cover,corner,foil,x,.096,z);
    mesh(cover,rivet,foil,x,.122,z).scale.y=.25;
  }
  const pocket=mesh(cover,panel(2.18,1.20,.18,.02),edge,1.65,.129,2.17);
  pocket.rotation.y=-.012;
  const stitch=new T.BoxGeometry(.064,.006,.015);
  for (let i=0;i<16;i++) mesh(cover,stitch,foil,.62+i*.126,.155,2.68);
  const brassClip=mesh(cover,new T.TorusGeometry(.14,.018,8,24,Math.PI*1.72),foil,1.74,.169,1.69);
  brassClip.rotation.x=-Math.PI/2; brassClip.scale.x=1.35;
  const line = new T.BoxGeometry(5.74, .009, .016);
  for (const z of [.34, 2.48]) mesh(cover, line, foil, -.02, .124, z);
  for (const x of [-2.89, 2.85]) mesh(cover, new T.BoxGeometry(.016, .009, 2.15), foil, x, .124, 1.41);
  const label = document.createElement("canvas");
  label.width = 768; label.height = 256;
  const ctx = label.getContext("2d")!;
  ctx.fillStyle = "#e1bc7c";
  ctx.font = "600 86px Georgia, serif";
  ctx.fillText("JiawenLex", 16, 112);
  ctx.font = "500 24px system-ui, sans-serif";
  ctx.letterSpacing = "6px";
  ctx.fillText("IELTS STUDY FOLIO", 21, 177);
  ctx.fillStyle = "#b79560";
  ctx.fillRect(21, 194, 152, 3);
  const imprint = new T.CanvasTexture(label);
  imprint.colorSpace = T.SRGBColorSpace;
  imprint.anisotropy = 8;
  mesh(cover, new T.PlaneGeometry(3.99, 1.33), new T.MeshBasicMaterial({ map: imprint, transparent: true, depthWrite: false }),
    -.78, .151, 1.49).rotation.x = -Math.PI / 2;

  const card = new T.Group();
  const shade = mesh(root, new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    map: contact, color: "#26180e", transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5,
  }), 0, .16, 0);
  shade.rotation.x = -Math.PI / 2;
  root.add(card);
  mesh(card, panel(1.35, .71, .10, .027), cut).castShadow = true;
  mesh(card, panel(1.27, .635, .09, .016), paper, 0, .032, 0);
  const border = new T.BoxGeometry(.91, .007, .014);
  for (const z of [-.234, .234]) mesh(card, border, cut, 0, .069, z);
  const cardStripe = mesh(card, new T.BoxGeometry(.63, .012, .05), foil, 0, .066, -.151);
  const print = document.createElement("canvas");
  print.width=384; print.height=136;
  const ink=print.getContext("2d")!;
  const printMap=new T.CanvasTexture(print);
  printMap.colorSpace=T.SRGBColorSpace;
  const note=mesh(card,new T.PlaneGeometry(1.08,.38),new T.MeshBasicMaterial({map:printMap,transparent:true,depthWrite:false}),0,.079,.046);
  note.rotation.x=-Math.PI/2;
  let printed="";
  const seal = mesh(card, new T.CylinderGeometry(.13, .13, .018, 20), sealPaint, .42, .071, .092);
  const tick = new T.MeshBasicMaterial({ color: "#fff4d7" });
  const check = new T.Group(); seal.add(check);
  mesh(check, new T.BoxGeometry(.072, .007, .025), tick, -.038, .015, .007).rotation.y = -.62;
  mesh(check, new T.BoxGeometry(.13, .007, .025), tick, .03, .015, -.006).rotation.y = .69;

  function pick(ray: T.Raycaster) {
    if (!tabs.visible) return null;
    const hit=ray.intersectObjects(tabMeshes,false)[0];
    return hit ? campusStations[tabMeshes.indexOf(hit.object as typeof tabMeshes[number])]?.id ?? null : null;
  }

  function update(frame: YarnFrame, close: number) {
    const p = frame.progress;
    const unfold = smooth(.015, .83, p);
    const away = smooth(.13, .54, close);
    cover.visible = pages.visible = tabs.visible = unfold < .999 && away < .999;
    cover.rotation.x = -2.18 * unfold - .12 * away;
    cover.position.y = .315 - .68 * smooth(.76, 1, unfold) - .48 * away;
    cover.position.z = -1.41;
    pages.position.y = -.36 * unfold - .40 * away;
    tabs.position.y = -.39 * unfold - .40 * away;
    tabMeshes.forEach((tab,i) => {
      const active=frame.suggested===campusStations[i].id;
      const pulse=active ? Math.max(0,1-frame.effectAge/1.15) : 0;
      tab.material.emissive.copy(tab.material.color);
      tab.material.emissiveIntensity=.30*pulse;
      tab.position.z=folioTabs[i][2]+.045-.09*pulse;
    });
    const isArchive = p > 1.012 && frame.archived >= 0;
    const index = isArchive ? frame.archived : frame.recommendation;
    card.visible = shade.visible = close < .37 && (p < 1.012 ? index >= 0 : isArchive);
    if (!card.visible) return;
    const point = folioCardPoint(index, p);
    card.position.set(...point);
    const swing = Math.sin(Math.PI * unfold);
    card.rotation.set(-.28 * swing, -.13 * (1 - unfold), -.18 * swing);
    const archiveScale = smooth(.67, .99, p);
    card.scale.setScalar(mix(1.07, .54, archiveScale) * (isArchive ? .96 : 1));
    const tone = yarnColors[Math.floor(index / 7)] ?? "#966744";
    cardStripe.material.color.set(tone);
    note.visible = !isArchive && frame.recommendationTitle.length > 0;
    if (printed !== frame.recommendationTitle) {
      printed = frame.recommendationTitle;
      ink.clearRect(0,0,print.width,print.height);
      ink.fillStyle="#763e30";ink.font="600 19px Georgia, serif";
      ink.fillText("STUDY TASK",20,30);
      ink.fillStyle="#3a322a";ink.font="700 26px system-ui, sans-serif";
      let line=printed;
      while(ink.measureText(line).width>330 && line.length>1) line=line.slice(0,-1);
      ink.fillText(line===printed ? line : line.slice(0,-1)+"…",20,75);
      ink.fillStyle="#aa8d6039";ink.fillRect(20,100,310,2);
      printMap.needsUpdate=true;
    }
    seal.visible = isArchive || frame.states[index] >= 2;
    seal.scale.setScalar(isArchive ? mix(.15, 1, smooth(1.06, 1.38, p)) : 1);
    shade.position.set(point[0] + .09, mix(.458, .194, smooth(.17, .62, p)), point[2] + .06);
    const spread = 1 + Math.max(0, point[1] - .36) * .8;
    shade.scale.set(card.scale.x * 1.65 * spread, card.scale.x * .93 * spread, 1);
    shade.material.opacity = .48 / spread;
  }

  return { root, update, pick, dispose() {
    geometry.forEach(item => item.dispose());
    materials.forEach(item => item.dispose());
    imprint.dispose();
    linenMap.dispose();
    printMap.dispose();
  }};
}
