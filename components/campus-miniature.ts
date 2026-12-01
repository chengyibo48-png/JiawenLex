import * as T from "three";
import { createTownKit } from "./study-town-model";
import { campusStations, mix, smooth, type YarnFrame } from "./yarn-shapes";

export function campusMiniature(dark: boolean, redraw: () => void, contactMap: T.Texture) {
  const root = new T.Group();
  const kit = createTownKit(dark, redraw);
  const contact = new T.PlaneGeometry(1, 1);
  const shade = new T.MeshBasicMaterial({ map: contactMap, color: "#221e18", opacity: .44, transparent: true, depthWrite: false });
  const station: (ReturnType<typeof kit.building> & typeof campusStations[number])[] = [];

  function update(frame: YarnFrame) {
    const site = campusStations.find(item => item.id === frame.room);
    root.visible = Boolean(site);
    if (!site) return;
    let model = station.find(item => item.id === site.id);
    if (!model) {
      model = { ...site, ...kit.building(site.id) };
      const shadow = new T.Mesh(contact, shade);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(.15, .173, .13);
      shadow.scale.set(1.48, 1.03, 1);
      model.inside.add(shadow);
      model.root.position.set(site.point[0], site.point[1], site.point[2]);
      model.root.rotation.y = site.turn;
      root.add(model.root);
      station.push(model);
    }
    const enter = frame.roomMix * (1 - smooth(.06, .74, frame.progress));
    for (const item of station) item.root.visible = model === item && enter > .12;
    const reveal = smooth(.12, .52, enter);
    model.root.position.y = site.point[1] - .72 * (1 - reveal);
    model.root.scale.setScalar(mix(.73, 1, reveal));
    model.door.rotation.y = -1.61 * smooth(.12, .66, enter);
    const peel = smooth(.42, .78, enter);
    model.outside.visible = peel < 1;
    model.outside.position.set(0, -.47 * peel, -.69 * peel);
    model.outside.rotation.x = -.43 * peel;
    model.outside.scale.y = mix(1, .13, peel);
    model.inside.visible = enter > .49;
    const open = smooth(.49, .94, enter);
    model.inside.scale.y = mix(.72, 1, open);
    model.inside.position.y = -.26 * (1 - open);
    model.animateProp(model.inside.visible ? 1 - (1 - frame.instrument) ** 3 : 0, frame.ambient, frame.camera.zoom);
  }

  return { root, station, update, dispose() {
    kit.dispose();
    contact.dispose();
    shade.dispose();
  }};
}
