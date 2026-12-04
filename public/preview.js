import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const thumbnails = new Map();
let thumbnailRenderer;

function renderer() {
  const instance = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  instance.toneMapping = THREE.ACESFilmicToneMapping;
  instance.toneMappingExposure = 1.15;
  instance.shadowMap.enabled = true;
  return instance;
}

function mesh(group, shape, color, x, y, z, rotation = 0) {
  const value = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color, roughness: .88, flatShading: true }));
  value.position.set(x, y, z);
  value.rotation.y = rotation;
  value.castShadow = value.receiveShadow = true;
  group.add(value);
  return value;
}

function cabin(group, mono) {
  const paint = (color, substitute = "#ebe7e3") => mono ? substitute : color;
  const wood = paint("#986346");
  mesh(group, new THREE.BoxGeometry(3.4, 1.7, 2.8), wood, 0, .94, 0);
  const shingles = paint("#3c404e", "#c7c2cb");
  const roof = new THREE.Shape();
  roof.moveTo(-1.95, 0);
  roof.lineTo(0, 1.12);
  roof.lineTo(1.95, 0);
  roof.closePath();
  const roofMesh = mesh(group, new THREE.ExtrudeGeometry(roof, { depth: 3.15, bevelEnabled: false }), shingles, 0, 1.8, -1.58);
  roofMesh.material.side = THREE.DoubleSide;
  const dark = paint("#352f41", "#bbb4bc");
  mesh(group, new THREE.BoxGeometry(.57, 1.1, .08), dark, 0, .6, 1.42);
  for (const x of [-1.03, 1.03]) {
    mesh(group, new THREE.BoxGeometry(.66, .6, .075), dark, x, 1.05, 1.42);
    const window = mesh(group, new THREE.BoxGeometry(.47, .43, .074), paint("#edb16d"), x, 1.06, 1.47);
    if (!mono) window.material.emissive.set("#885529");
  }
  mesh(group, new THREE.BoxGeometry(.32, 1.04, .35), paint("#815950", "#aea7ad"), .84, 2.47, -.74);
  mesh(group, new THREE.BoxGeometry(4.0, .15, 1.06), paint("#a08570"), 0, .08, 1.72);
}

function terrainHeight(x, z) {
  const distance = Math.sqrt((x / 11) ** 2 + ((z - .8) / 10) ** 2);
  const rim = Math.max(0, distance - .19);
  const mountain = 4.2 * Math.exp(-((x + 5.6) ** 2 / 13 + (z + 4.7) ** 2 / 9)) +
    3.1 * Math.exp(-((x - 5.8) ** 2 / 12 + (z + 5.4) ** 2 / 8));
  return .2 + mountain + rim * (.5 * Math.cos(x * .9 + z * .25) + .25 * Math.sin(z * 1.85) - 1.9);
}

function terrain(group, mono) {
  const geometry = new THREE.PlaneGeometry(23, 17, 34, 26);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const tint = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), z = positions.getZ(index);
    const y = terrainHeight(x, z);
    positions.setY(index, y);
    tint.set(mono ? "#ddd9e2" : y > 2.75 ? "#a8a6b1" : y > 1.2 ? "#737782" : Math.abs(x + .5 * z) < .95 && z > 1 ? "#958681" : "#636e70");
    tint.multiplyScalar(.9 + .1 * Math.cos(index * 15.7));
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const ground = mesh(group, geometry, "#ffffff", 0, 0, 0);
  ground.material.vertexColors = true;
}

function tree(group, x, z, scale, mono, ground) {
  const y = ground ? terrainHeight(x, z) : 0;
  mesh(group, new THREE.CylinderGeometry(.075 * scale, .11 * scale, 1.45 * scale, 5), mono ? "#a5a1ad" : "#6d504e", x, y + .62 * scale, z);
  for (let index = 0; index < 3; index++) {
    const color = mono ? ["#bbb7c4", "#c4c0ca", "#d4d0d9"][index] : ["#384f50", "#435b58", "#5c7067"][index];
    mesh(group, new THREE.ConeGeometry((.49 - index * .09) * scale, .97 * scale, 7), color,
      x, y + (1 + index * .44) * scale, z, index * .38);
  }
}
function trees(group, mono, separate) {
  const count = separate ? 6 : 42;
  for (let index = 0; index < count; index++) {
    const x = separate ? (index % 3 - 1) * 1.15 : (index * 1.37 % 1 - .5) * 18;
    const z = separate ? (Math.floor(index / 3) - .5) * 1.2 : (index * .618 % 1 - .5) * 12;
    if (!separate && (Math.abs(x) < 2.7 && z > -2.5 || terrainHeight(x, z) > 2.8)) continue;
    tree(group, x, z, .8 + (index * .83 % 1) * .85, mono, !separate);
  }
}

function stageScene(sample) {
  const scene = new THREE.Scene();
  const mono = sample === "clay" || sample === "terrain" || sample === "cabin" || sample === "trees";
  const lighting = sample === "light" || sample === "color";
  scene.background = new THREE.Color(mono ? "#dfdce8" : lighting ? "#b8a5b7" : "#c3bdca");
  const group = new THREE.Group();
  scene.add(group);
  if (!["cabin", "trees"].includes(sample)) terrain(group, mono);
  if (!["terrain", "trees"].includes(sample)) cabin(group, mono);
  if (!["terrain", "cabin"].includes(sample)) trees(group, mono, sample === "trees");
  if (sample === "cabin" || sample === "trees") {
    mesh(group, new THREE.CylinderGeometry(3.3, 3.3, .12, 48), "#d3cddd", 0, -.1, 0);
  }
  scene.add(new THREE.HemisphereLight("#f1f1ff", "#837086", lighting ? 1.4 : 2.15));
  const key = new THREE.DirectionalLight(lighting ? "#ffd6a3" : "#fff7f0", lighting ? 3 : 2);
  key.position.set(-8, 14, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -14;
  key.shadow.camera.right = key.shadow.camera.top = 14;
  key.shadow.normalBias = .03;
  scene.add(key);
  return scene;
}

function sampleCamera(sample, ratio) {
  const height = sample === "cabin" || sample === "trees" ? 6.4 : sample === "terrain" ? 15 : 11.4;
  const camera = new THREE.OrthographicCamera(-height * ratio / 2, height * ratio / 2, height / 2, -height / 2, .1, 100);
  camera.position.set(13, 11, 18);
  camera.lookAt(0, .7, 0);
  return camera;
}

function release(scene) {
  scene.traverse(object => {
    object.geometry?.dispose();
    for (const material of [object.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
    object.shadow?.map?.dispose();
  });
}

export function thumbnail(sample) {
  if (thumbnails.has(sample)) return thumbnails.get(sample);
  thumbnailRenderer ??= renderer();
  thumbnailRenderer.setSize(440, 240);
  const scene = stageScene(sample);
  const camera = sampleCamera(sample, 440 / 240);
  thumbnailRenderer.render(scene, camera);
  const url = thumbnailRenderer.domElement.toDataURL("image/webp", .85);
  release(scene);
  thumbnails.set(sample, url);
  return url;
}

function loadModel(model) {
  const modelUrl = new URL(model, location.href);
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(resource => {
    const resolved = new URL(resource, modelUrl);
    if (resolved.origin !== modelUrl.origin && !["blob:", "data:"].includes(resolved.protocol)) {
      throw new Error("模型引用了其他站点的资源");
    }
    return resolved.href;
  });
  return new GLTFLoader(manager).loadAsync(modelUrl.href).then(result => result.scene);
}

function indexMeshes(root) {
  const byId = new Map();
  root.updateMatrixWorld(true);
  function visit(object, inherited) {
    if (!object.visible) return;
    const id = typeof object.userData.scene_node_id === "string" ? object.userData.scene_node_id : inherited;
    if (id && object.isMesh) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(object);
    }
    for (const child of object.children) visit(child, id);
  }
  visit(root);
  return byId;
}

function isolatedMeshes(meshes) {
  const group = new THREE.Group();
  for (const mesh of meshes ?? []) {
    const copy = mesh.clone(false);
    copy.matrix.copy(mesh.matrixWorld);
    copy.matrixAutoUpdate = false;
    group.add(copy);
  }
  return group;
}

function modelScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#e8e3ef");
  scene.add(new THREE.HemisphereLight("#ffffff", "#9688a2", 2.5));
  const key = new THREE.DirectionalLight("#ffffff", 2.3);
  key.position.set(3, 5, 4);
  scene.add(key);
  return scene;
}

function modelCamera(bounds, aspect) {
  const { center, radius } = bounds.getBoundingSphere(new THREE.Sphere());
  const extent = radius || 1;
  const angle = THREE.MathUtils.degToRad(20);
  const distance = 1.1 * extent / Math.sin(Math.min(angle, Math.atan(aspect * Math.tan(angle))));
  const camera = new THREE.PerspectiveCamera(40, aspect, Math.max(extent * 0.01, distance - extent * 1.5), distance + extent * 3);
  camera.position.copy(center).addScaledVector(new THREE.Vector3(1, .66, 1.3).normalize(), distance);
  camera.lookAt(center);
  return { camera, center };
}

function thumbnailCamera(bounds, aspect) {
  const center = bounds.getCenter(new THREE.Vector3());
  const diameter = bounds.getSize(new THREE.Vector3()).length();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, diameter * .1, diameter * 5);
  camera.position.copy(center).addScaledVector(new THREE.Vector3(1, .66, 1.3).normalize(), diameter * 2);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const corner = new THREE.Vector3();
  let halfWidth = 0, halfHeight = 0;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        halfWidth = Math.max(halfWidth, Math.abs(corner.x));
        halfHeight = Math.max(halfHeight, Math.abs(corner.y));
      }
    }
  }
  camera.top = 1.16 * Math.max(halfHeight, halfWidth / aspect);
  camera.bottom = -camera.top;
  camera.right = camera.top * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  return camera;
}

const modelThumbnailBatches = new Map();
export function objectThumbnails(model, ids) {
  const key = JSON.stringify([model, [...ids].sort()]);
  if (!modelThumbnailBatches.has(key)) {
    // Cache the current structural previews and release each source GLB after its batch.
    if (modelThumbnailBatches.size >= 4) modelThumbnailBatches.delete(modelThumbnailBatches.keys().next().value);
    const batch = loadModel(model).then(async root => {
      const output = new Map();
      const clay = new THREE.MeshStandardMaterial({ color: 0x746f85, roughness: .87, side: THREE.DoubleSide });
      try {
        const meshes = indexMeshes(root);
        const scene = modelScene();
        scene.overrideMaterial = clay;
        thumbnailRenderer ??= renderer();
        for (const [index, id] of ids.entries()) {
          if (!meshes.has(id)) continue;
          if (index && index % 4 === 0) await new Promise(resolve => requestAnimationFrame(resolve));
          const group = isolatedMeshes(meshes.get(id));
          const bounds = new THREE.Box3().setFromObject(group);
          if (bounds.isEmpty()) continue;
          // The cards use a wide crop, so frame the mesh for the same ratio.
          thumbnailRenderer.setSize(440, 200);
          const { camera } = modelCamera(bounds, 440 / 200);
          scene.add(group);
          thumbnailRenderer.render(scene, camera);
          scene.remove(group);
          output.set(id, thumbnailRenderer.domElement.toDataURL("image/webp", .85));
        }
        return output;
      } finally {
        clay.dispose();
        release(root);
      }
    }).catch(cause => {
      modelThumbnailBatches.delete(key);
      throw cause;
    });
    modelThumbnailBatches.set(key, batch);
  }
  return modelThumbnailBatches.get(key);
}

export async function openPreview(target, { model, sample, nodeId }) {
  let scene;
  let camera;
  let center;
  let root;
  const width = Math.max(target.clientWidth, 300), height = Math.min(420, width * .62);
  if (model) {
    root = await loadModel(model);
    const objects = nodeId ? isolatedMeshes(indexMeshes(root).get(nodeId)) : root;
    const bounds = new THREE.Box3().setFromObject(objects);
    if (bounds.isEmpty()) {
      release(root);
      throw new Error("没有可预览的网格");
    }
    scene = modelScene();
    scene.add(objects);
    ({ camera, center } = modelCamera(bounds, width / height));
  } else {
    scene = stageScene(sample);
    camera = sampleCamera(sample, width / height);
    center = new THREE.Vector3(0, .7, 0);
  }
  const display = renderer();
  display.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  display.setSize(width, height, false);
  display.domElement.setAttribute("aria-label", "可旋转的 3D 场景");
  target.replaceChildren(display.domElement);
  const controls = new OrbitControls(camera, display.domElement);
  controls.target.copy(center);
  const draw = () => display.render(scene, camera);
  controls.addEventListener("change", draw);
  controls.update();
  draw();
  return () => {
    controls.dispose();
    release(root ?? scene);
    display.dispose();
    display.forceContextLoss();
    display.domElement.remove();
  };
}
