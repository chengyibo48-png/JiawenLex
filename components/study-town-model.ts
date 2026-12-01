import * as T from "three";
import type { StudyStation } from "./study-map-stations";

const palettes: Record<StudyStation, [wall: string, roof: string, trim: string]> = {
  listening: ["#9eb4be", "#305983", "#f4dbaf"],
  reading: ["#ebbc75", "#a94d40", "#f8e9c7"],
  writing: ["#e49f83", "#a8443a", "#f6d9a0"],
  speaking: ["#97b5aa", "#286c73", "#f6e2b9"],
  vocabulary: ["#d7baa1", "#784a4d", "#f9e4bd"],
};

type Surface = "paper" | "cloth" | "clay" | "card";

export function createTownKit(dark: boolean, redraw: () => void) {
  const materials = new Map<string, T.MeshStandardMaterial>();
  const geometry = new Map<string, T.BufferGeometry>();
  const maps = new Map<Surface, T.Texture>();
  let disposed = false;
  const surfaces = ["paper", "cloth", "clay", "card"] as const;
  const tileSize = 384;
  for (const surface of surfaces) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = tileSize;
    const context = tile.getContext("2d")!;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, tileSize, tileSize);
    const map = new T.CanvasTexture(tile);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    maps.set(surface, map);
  }
  const atlas = new T.TextureLoader().load("/study-town/materials.webp", texture => {
    if (disposed) { texture.dispose(); return; }
    const image = texture.image as HTMLImageElement;
    const size = image.width / 2;
    for (const [index, surface] of surfaces.entries()) {
      const map = maps.get(surface)!;
      const context = (map.image as HTMLCanvasElement).getContext("2d")!;
      context.filter = "grayscale(1)";
      context.drawImage(image, index % 2 * size + 12, Math.floor(index / 2) * size + 12,
        size - 24, size - 24, 0, 0, tileSize, tileSize);
      context.filter = "none";
      // Lift the albedo while retaining the grain from the scanned-looking surface.
      context.fillStyle = "rgba(255, 255, 255, .37)";
      context.fillRect(0, 0, tileSize, tileSize);
      map.needsUpdate = true;
    }
    redraw();
  }, undefined, () => {});
  const material = (color: string, surface?: Surface, emissive?: string) => {
    const key = `${color}:${surface || ""}:${emissive || ""}`;
    if (!materials.has(key)) {
      const map = surface ? maps.get(surface) ?? null : null;
      const ink = new T.Color(color);
      if (dark) ink.multiplyScalar(.83);
      materials.set(key, new T.MeshStandardMaterial({
        color: ink, map, bumpMap: map, bumpScale: map ? .04 : 0,
        roughness: surface === "cloth" ? .98 : .84, emissive: emissive || "#000000", emissiveIntensity: emissive ? .35 : 0,
      }));
    }
    return materials.get(key)!;
  };
  function cached(key: string, create: () => T.BufferGeometry) {
    if (!geometry.has(key)) geometry.set(key, create());
    return geometry.get(key)!;
  }
  function mesh(parent: T.Object3D, model: T.BufferGeometry, paint: T.Material, x: number, y: number, z: number) {
    const object = new T.Mesh(model, paint);
    object.position.set(x, y, z);
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  const box = (parent: T.Object3D, paint: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const object = mesh(parent, cached(`box:${w},${h},${d}`, () => new T.BoxGeometry(w, h, d)), paint, x, y, z);
    object.castShadow = w > .14 && h > .13 && d > .08;
    return object;
  };
  const disc = (parent: T.Object3D, paint: T.Material, x: number, y: number, z: number, radius: number, height: number, sides = 24) =>
    mesh(parent, cached(`disc:${radius},${height},${sides}`, () => new T.CylinderGeometry(radius, radius, height, sides)), paint, x, y, z);
  function roof(parent: T.Object3D, paint: T.Material, x: number, y: number, z: number, w: number, rise: number, d: number, hip: boolean) {
    const key = `roof:${w}:${rise}:${d}:${hip}`;
    const model = cached(key, () => {
      const x = w / 2, z = d / 2, ridge = hip ? z * .46 : z;
      const corners = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [0, rise, ridge], [0, rise, -ridge]];
      const triangles = [0, 1, 4, 1, 2, 5, 1, 5, 4, 2, 3, 5, 3, 0, 4, 3, 4, 5];
      const model = new T.BufferGeometry();
      model.setAttribute("position", new T.Float32BufferAttribute(triangles.flatMap(index => corners[index]), 3));
      model.setAttribute("uv", new T.Float32BufferAttribute(triangles.flatMap(index => [(corners[index][0] + x) / w, (corners[index][2] + z) / d]), 2));
      model.computeVertexNormals();
      return model;
    });
    const object = mesh(parent, model, paint, x, y, z);
    object.castShadow = true;
    return object;
  }

  function building(id: StudyStation) {
    const root = new T.Group();
    const outside = new T.Group(), inside = new T.Group();
    root.add(outside, inside);
    inside.visible = false;
    const [wallColor, roofColor, trimColor] = palettes[id];
    const wall = material(wallColor, "paper"), trim = material(trimColor, "paper");
    const roofPaint = material(roofColor, "clay"), ink = material("#37465b", "cloth");
    const panes = material("#83a9b5", undefined, "#8b5d31");
    const wood = material("#b87850", "card"), doorPaint = material("#914539", "clay");
    const brass = material("#e2b858", undefined, "#734714");
    const stone = material("#b7b0a0", "card"), floor = material("#e5c29c", "paper");
    const bronze = material("#8d6953", "clay"), carvedStone = material("#cbc0a9", "card");
    const w = id === "writing" ? 1.42 : 1.28, d = id === "listening" ? 1.04 : 1.18;
    const height = id === "vocabulary" ? 1.03 : .87;
    box(outside, stone, 0, .035, .025, w + .24, .09, d + .27);
    box(outside, trim, 0, .105, 0, w + .12, .07, d + .12);
    box(outside, wall, 0, .15 + height / 2, 0, w, height, d);
    box(outside, trim, 0, .22, d / 2 + .012, w + .025, .095, .045);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        box(outside, carvedStone, side * (w / 2 + .01), .25 + k * .108, d / 2 - .052, .063, .059, k % 2 ? .21 : .14);
      }
      box(outside, bronze, side * (w/2-.11), .309, d/2 + .032, .15, .045, .054);
    }
    for (const side of [-1, 1]) {
      box(outside, trim, side * (w / 2 - .026), .15 + height / 2, d / 2 + .024, .105, height, .08);
      box(outside, trim, side * (w / 2 + .022), .16 + height / 2, -.39, .045, height, .095);
      for (const y of [.39, .64]) {
        box(outside, wood, side * (w / 2 - .05), y, d / 2 + .065, .07, .05, .055);
      }
    }
    const arch = new T.Group();
    arch.position.set(0, 0, d / 2);
    outside.add(arch);
    box(arch, ink, 0, .426, .042, .42, .57, .068);
    box(arch, trim, 0, .721, .087, .5, .072, .115);
    box(arch, trim, -.219, .433, .092, .067, .55, .095);
    box(arch, trim, .219, .433, .092, .067, .55, .095);
    const door = new T.Group();
    door.position.set(-.163, .442, .09);
    arch.add(door);
    box(door, doorPaint, .166, 0, 0, .327, .49, .044);
    for (const y of [-.12, .12]) box(door, wood, .163, y, .027, .268, .16, .025);
    disc(door, brass, .291, -.004, .047, .025, .033, 12).rotation.x = Math.PI / 2;
    for (const step of [0, 1, 2]) box(arch, stone, 0, .047 + step * .045, .28 - step * .07, .58 - step * .043, .049, .19);
    box(arch, ink, 0, .811, .074, .52, .094, .085);
    for (const x of [-.19, -.09, .01, .11, .2]) box(arch, brass, x, .811, .121, .045, .012, .006);
    const lamp = disc(arch, material("#ad8363"), .255, .717, .15, .06, .09, 12);
    box(arch, trim, .255, .766, .15, .13, .03, .128);
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - .2);
      box(arch, wood, x, .61, .03, .235, .33, .067);
      box(arch, panes, x, .615, .07, .18, .27, .022);
      for (const y of [.544, .637]) box(arch, trim, x, y, .087, .179, .022, .016);
      box(arch, trim, x, .614, .091, .023, .263, .021);
      box(arch, trim, x, .436, .077, .261, .04, .12);
      box(arch, bronze, x, .407, .106, .21, .022, .05);
      box(outside, panes, side * (w / 2 + .02), .63, -.16, .035, .22, .32);
      for (const z of [-.27, -.15, -.04]) box(outside, trim, side * (w / 2 + .045), .63, z, .023, .24, .022);
    }
    const roofY = height + .15;
    box(outside, trim, 0, roofY, 0, w + .17, .077, d + .17);
    for (let index = -5; index <= 5; index++) box(outside, bronze, index * (w / 12), roofY - .053, d / 2 + .048, .036, .052, .08);
    if (id === "writing") {
      for (let index = -3; index <= 3; index++) {
        const slat = box(outside, index % 2 ? brass : trim, index * .133, .81, d / 2 + .19, .14, .045, .34);
        slat.rotation.x = .24;
        disc(outside, index % 2 ? brass : trim, index * .133, .767, d / 2 + .339, .069, .025, 14).rotation.x = Math.PI / 2;
      }
    }
    if (id === "listening" || id === "speaking") {
      box(outside, roofPaint, 0, roofY + .105, 0, w + .24, .144, d + .24);
      box(outside, trim, 0, roofY + .193, 0, w + .13, .053, d + .13);
      const tower = id === "listening" ? .23 : -.21;
      disc(outside, roofPaint, tower, roofY + .245, -.18, .20, .14);
      disc(outside, brass, tower, roofY + .385, -.18, .035, .31, 12);
      for (const y of [.39, .49]) box(outside, ink, tower, roofY + y, -.18, .25, .025, .035);
      if (id === "listening") {
        const loop = mesh(outside, cached("station-aerial-loop", () => new T.TorusGeometry(.089, .012, 8, 34)), brass, tower, roofY + .55, -.175);
        loop.rotation.y = .35;
      } else {
        for (const x of [-.38, -.24, -.10, .04, .18, .32]) box(outside, bronze, x, .50, d/2+.106, .037, .13 + .055*Math.cos(x*10), .038);
      }
    } else {
      const rise = id === "reading" ? .45 : .29;
      roof(outside, roofPaint, 0, roofY + .042, 0, w + .22, rise, d + .24, id !== "reading");
      box(outside, trim, 0, roofY + rise + .052, 0, .074, .056, id === "reading" ? d + .26 : d * .62);
      for (const side of [-1, 1]) {
        for (let i = 1; i <= 4; i++) {
          const position = i / 5;
          box(outside, roofPaint, side * position * (w + .22) / 2, roofY + .043 + rise * (1 - position), 0,
            .023, .031, (d + .23) * (id === "reading" ? 1 : .47 + position * .52));
        }
      }
      box(outside, wood, -w * .23, roofY + .27, -.22, .17, .33, .18);
      box(outside, trim, -w * .23, roofY + .441, -.22, .22, .045, .23);
      if (id === "reading") {
        const roundel = disc(outside, bronze, 0, roofY + .17, d / 2 + .029, .088, .045, 24);
        roundel.rotation.x = Math.PI / 2;
        const glass = disc(outside, panes, 0, roofY + .17, d / 2 + .054, .063, .016, 24);
        glass.rotation.x = Math.PI / 2;
        box(outside, trim, 0, roofY + .17, d / 2 + .067, .014, .113, .013);
      } else if (id === "vocabulary") {
        for (const y of [.34,.52,.70]) {
          box(outside, bronze, w/2+.043, y, .23, .063, .13, .23);
          box(outside, brass, w/2+.078, y+.012, .23, .028, .022, .093);
        }
      }
    }
    box(inside, stone, 0, .035, 0, 1.95, .12, 1.71);
    box(inside, floor, 0, .113, 0, 1.88, .07, 1.63);
    for (let index = -3; index <= 3; index++) box(inside, wood, index * .25, .151, 0, .012, .008, 1.52);
    box(inside, wall, 0, .72, -.76, 1.88, 1.13, .11);
    box(inside, wall, -.889, .72, -.26, .11, 1.13, .98);
    for (const y of [.23, 1.255]) {
      box(inside, trim, 0, y, -.69, 1.85, .065, .058);
      box(inside, trim, -.825, y, -.26, .067, .065, .98);
    }
    box(inside, trim, .47, .884, -.688, .54, .49, .053);
    box(inside, panes, .47, .884, -.65, .455, .405, .021);
    for (const y of [.774, .922]) box(inside, trim, .47, y, -.635, .455, .027, .023);
    box(inside, trim, .47, .881, -.629, .032, .402, .025);
    box(inside, wood, .47, .624, -.622, .599, .045, .15);
    for (const x of [.278,.471,.664]) box(inside, carvedStone, x, .595, -.637, .114, .037, .108);
    for (const x of [-.69,-.36,-.02,.32,.64]) box(inside, bronze, x, .266, -.633, .037, .033, .023);
    const rug = material(id === "listening" || id === "speaking" ? "#596f85" : "#b16a50", "cloth");
    box(inside, rug, .35, .157, .39, 1.055, .028, .69);
    for (const x of [-.14, .84]) box(inside, trim, x, .174, .39, .028, .007, .66);
    for (const z of [.075, .701]) box(inside, trim, .35, .174, z, .994, .007, .019);
    for (const x of [-.31, .72]) {
      box(inside, stone, x, .18, .71, .206, .054, .088);
    }
    box(inside, wood, .12, .44, .15, 1.18, .086, .63);
    box(inside, trim, .12, .436, .471, 1.14, .014, .011);
    for (const x of [-.35, .59]) for (const z of [-.07, .37]) box(inside, ink, x, .287, z, .063, .27, .062);
    box(inside, wood, -.57, .276, .53, .34, .045, .29);
    box(inside, ink, -.57, .301, .648, .33, .18, .027);
    for (const x of [-.697,-.443]) for (const z of [.436,.62]) box(inside, bronze, x, .221, z, .033, .105, .036);
    const prop = new T.Group();
    const moving = new T.Group();
    prop.position.set(.12, .5, .15);
    inside.add(prop);
    prop.add(moving);
    if (id === "reading" || id === "writing") {
      for (let i = 0; i < 4; i++) {
        const sheet = box(i === 3 ? moving : prop, i % 2 ? trim : floor, -.12 + i * .083, .015 + i * .026, -.045, .63, .023, .43);
        sheet.rotation.y = (i - 2) * .145;
      }
      box(moving, roofPaint, -.047, .108, -.167, .12, .006, .018).rotation.y = .145;
      for (let index = 0; index < 7; index++) box(moving, ink, .09 + index * .015, .109, -.116 + index * .033, .27 - index % 3 * .049, .006, .006).rotation.y = .145;
      const pencil = box(inside, brass, .565, .497, .193, .22, .021, .023);
      pencil.rotation.y = -.36;
      box(inside, roofPaint, .672, .497, .234, .034, .02, .022).rotation.y = -.36;
      if (id === "writing") {
        box(inside, ink, -.365, .539, .116, .29, .083, .29);
        disc(inside, brass, -.365, .603, .116, .085, .052);
        box(inside, roofPaint, -.365, .688, .116, .037, .143, .041);
        box(inside, brass, -.365, .76, .116, .217, .034, .036);
      } else {
        disc(inside, brass, -.347, .493, .25, .076, .022);
        disc(inside, ink, -.347, .578, .25, .017, .17, 14);
        mesh(inside, cached("lampshade", () => new T.CylinderGeometry(.04, .097, .09, 22)), roofPaint, -.347, .668, .25);
      }
      for (const y of [.59, .91]) {
        box(inside, wood, -.38, y, -.61, .73, .05, .25);
        for (let i = 0; i < 7; i++) {
          const spine = -.68 + i * .086;
          box(inside, i % 3 === 0 ? trim : i % 2 ? wall : roofPaint, spine, y + .09, -.61, .068, .17 - i % 3 * .028, .144);
          box(inside, trim, spine, y + .046, -.534, .056, .011, .009);
        }
      }
    } else if (id === "listening" || id === "speaking") {
      box(prop, ink, 0, .088, -.021, .86, .172, .48);
      box(prop, trim, 0, .175, -.021, .86, .027, .48);
      const turntable = id === "listening" ? moving : prop;
      if (id === "listening") moving.position.set(-.2, 0, -.028);
      const wheelX = id === "listening" ? 0 : -.2, wheelZ = id === "listening" ? 0 : -.028;
      disc(turntable, roofPaint, wheelX, .203, wheelZ, .165, .033);
      for (const radius of [.08, .114, .145]) {
        const ring = mesh(turntable, cached(`ring:${radius}`, () => new T.RingGeometry(radius - .005, radius, 28)), trim, wheelX, .222, wheelZ);
        ring.rotation.x = -Math.PI / 2;
      }
      box(turntable, brass, wheelX, .225, wheelZ + .089, .013, .009, .128);
      for (let i = 0; i < 5; i++) box(prop, brass, .04 + i * .055, .209, .001, .026, .019, .22 - i * .024);
      for (const x of [-.53, .52]) for (let i = 0; i < 4; i++) box(inside, ink, x, .53 + i * .15, -.699, .31, .106, .071);
      if (id === "speaking") {
        disc(prop, brass, -.235, .217, .095, .115, .04, 20);
        moving.position.set(-.235, .236, .095);
        disc(moving, ink, 0, .101, 0, .023, .21, 14);
        const capsule = mesh(moving, cached("microphone", () => new T.CapsuleGeometry(.084, .135, 6, 16)), brass, 0, .259, 0);
        capsule.rotation.z = -.21;
        for (let i = 0; i < 8; i++) box(moving, ink, (i - 3.5) * .006, .191 + i * .018, .077, .103, .004, .008).rotation.z = .06;
      } else {
        disc(prop, brass, .294, .237, .132, .087, .038).rotation.x = Math.PI / 2;
        box(prop, ink, .31, .211, -.151, .057, .025, .044);
        box(prop, brass, .229, .232, -.091, .215, .017, .022).rotation.y = .55;
      }
    } else {
      for (const x of [-.51, -.08, .35, .68]) {
        box(inside, wood, x, .73, -.576, .31, .82, .38);
        for (const y of [.45, .71, .971]) {
          box(inside, trim, x, y, -.37, .278, .171, .047);
          box(inside, brass, x, y, -.329, .093, .04, .037);
        }
      }
      box(prop, wood, -.02, .084, .018, .71, .163, .404);
      box(prop, ink, -.02, .08, .224, .623, .11, .018);
      box(moving, stone, -.02, .041, .156, .595, .039, .32);
      box(moving, trim, -.02, .084, .314, .624, .111, .041);
      box(moving, brass, -.02, .085, .348, .13, .024, .029);
      for (let i = 0; i < 5; i++) box(moving, i % 2 ? trim : floor, -.02, .083 + .01 * (i % 2), .051 + .043 * i, .43, .08, .013).rotation.x = .42;
    }
    const details = new T.Group();
    prop.add(details);
    if (id === "reading") {
      for (let i = 0; i < 9; i++) {
        box(details, bronze, -.05, .016 + i*.004, .179-i*.001, .53, .0016, .007);
      }
      for (let i=0;i<5;i++) box(details, brass, -.334, .056, -.14 + .074*i, .022, .016, .022);
      const annotation = box(moving, roofPaint, .213,.114,.086,.091,.007,.012);
      annotation.rotation.y=-.22;
      const margin = box(moving, bronze, -.154,.112,.032,.007,.006,.316);
      margin.rotation.y=.14;
      moving.position.x = -.284;
      moving.children.forEach(item => { item.position.x += .284; });
    } else if (id === "listening") {
      for (let i=0;i<20;i++) {
        const at=i*.22-.5;
        const mark=box(details, bronze, .294+Math.cos(at)*.108, .237+Math.sin(at)*.108, .159, .009,.016,.005);
        mark.rotation.z=at-Math.PI/2;
      }
    } else if (id === "writing") {
      for (let i=0;i<4;i++) {
        const strip=box(details,i%2?trim:floor,-.245+i*.064,.097,.167+i*.014,.178,.013,.035);
        strip.rotation.y=-.20;
      }
      for (const x of [-.442,-.286]) disc(inside,bronze,x,.707,.119,.026,.022,12);
    } else if (id === "speaking") {
      const grille=new T.Group();
      moving.add(grille);
      for (const x of [-.047,-.025,0,.025,.047]) box(grille,ink,x,.260,.081,.003,.121,.008);
      for (const i of [0,1,2]) box(grille,brass,-.088+i*.013,.242+i*.032,.061,.018,.007,.009);
      moving.userData.grille=grille;
    } else if (id === "vocabulary") {
      for (const x of [-.31,.28]) box(details, bronze, x, .042, .12, .024,.023,.402);
    }
    const grille = moving.userData.grille as T.Group | undefined;
    let near = false;
    function animateProp(turn: number, ambient: number, zoom: number) {
      near = zoom > (near ? 1.20 : 1.31);
      details.visible = near;
      if (grille) grille.visible = near;
      if (id === "reading") moving.rotation.z = Math.sin(Math.min(turn, 1) * Math.PI / 2) * .63
        + .021 * Math.max(0, Math.sin(ambient * .70)) ** 5;
      else if (id === "writing") moving.position.z = Math.min(turn, 1) * .25;
      else if (id === "listening") moving.rotation.y = -turn * Math.PI * 1.4;
      else if (id === "speaking") moving.rotation.z = Math.min(turn, 1) * -.21;
      else moving.position.z = Math.min(turn, 1) * .235;
    }
    return { root, outside, inside, door, lamp, prop, animateProp, labelY: roofY + (id === "reading" ? .58 : .46) };
  }
  function dispose() {
    disposed = true;
    for (const value of materials.values()) value.dispose();
    for (const value of geometry.values()) value.dispose();
    for (const texture of maps.values()) texture.dispose();
    atlas.dispose();
  }
  return { building, box, disc, mesh, material, dispose };
}
