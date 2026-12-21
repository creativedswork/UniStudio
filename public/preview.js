import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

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
  return new GLTFLoader(manager).loadAsync(modelUrl.href);
}

function indexMeshes(root) {
  const byId = new Map();
  root.updateMatrixWorld(true);
  function visit(object, ancestors) {
    if (!object.visible) return;
    const id = object.userData.scene_node_id;
    const ids = typeof id === "string" && id && !ancestors.includes(id) ? [...ancestors, id] : ancestors;
    if (object.isMesh) {
      for (const objectId of ids) {
        if (!byId.has(objectId)) byId.set(objectId, []);
        byId.get(objectId).push(object);
      }
    }
    for (const child of object.children) visit(child, ids);
  }
  visit(root, []);
  return byId;
}

function selectMeshes(byId, ids) {
  const list = Array.isArray(ids) ? ids : ids ? [ids] : [];
  if (!list.length) return [];
  const seen = new Set();
  const matched = [];
  for (const id of list) {
    for (const mesh of byId.get(id) ?? []) {
      if (seen.has(mesh)) continue;
      seen.add(mesh);
      matched.push(mesh);
    }
  }
  return matched;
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
  scene.background = new THREE.Color("#2a2638");
  scene.add(new THREE.HemisphereLight("#f4f0ff", "#5c5373", 1.55));
  const key = new THREE.DirectionalLight("#fffcf7", 2.0);
  key.position.set(3, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight("#c8d6ff", 0.85);
  rim.position.set(-4, 2.5, -3);
  scene.add(rim);
  return scene;
}

function deliveryAsset(model, delivery, name) {
  const archived = delivery.assets?.find(asset => asset.name === name)?.url;
  if (archived) return archived;
  // Runs still connected to an older Studio can read the sibling files of their published GLB.
  const url = new URL(model, location.href);
  if (!/^\/artifacts\/scene_[a-f0-9-]+\/artifacts\/\d+\/final[.]glb$/.test(url.pathname)) return;
  url.pathname = url.pathname.replace(/final[.]glb$/, name);
  return url.href;
}

async function loadProfile(model, delivery) {
  const url = deliveryAsset(model, delivery, "render-profile.json");
  if (!url) return;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return;
    const profile = await response.json();
    if (profile.iteration === delivery.iteration && profile.colorManagement && profile.world && Array.isArray(profile.lights)) return profile;
  } catch { /* Exported GLB lights and cameras still work without a profile. */ }
}

async function deliveryLighting(scene, root, profile, environmentUrl) {
  let hasLights = false;
  const restored = new Set(profile?.lights.filter(light => light.worldMatrix?.length === 16)
    .map(light => THREE.PropertyBinding.sanitizeNodeName(light.name)));
  root.traverse(object => {
    if (!object.isLight) return;
    hasLights = true;
    if (restored.has(object.name)) object.visible = false;
  });
  if (!profile) return { hasLights };
  if (profile.lights.some(light => light.type === "AREA")) {
    const { RectAreaLightUniformsLib } = await import("three/addons/lights/RectAreaLightUniformsLib.js");
    RectAreaLightUniformsLib.init();
  }
  for (const light of profile.lights) {
    if (light.worldMatrix?.length !== 16) continue;
    const color = new THREE.Color().fromArray(light.color);
    const energy = Math.max(light.energy ?? 0, 0);
    let source;
    if (light.type === "AREA") {
      source = new THREE.RectAreaLight(color, 1, Math.max(.01, light.size),
        Math.max(.01, ["RECTANGLE", "ELLIPSE"].includes(light.shape) ? light.sizeY : light.size));
    } else if (light.type === "SUN") source = new THREE.DirectionalLight(color, energy);
    else if (light.type === "SPOT") {
      source = new THREE.SpotLight(color, energy / (4 * Math.PI), 0,
        THREE.MathUtils.clamp(light.spotSize / 2, .01, Math.PI / 2), light.spotBlend);
    } else source = new THREE.PointLight(color);
    if (source.isRectAreaLight || source.isPointLight) source.power = energy;
    new THREE.Matrix4().fromArray(light.worldMatrix).decompose(source.position, source.quaternion, source.scale);
    scene.add(source);
    if (source.target) {
      source.target.position.set(0, 0, -1).applyQuaternion(source.quaternion).add(source.position);
      scene.add(source.target);
    }
  }
  let environment;
  if (profile.world.environmentUri && environmentUrl) {
    try {
      const { EXRLoader } = await import("three/addons/loaders/EXRLoader.js");
      environment = await new EXRLoader().loadAsync(environmentUrl);
    } catch { /* Fall back to the exported background color. */ }
  }
  if (!environment) {
    const rgba = [...profile.world.color.slice(0, 3), 1];
    environment = new THREE.DataTexture(new Float32Array([...rgba, ...rgba]), 2, 1, THREE.RGBAFormat, THREE.FloatType);
    environment.needsUpdate = true;
  }
  environment.colorSpace = THREE.LinearSRGBColorSpace;
  environment.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = environment;
  scene.environmentIntensity = profile.world.strength;
  scene.environmentRotation.y = profile.world.environmentRotationY ?? 0;
  if (!profile.render?.filmTransparent) {
    scene.background = environment;
    scene.backgroundIntensity = scene.environmentIntensity;
    scene.backgroundRotation.y = scene.environmentRotation.y;
  }
  return { hasLights: true, environment };
}

function deliveryCamera(root, profile) {
  const cameras = [];
  root.traverse(object => { if (object.isCamera) cameras.push(object); });
  const profileCamera = profile?.camera?.name && cameras.find(camera => camera.name === THREE.PropertyBinding.sanitizeNodeName(profile.camera.name));
  const primaryCamera = cameras.find(camera =>
    camera.name === "Reference_Camera_1" ||
    camera.parent?.name === "Reference_Camera_1" ||
    /^Reference_Camera_1(?:$|[._\d])/.test(camera.name)
  );
  const selected = profileCamera ?? primaryCamera ?? cameras[0];
  if (!selected) return;
  const camera = selected.clone(false);
  selected.getWorldPosition(camera.position);
  selected.getWorldQuaternion(camera.quaternion);
  camera.scale.set(1, 1, 1);
  const aspect = (profile?.render?.resolutionX / profile?.render?.resolutionY) || camera.aspect || 1;
  const projection = profileCamera && profile.camera.projectionMatrix?.length === 16 ? new THREE.Matrix4().fromArray(profile.camera.projectionMatrix) : undefined;
  return { camera, aspect, projection };
}

async function deliveryColorTransform(profile, { transparent = false, samples = 0 } = {}) {
  const lut = profile?.colorManagement.displayLut;
  if (!lut?.uri?.startsWith("data:image/png;base64,") || !(lut.size > 1 && lut.maxLinear > 0)) return;
  let texture;
  try {
    texture = await new THREE.TextureLoader().loadAsync(lut.uri);
  } catch { return; }
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const rtOpts = { type: THREE.HalfFloatType, ...(samples > 0 ? { samples } : {}) };
  const buffer = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    toneMapped: false, depthTest: false, depthWrite: false, transparent,
    uniforms: { source: { value: buffer.texture }, lut: { value: texture },
      size: { value: lut.size }, maxLinear: { value: lut.maxLinear },
      unpremultiply: { value: transparent ? 1.0 : 0.0 } },
    vertexShader: "varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}",
    fragmentShader: `
      uniform sampler2D source, lut;
      uniform float size, maxLinear, unpremultiply;
      varying vec2 vUv;
      void main() {
        vec4 color = texture2D(source, vUv);
        if (unpremultiply > 0.5 && color.a <= 0.0005) discard;
        vec3 linearRgb = unpremultiply > 0.5 ? color.rgb / max(color.a, 0.0005) : color.rgb;
        // Blender stores the sampled linear-to-display transform as horizontal blue slices.
        vec3 p = pow(clamp(linearRgb / maxLinear, 0.0, 1.0), vec3(1.0/3.0)) * (size-1.0);
        float blue = floor(p.b);
        float row = (p.g + 0.5) / size;
        vec3 lower = texture2D(lut, vec2((p.r + blue * size + 0.5) / (size * size), row)).rgb;
        vec3 upper = texture2D(lut, vec2((p.r + min(blue+1.0,size-1.0) * size + 0.5) / (size * size), row)).rgb;
        gl_FragColor = vec4(mix(lower, upper, fract(p.b)), color.a);
      }`,
  }));
  return {
    render(display, scene, camera, { onBeforeComposite = null } = {}) {
      buffer.setSize(display.domElement.width, display.domElement.height);
      display.setRenderTarget(buffer);
      if (transparent) {
        const prevAlpha = display.getClearAlpha();
        display.setClearAlpha(0);
        display.clear(true, true, false);
        display.render(scene, camera);
        display.setClearAlpha(prevAlpha);
      } else {
        display.render(scene, camera);
      }
      display.setRenderTarget(null);
      if (onBeforeComposite) {
        onBeforeComposite();
        const prevAutoClear = display.autoClear;
        display.autoClear = false;
        quad.render(display);
        display.autoClear = prevAutoClear;
      } else {
        quad.render(display);
      }
    },
    dispose() { buffer.dispose(); quad.material.dispose(); quad.dispose(); texture.dispose(); },
  };
}

function fitDistance(extent, aspect) {
  const angle = THREE.MathUtils.degToRad(20);
  return 1.1 * extent / Math.sin(Math.min(angle, Math.atan(aspect * Math.tan(angle))));
}

function modelCamera(bounds, aspect) {
  const { center, radius } = bounds.getBoundingSphere(new THREE.Sphere());
  const extent = radius || 1;
  const distance = fitDistance(extent, aspect);
  const camera = new THREE.PerspectiveCamera(40, aspect, distance - extent * 1.05, distance + extent * 1.05);
  camera.position.copy(center).addScaledVector(new THREE.Vector3(1, .66, 1.3).normalize(), distance);
  camera.lookAt(center);
  return { camera, center, extent };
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
  const entries = ids.map(item => typeof item === "string"
    ? { id: item, nodeIds: [item] }
    : { id: item.id, nodeIds: item.nodeIds?.length ? item.nodeIds : [item.id] });
  const key = JSON.stringify([model, [...entries].sort((a, b) => a.id.localeCompare(b.id))]);
  if (!modelThumbnailBatches.has(key)) {
    // Cache the current structural previews and release each source GLB after its batch.
    if (modelThumbnailBatches.size >= 4) modelThumbnailBatches.delete(modelThumbnailBatches.keys().next().value);
    const batch = loadModel(model).then(async ({ scene: root }) => {
      const output = new Map();
      const clay = new THREE.MeshStandardMaterial({ color: 0x746f85, roughness: .87, side: THREE.DoubleSide });
      try {
        const meshes = indexMeshes(root);
        const scene = modelScene();
        scene.overrideMaterial = clay;
        thumbnailRenderer ??= renderer();
        for (const [index, { id, nodeIds }] of entries.entries()) {
          const matched = selectMeshes(meshes, nodeIds);
          if (!matched.length) continue;
          if (index && index % 4 === 0) await new Promise(resolve => requestAnimationFrame(resolve));
          const group = isolatedMeshes(matched);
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

const singleModelThumbnails = new Map();
export function modelThumbnail(model) {
  if (!singleModelThumbnails.has(model)) {
    if (singleModelThumbnails.size >= 24) singleModelThumbnails.delete(singleModelThumbnails.keys().next().value);
    const task = loadModel(model).then(({ scene: root }) => {
      try {
        const bounds = new THREE.Box3().setFromObject(root);
        if (bounds.isEmpty()) return undefined;
        const scene = modelScene();
        scene.add(root);
        thumbnailRenderer ??= renderer();
        thumbnailRenderer.setSize(440, 200);
        const { camera } = modelCamera(bounds, 440 / 200);
        thumbnailRenderer.render(scene, camera);
        scene.remove(root);
        return thumbnailRenderer.domElement.toDataURL("image/webp", .85);
      } finally {
        release(root);
      }
    }).catch(cause => {
      singleModelThumbnails.delete(model);
      throw cause;
    });
    singleModelThumbnails.set(model, task);
  }
  return singleModelThumbnails.get(model);
}

export async function openPreview(target, { model, sample, nodeId, nodeIds, delivery }) {
  let scene;
  let camera;
  let center;
  let extent;
  let root;
  let profile, shot, environment;
  const initialAspect = Math.max(target.clientWidth, 1) / Math.max(target.clientHeight, 1);
  if (model) {
    const [gltf, exportedProfile] = await Promise.all([loadModel(model), delivery && loadProfile(model, delivery)]);
    root = gltf.scene;
    profile = exportedProfile;
    const targetIds = nodeIds?.length ? nodeIds : nodeId ? [nodeId] : undefined;
    const objects = targetIds ? isolatedMeshes(selectMeshes(indexMeshes(root), targetIds)) : root;
    const bounds = new THREE.Box3().setFromObject(objects);
    if (bounds.isEmpty()) {
      release(root);
      throw new Error("没有可预览的网格");
    }
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#2a2638");
    if (delivery) {
      const lighting = await deliveryLighting(scene, root, profile, deliveryAsset(model, delivery, "environment.exr"));
      environment = lighting.environment;
      if (!lighting.hasLights) scene = modelScene();
    } else scene = modelScene();
    if (!targetIds) shot = deliveryCamera(root, profile);
    scene.add(objects);
    ({ camera, center, extent } = modelCamera(bounds, initialAspect));
  } else {
    scene = stageScene(sample);
    camera = sampleCamera(sample, initialAspect);
    center = new THREE.Vector3(0, .7, 0);
  }
  const orbitCamera = camera;
  if (shot) camera = shot.camera;
  const display = renderer();
  const colorTransform = display.extensions.has("EXT_color_buffer_float") && await deliveryColorTransform(profile);
  if (profile) {
    display.toneMapping = colorTransform ? THREE.NoToneMapping : profile.colorManagement.viewTransform?.toLowerCase().includes("agx") ?
      THREE.AgXToneMapping : THREE.LinearToneMapping;
    display.toneMappingExposure = 2 ** (profile.colorManagement.exposure ?? 0);
  }
  display.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  display.domElement.setAttribute("aria-label", "可旋转的 3D 场景");
  display.domElement.tabIndex = 0;
  target.replaceChildren(display.domElement);
  const startingCamera = shot && camera.clone(false);
  const startingTarget = shot && camera.getWorldDirection(new THREE.Vector3())
    .multiplyScalar(camera.position.distanceTo(center) || extent).add(camera.position);
  const controls = new OrbitControls(camera, display.domElement);
  controls.target.copy(startingTarget || center);
  const initialDistance = camera.position.distanceTo(center);
  const minOrbitDistance = extent ? Math.max(.02, Math.min(extent * .005, .5)) : undefined;
  if (minOrbitDistance) controls.minDistance = minOrbitDistance;
  controls.update();
  if (startingCamera) camera.quaternion.copy(startingCamera.quaternion);
  const forward = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const draw = () => {
    if (extent && camera === orbitCamera) {
      const depth = offset.subVectors(center, camera.position).dot(camera.getWorldDirection(forward));
      const targetDist = camera.position.distanceTo(controls.target);
      const margin = extent * 1.05;
      camera.near = Math.max(.02, Math.min(targetDist * .02, extent * .002));
      camera.far = Math.max(camera.near + 2 * margin, depth + margin, targetDist + extent * 2);
    } else if (extent && camera === shot?.camera && !shot.projection && camera.isPerspectiveCamera) {
      camera.far = Math.max(startingCamera.far || 100, camera.position.distanceTo(center) + extent * 1.5);
    }
    camera.updateProjectionMatrix();
    if (camera === shot?.camera && shot.projection) {
      camera.projectionMatrix.copy(shot.projection);
      if (camera.isOrthographicCamera) {
        camera.projectionMatrix.elements[0] *= camera.zoom;
        camera.projectionMatrix.elements[5] *= camera.zoom;
      }
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    if (colorTransform) colorTransform.render(display, scene, camera);
    else display.render(scene, camera);
  };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = target;
    if (!width || !height) return;
    const aspect = width / height;
    if (camera === shot?.camera) {
      display.setSize(Math.round(Math.min(width, height * shot.aspect)), Math.round(Math.min(height, width / shot.aspect)));
      if (camera.isPerspectiveCamera) camera.aspect = shot.aspect;
    } else if (extent) {
      display.setSize(width, height);
      const scale = fitDistance(extent, aspect) / fitDistance(extent, camera.aspect);
      camera.position.sub(controls.target).multiplyScalar(scale).add(controls.target);
      camera.aspect = aspect;
    } else {
      display.setSize(width, height);
      camera.right = camera.top * aspect;
      camera.left = -camera.right;
    }
    draw();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  controls.addEventListener("change", draw);
  const pressed = new Set();
  const right = new THREE.Vector3(), movement = new THREE.Vector3();
  const keys = ["KeyW", "KeyA", "KeyS", "KeyD"];
  let movementFrame = 0, previousTime;
  function clearMovement() {
    pressed.clear();
    cancelAnimationFrame(movementFrame);
    movementFrame = 0;
  }
  function move(now) {
    const seconds = THREE.MathUtils.clamp((now - previousTime) / 1000, 0, .05);
    previousTime = now;
    const ahead = Number(pressed.has("KeyW")) - Number(pressed.has("KeyS"));
    const across = Number(pressed.has("KeyD")) - Number(pressed.has("KeyA"));
    if (ahead || across) {
      camera.getWorldDirection(forward);
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      const speed = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * .25, .2, Math.max(16, (extent || 1) * .5));
      movement.copy(forward).multiplyScalar(ahead).addScaledVector(right, across).normalize().multiplyScalar(seconds * speed);
      camera.position.add(movement);
      controls.target.add(movement);
      draw();
    }
    movementFrame = requestAnimationFrame(move);
  }
  const focus = () => display.domElement.focus({ preventScroll: true });
  display.domElement.addEventListener("pointerdown", focus);
  display.domElement.addEventListener("keydown", event => {
    if (!keys.includes(event.code) || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    pressed.add(event.code);
    if (!movementFrame) {
      const now = performance.now();
      previousTime = now - 16;
      move(now);
    }
  });
  display.domElement.addEventListener("keyup", event => {
    if (pressed.delete(event.code) && !pressed.size) clearMovement();
  });
  display.domElement.addEventListener("blur", clearMovement);
  window.addEventListener("blur", clearMovement);
  return {
    fit() {
      offset.subVectors(camera.position, controls.target).normalize();
      camera = orbitCamera;
      controls.object = camera;
      if (minOrbitDistance) controls.minDistance = minOrbitDistance;
      const distance = extent ? fitDistance(extent, camera.aspect) : initialDistance;
      camera.position.copy(center).addScaledVector(offset, distance);
      camera.zoom = 1;
      controls.target.copy(center);
      controls.update();
      resize();
    },
    resetCamera: shot && (() => {
      camera = shot.camera;
      controls.object = camera;
      camera.position.copy(startingCamera.position);
      camera.zoom = startingCamera.zoom;
      controls.target.copy(startingTarget);
      if (minOrbitDistance) controls.minDistance = minOrbitDistance;
      controls.update();
      camera.quaternion.copy(startingCamera.quaternion);
      resize();
    }),
    dispose() {
      clearMovement();
      window.removeEventListener("blur", clearMovement);
      observer.disconnect();
      controls.dispose();
      release(root ?? scene);
      environment?.dispose();
      colorTransform && colorTransform.dispose();
      display.dispose();
      display.forceContextLoss();
      display.domElement.remove();
    },
  };
}

function blenderToThree(v) {
  return new THREE.Vector3(Number(v[0]) || 0, Number(v[2]) || 0, -(Number(v[1]) || 0));
}

function blenderDimsToThree(d) {
  return new THREE.Vector3(
    Math.max(0.12, Math.abs(Number(d[0]) || 0.5)),
    Math.max(0.12, Math.abs(Number(d[2]) || 0.5)),
    Math.max(0.12, Math.abs(Number(d[1]) || 0.5)),
  );
}

function roleOrder(role) {
  if (role === "terrain") return 0;
  if (role === "background_envelope") return 1;
  if (role === "subject") return 2;
  return 3;
}

function buildBoxMassing(w, h, d, material, edgeMaterial) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d);
  const body = new THREE.Mesh(geo, material);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  if (edgeMaterial) {
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMaterial);
    edges.position.y = h / 2;
    group.add(edges);
  }
  return group;
}

function buildHorizonRingMassing(dx, dy, dz) {
  const group = new THREE.Group();
  const rx = Math.max(12, Math.min(dx * 0.45, 220));
  const rz = Math.max(12, Math.min(dz * 0.45, 220));
  const h = Math.max(4, Math.min(dy * 0.72, 48));
  const segs = 36;
  const geom = new THREE.CylinderGeometry(1, 1.06, 1, segs, 1, true);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const ridge = y > 0 ? 0.55 + 0.45 * Math.abs(Math.sin(angle * 3.5 + 0.6) * Math.cos(angle * 2.0 - 0.3)) : 0;
    pos.setXYZ(i, x * rx, ridge * h, z * rz);
  }
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: "#d6d0e8", roughness: 0.95, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false,
  });
  group.add(new THREE.Mesh(geom, mat));
  const wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(geom, 18),
    new THREE.LineBasicMaterial({ color: "#9c8ec4", transparent: true, opacity: 0.35 }),
  );
  group.add(wire);
  return group;
}

function buildTerrainPlinthMassing(dx, dy, dz, stageState) {
  const group = new THREE.Group();
  const w = Math.max(6, Math.min(dx, 260));
  const d = Math.max(6, Math.min(dz, 260));
  const h = Math.max(0.35, Math.min(dy * 0.25, 3.2));
  const geo = new THREE.PlaneGeometry(w, d, 24, 24);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) / (w * 0.5);
    const pz = pos.getZ(i) / (d * 0.5);
    const undulation = (0.35 + 0.35 * Math.cos(px * 2.1) * Math.cos(pz * 1.9) + 0.2 * Math.sin(px * 3.4 - pz * 2.3)) * h;
    pos.setY(i, Math.max(0, undulation));
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: stageState === "planned" ? "#dfd9f0" : "#e3dfef",
    roughness: 0.94, flatShading: true,
    transparent: stageState === "planned", opacity: stageState === "planned" ? 0.55 : 0.92,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  group.add(mesh);
  const wire = new THREE.LineSegments(
    new THREE.WireframeGeometry(geo),
    new THREE.LineBasicMaterial({ color: "#b1a4d1", transparent: true, opacity: 0.28 }),
  );
  wire.position.y = 0.03;
  group.add(wire);
  return group;
}

function buildCameraFrustumMesh() {
  const group = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: "#6d4aff", transparent: true, opacity: 0.78 });
  const pts = [
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.9, 0.55, -1.6),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.9, 0.55, -1.6),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.9, -0.55, -1.6),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.9, -0.55, -1.6),
    new THREE.Vector3(-0.9, 0.55, -1.6), new THREE.Vector3(0.9, 0.55, -1.6),
    new THREE.Vector3(0.9, 0.55, -1.6), new THREE.Vector3(0.9, -0.55, -1.6),
    new THREE.Vector3(0.9, -0.55, -1.6), new THREE.Vector3(-0.9, -0.55, -1.6),
    new THREE.Vector3(-0.9, -0.55, -1.6), new THREE.Vector3(-0.9, 0.55, -1.6),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  group.add(new THREE.LineSegments(geo, mat));
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.28, 0.34),
    new THREE.MeshStandardMaterial({ color: "#5e3be8", roughness: 0.45, metalness: 0.2 }),
  );
  body.position.z = 0.14;
  group.add(body);
  group.visible = false;
  return group;
}

export function createLiveStage(container, options = {}) {
  const onPickNode = typeof options?.onPickNode === "function" ? options.onPickNode : null;
  const display = renderer();
  display.setPixelRatio(Math.min(devicePixelRatio, 2));
  display.shadowMap.type = THREE.PCFSoftShadowMap;
  container.append(display.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#efecf8");
  scene.fog = new THREE.Fog("#efecf8", 120, 620);

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 2400);
  camera.position.set(16, 13, 19);

  const controls = new OrbitControls(camera, display.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.target.set(0, 1.5, 0);

  const hemi = new THREE.HemisphereLight("#f7f4ff", "#8e83ab", 1.55);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight("#fffaf0", 1.85);
  keyLight.position.set(14, 24, 16);
  keyLight.castShadow = true;
  const maxShadowRes = (display.capabilities?.maxTextureSize ?? 2048) >= 4096 ? 4096 : 2048;
  keyLight.shadow.mapSize.set(maxShadowRes, maxShadowRes);
  keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -28;
  keyLight.shadow.camera.right = keyLight.shadow.camera.top = 28;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 110;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.06;
  scene.add(keyLight);
  scene.add(keyLight.target);
  const rimLight = new THREE.DirectionalLight("#b8cbff", 0.65);
  rimLight.position.set(-16, 10, -14);
  scene.add(rimLight);

  // Dynamic sky dome + exported Blender lights & volumetric god-ray shafts (active in lighting/appearance/final stages)
  const skyUniforms = {
    uZenith: { value: new THREE.Color("#4f9be8") },
    uHorizon: { value: new THREE.Color("#dceef9") },
    uSunColor: { value: new THREE.Color("#ffe7b0") },
    uSunDir: { value: new THREE.Vector3(0.85, 0.5, -0.05).normalize() },
    uCloudStrength: { value: 0.35 },
    uTime: { value: 0 },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1600, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uCloudStrength;
        uniform float uTime;
        varying vec3 vWorldDir;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = m * p * 2.05;
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 12.0) * 0.28;
          col += uSunColor * pow(sunDot, 96.0) * 0.55;
          if (h > 0.03 && uCloudStrength > 0.01) {
            vec2 uv = d.xz / (h + 0.22) * 1.45 + vec2(uTime * 0.004, -uTime * 0.002);
            float n = fbm(uv);
            float cloud = smoothstep(0.48, 0.78, n) * smoothstep(0.03, 0.22, h) * uCloudStrength;
            vec3 cloudCol = mix(vec3(0.95, 0.97, 1.0), uSunColor * 1.08, pow(sunDot, 4.0) * 0.45);
            col = mix(col, cloudCol, cloud);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  skyDome.visible = false;
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // Camera-locked Cycles render sky backdrop (pixel-locked to Blender's primary camera so
  // procedural world shaders — exact clouds & volumetric golden sunbeams — show behind live 3D meshes,
  // smoothly crossfading into the 360° skyDome whenever the user orbits away).
  const texLoader = new THREE.TextureLoader();
  const loadedRenderTex = new Map();
  let activeRenderSkyUrl = "";
  let renderBackdropTex = null;
  let isLitPhaseActive = false;
  const renderBackdropUniforms = {
    uMap: { value: null },
    uVpAspect: { value: 16 / 9 },
    uImgAspect: { value: 16 / 9 },
    uOpacity: { value: 0 },
  };
  const renderBackdropQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: renderBackdropUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.99999, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uVpAspect;
        uniform float uImgAspect;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 uv = vUv;
          float scaleX = uVpAspect / max(uImgAspect, 0.01);
          uv.x = (uv.x - 0.5) * scaleX + 0.5;
          float edgeMask = 1.0;
          if (uv.x < 0.0 || uv.x > 1.0) {
            float over = uv.x < 0.0 ? -uv.x : (uv.x - 1.0);
            edgeMask = 1.0 - smoothstep(0.0, 0.08, over);
          }
          vec4 tex = texture2D(uMap, clamp(uv, vec2(0.002), vec2(0.998)));
          gl_FragColor = vec4(tex.rgb, uOpacity * edgeMask);
        }
      `,
    }),
  );
  renderBackdropQuad.visible = false;
  renderBackdropQuad.frustumCulled = false;
  renderBackdropQuad.renderOrder = -5;
  scene.add(renderBackdropQuad);

  function loadRenderSkyBackdrop(url, enabled) {
    if (!enabled || !url) {
      activeRenderSkyUrl = "";
      renderBackdropTex = null;
      renderBackdropUniforms.uMap.value = null;
      return;
    }
    if (url === activeRenderSkyUrl && renderBackdropTex) return;
    activeRenderSkyUrl = url;
    const cached = loadedRenderTex.get(url);
    if (cached) {
      renderBackdropTex = cached;
      renderBackdropUniforms.uMap.value = cached;
      if (cached.image?.width && cached.image?.height) {
        renderBackdropUniforms.uImgAspect.value = cached.image.width / cached.image.height;
      }
      return;
    }
    texLoader.load(url, tex => {
      if (disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      loadedRenderTex.set(url, tex);
      if (activeRenderSkyUrl === url) {
        renderBackdropTex = tex;
        renderBackdropUniforms.uMap.value = tex;
        if (tex.image?.width && tex.image?.height) {
          renderBackdropUniforms.uImgAspect.value = tex.image.width / tex.image.height;
        }
      }
    }, undefined, () => {});
  }

  const stageLightsGroup = new THREE.Group();
  const stageBeamsGroup = new THREE.Group();
  scene.add(stageLightsGroup, stageBeamsGroup);
  const loadedProfiles = new Map();
  const loadedEnvs = new Map();
  let activeProfileUrl = "";
  let activeEnvironmentUrl = "";
  let activeLightingProfile = null;
  let activeSunDir = null;
  let stageColorTransform = null;
  let stageColorTransformKey = "";
  const backdropScene = new THREE.Scene();
  const backdropCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const backdropMesh = new THREE.Mesh(renderBackdropQuad.geometry, renderBackdropQuad.material);
  backdropMesh.frustumCulled = false;
  backdropScene.add(backdropMesh);
  const shadowFocusCenter = new THREE.Vector3(0, 1.5, 0);
  let shadowFocusRadius = 60;

  // Blueprint ground plane + crisp dual grid + scanning pulse ring
  const groundGroup = new THREE.Group();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.ShadowMaterial({ opacity: 0.14 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.receiveShadow = true;
  groundGroup.add(shadowPlane);

  const gridMajor = new THREE.GridHelper(60, 20, "#a99bc9", "#d6cfe8");
  gridMajor.position.y = 0.008;
  groundGroup.add(gridMajor);

  const scanRingGeo = new THREE.RingGeometry(0.96, 1.0, 64);
  scanRingGeo.rotateX(-Math.PI / 2);
  const scanRingMat = new THREE.MeshBasicMaterial({ color: "#7c5cff", transparent: true, opacity: 0.28, side: THREE.DoubleSide });
  const scanRing = new THREE.Mesh(scanRingGeo, scanRingMat);
  scanRing.position.y = 0.02;
  groundGroup.add(scanRing);
  scene.add(groundGroup);

  const proxyRoot = new THREE.Group();
  const sceneGlbRoot = new THREE.Group();
  const demoRoot = new THREE.Group();
  scene.add(proxyRoot, sceneGlbRoot, demoRoot);

  const frustum = buildCameraFrustumMesh();
  scene.add(frustum);

  // Selection highlight reticle (glowing 3D wireframe box + pulsing ground beacon ring)
  const focusOverlay = new THREE.Group();
  const reticleGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const reticleMat = new THREE.LineBasicMaterial({ color: "#6d4aff", transparent: true, opacity: 0.92, depthTest: false });
  const reticleBox = new THREE.LineSegments(reticleGeo, reticleMat);
  reticleBox.renderOrder = 20;
  const beaconGeo = new THREE.RingGeometry(0.86, 1.0, 48);
  beaconGeo.rotateX(-Math.PI / 2);
  const beaconMat = new THREE.MeshBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const beaconRing = new THREE.Mesh(beaconGeo, beaconMat);
  beaconRing.renderOrder = 19;
  focusOverlay.add(reticleBox, beaconRing);
  focusOverlay.visible = false;
  scene.add(focusOverlay);

  const nodeEntries = new Map();
  const loadedModelUrls = new Map();
  const glbNodeAnim = new Map(); // nodeId -> { pivot, signature, rise, delay, role, meshes }
  const prevGlbSignatures = new Map();
  let activeSceneGlbKey = "";
  let sceneGlbNodeIds = new Set();
  let lastNodeMetaById = new Map();
  let hoverNodeIds = new Set();
  let focusNodeIds = new Set();
  let focusTargetBox = null;
  let lastFrameTime = performance.now();
  let elapsed = 0;
  let paused = false;
  let disposed = false;
  let userInteracted = false;
  let viewMode = "orbit";
  let currentPrimaryCamera = null;
  let currentPrimaryCameraName = "";
  let glbPrimaryCamera = null; // { name, pos, forward, fov } extracted directly from exported GLB camera
  let sceneCenter = new THREE.Vector3(0, 1.5, 0);
  let sceneRadius = 12;
  let desiredCameraPos = null;
  let desiredTarget = null;
  let desiredFov = 40;
  let demoKey = "";
  let demoParts = new Map();

  controls.addEventListener("start", () => {
    userInteracted = true;
    desiredCameraPos = null;
    desiredTarget = null;
  });

  // Reverse picking: short primary-button click (not drag/orbit/right-click) selects its Scene Graph node
  const raycaster = new THREE.Raycaster();
  let pointerDown = null;
  display.domElement.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) {
      pointerDown = null;
      return;
    }
    pointerDown = { x: event.clientX, y: event.clientY, t: performance.now(), maxDist: 0, id: event.pointerId };
  });
  display.domElement.addEventListener("pointermove", event => {
    if (!pointerDown || event.pointerId !== pointerDown.id) return;
    const d = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    if (d > pointerDown.maxDist) pointerDown.maxDist = d;
  });
  display.domElement.addEventListener("pointercancel", () => { pointerDown = null; });
  display.domElement.addEventListener("pointerup", event => {
    if (!onPickNode || !pointerDown || event.pointerId !== pointerDown.id) return;
    const dist = Math.max(pointerDown.maxDist, Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y));
    const elapsedMs = performance.now() - pointerDown.t;
    pointerDown = null;
    if (dist > 6 || elapsedMs > 320 || event.button !== 0) return;
    const rect = display.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    const targets = [
      ...(sceneGlbRoot.visible ? sceneGlbRoot.children : []),
      ...(proxyRoot.visible ? proxyRoot.children : []),
    ];
    const hits = raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      let cur = hit.object;
      while (cur) {
        const nid = cur.userData?.__liveNodeId || cur.userData?.scene_node_id;
        if (nid && nid !== "__scene_untagged__") {
          onPickNode(nid);
          return;
        }
        cur = cur.parent;
      }
    }
  });

  function resize() {
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    display.setSize(width, height, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function clearGroup(group) {
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
      release(child);
    }
  }

  function heuristicBounds(node, index, total) {
    if (node.sceneRole === "terrain") {
      return { cx: 0, baseY: 0, cz: 0, dx: 22, dy: 0.36, dz: 18 };
    }
    if (node.sceneRole === "background_envelope") {
      return { cx: 0, baseY: 0, cz: -12, dx: 24, dy: 5.5, dz: 4.5 };
    }
    const hint = node.refHint;
    if (hint?.box?.length === 4) {
      const [l, t, r, b] = hint.box;
      const bw = Math.max(0.05, r - l);
      const bh = Math.max(0.05, b - t);
      const zMap = { foreground: 5.2, midground: -0.5, background: -7.5 };
      const cz = zMap[hint.layer] ?? -0.5;
      const cx = ((l + r) / 2 - 0.5) * 16;
      const dx = Math.max(1.0, bw * 13);
      const dy = Math.max(0.9, bh * 9.5);
      const dz = Math.max(1.0, dx * 0.72);
      return { cx, baseY: 0, cz, dx, dy, dz };
    }
    const angle = (index / Math.max(1, total)) * Math.PI * 1.4 - Math.PI * 0.7;
    const dist = 4.5 + (index % 3) * 2.2;
    return {
      cx: Math.sin(angle) * dist,
      baseY: 0,
      cz: -Math.cos(angle) * dist,
      dx: 2.0,
      dy: 2.2 + (index % 3) * 0.9,
      dz: 2.0,
    };
  }

  function makeNodeMaterials(stageState, role) {
    if (stageState === "planned") {
      return {
        body: new THREE.MeshStandardMaterial({
          color: role === "terrain" ? "#dcd7ec" : "#c7b8f3",
          roughness: 0.9, transparent: true, opacity: 0.24, depthWrite: false,
        }),
        edge: new THREE.LineBasicMaterial({ color: "#7f63d6", transparent: true, opacity: 0.65 }),
      };
    }
    if (stageState === "building") {
      return {
        body: new THREE.MeshStandardMaterial({
          color: "#a78bfa", emissive: "#5b21b6", emissiveIntensity: 0.32,
          roughness: 0.55, transparent: true, opacity: 0.52,
        }),
        edge: new THREE.LineBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.95 }),
      };
    }
    if (stageState === "massing") {
      return {
        body: new THREE.MeshStandardMaterial({
          color: role === "terrain" ? "#e1ddec" : "#f5f3fa",
          roughness: 0.88, flatShading: true,
        }),
        edge: new THREE.LineBasicMaterial({ color: role === "terrain" ? "#aba1c4" : "#6b5f8c", transparent: true, opacity: 0.52 }),
      };
    }
    // built / generated architectural clay
    return {
      body: new THREE.MeshStandardMaterial({
        color: role === "terrain" ? "#d9d4e7" : "#faf8ff",
        roughness: 0.78, flatShading: false,
      }),
      edge: new THREE.LineBasicMaterial({ color: "#4e4370", transparent: true, opacity: 0.34 }),
    };
  }

  function rebuildEntryProxy(entry, node, target) {
    clearGroup(entry.proxyHolder);
    entry.unitBox = null;
    const { body, edge } = makeNodeMaterials(node.stageState, node.sceneRole);
    entry.bodyMat = body;
    entry.edgeMat = edge;
    if (node.sceneRole === "background_envelope") {
      entry.proxyHolder.add(buildHorizonRingMassing(target.dx, target.dy, target.dz));
    } else if (node.sceneRole === "terrain" && (target.dx > 40 || target.dz > 40)) {
      entry.proxyHolder.add(buildTerrainPlinthMassing(target.dx, target.dy, target.dz, node.stageState));
    } else if (Array.isArray(node.parts) && node.parts.length > 1 && node.bounds) {
      for (const part of node.parts) {
        const pCenter = blenderToThree(part.center);
        const pDims = blenderDimsToThree(part.dimensions);
        const box = buildBoxMassing(pDims.x, pDims.y, pDims.z, body, edge);
        box.position.set(
          pCenter.x - target.cx,
          Math.max(0, pCenter.y - pDims.y / 2 - target.baseY),
          pCenter.z - target.cz,
        );
        entry.proxyHolder.add(box);
      }
    } else {
      const box = buildBoxMassing(1, 1, 1, body, edge);
      box.scale.set(target.dx, target.dy, target.dz);
      entry.proxyHolder.add(box);
      entry.unitBox = box;
    }
    // Active building scan plane
    const scanSpanX = Math.min(80, Math.max(1.2, target.dx * 1.18));
    const scanSpanZ = Math.min(80, Math.max(1.2, target.dz * 1.18));
    const scanGeo = new THREE.PlaneGeometry(scanSpanX, scanSpanZ);
    scanGeo.rotateX(-Math.PI / 2);
    const scanMat = new THREE.MeshBasicMaterial({
      color: "#38bdf8", transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false,
    });
    const scanPlane = new THREE.Mesh(scanGeo, scanMat);
    scanPlane.visible = node.stageState === "building";
    entry.scanPlane = scanPlane;
    entry.proxyHolder.add(scanPlane);
  }

  function loadNodeGlb(entry, url, targetDims) {
    if (!url || entry.loadedModelUrl === url || entry.loadingModelUrl === url) return;
    entry.loadingModelUrl = url;
    const cached = loadedModelUrls.get(url);
    const promise = cached ?? loadModel(url).then(gltf => gltf.scene);
    loadedModelUrls.set(url, promise);
    promise.then(sourceScene => {
      if (disposed || entry.loadingModelUrl !== url) return;
      entry.loadedModelUrl = url;
      clearGroup(entry.modelHolder);
      const clone = sourceScene.clone(true);
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxSrc = Math.max(size.x, size.y, size.z, 1e-4);
        const maxDst = Math.max(targetDims.dx, targetDims.dy, targetDims.dz, 0.4);
        const s = maxDst / maxSrc;
        clone.scale.setScalar(s);
        clone.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      }
      clone.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      entry.modelHolder.add(clone);
      entry.modelHolder.visible = true;
      entry.proxyHolder.visible = false;
      entry.modelLoadedForGlbKey = activeSceneGlbKey;
      // If full sceneGlb currently holds an older layout/geometry mesh for this node, hide it so the fresh model replaces it!
      const glbEntry = glbNodeAnim.get(entry.id);
      if (glbEntry) glbEntry.pivot.visible = false;
      entry.group.visible = true;
      // Trigger fresh rise-up pop when real 3D model swaps in!
      entry.rise = 0.04;
      entry.flash = 1.0;
    }).catch(() => {
      entry.loadingModelUrl = undefined;
    });
  }

  function extractGlbPrimaryCamera(gltf, preferredName = "") {
    const cams = [];
    if (Array.isArray(gltf?.cameras)) cams.push(...gltf.cameras);
    gltf?.scene?.traverse(o => {
      if (o?.isCamera && !cams.includes(o)) cams.push(o);
    });
    if (!cams.length) return null;
    const norm = s => String(s || "").trim().replace(/\.\d+$/, "").toLowerCase();
    const namesOf = cam => [cam.name, cam.parent?.name].filter(Boolean);
    const pref = norm(preferredName);
    const pick =
      (pref && cams.find(c => namesOf(c).some(n => norm(n) === pref))) ||
      cams.find(c => namesOf(c).some(n => /^reference[\s_-]*camera[\s_-]*1$/.test(norm(n)))) ||
      cams.find(c => namesOf(c).some(n => /^camera$/.test(norm(n)))) ||
      cams[0];
    if (!pick) return null;
    pick.updateMatrixWorld(true);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    pick.matrixWorld.decompose(pos, quat, scale);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
    const fov = pick.isPerspectiveCamera && Number.isFinite(pick.fov) ? Math.max(12, Math.min(110, pick.fov)) : 40;
    return { name: pick.parent?.name || pick.name || "Camera", pos, forward, fov };
  }

  function loadFullSceneGlb(sceneGlb) {
    const key = sceneGlb?.url ? `${sceneGlb.url}:${sceneGlb.phase ?? ""}:${sceneGlb.iteration ?? 0}` : "";
    if (!key) {
      if (activeSceneGlbKey || sceneGlbRoot.children.length) {
        activeSceneGlbKey = "";
        glbPrimaryCamera = null;
        clearGroup(sceneGlbRoot);
        glbNodeAnim.clear();
        sceneGlbNodeIds = new Set();
        for (const entry of nodeEntries.values()) {
          entry.group.visible = true;
        }
        reframeBounds();
        applySelectionVisuals(false);
      }
      return;
    }
    if (key === activeSceneGlbKey) return;
    activeSceneGlbKey = key;
    loadModel(sceneGlb.url).then(gltf => {
      if (disposed || activeSceneGlbKey !== key) return;
      clearGroup(sceneGlbRoot);
      glbNodeAnim.clear();
      const root = gltf.scene;
      root.updateMatrixWorld(true);
      glbPrimaryCamera = extractGlbPrimaryCamera(gltf, currentPrimaryCameraName);
      const indexed = indexMeshes(root);
      sceneGlbNodeIds = new Set(indexed.keys());

      // Group meshes by leaf-most scene_node_id into base-anchored animated pivots
      // so terrain rises first, then buildings, then props — and later geometry edits
      // only animate nodes whose meshes were newly generated or replaced!
      const ownerOfMesh = new Map();
      for (const [nodeId, meshes] of indexed) {
        const meta = lastNodeMetaById.get(nodeId);
        const depth = meta?.parentId ? 2 : 1;
        for (const m of meshes) {
          const prev = ownerOfMesh.get(m);
          if (!prev || depth > prev.depth) ownerOfMesh.set(m, { nodeId, depth });
        }
      }
      const grouped = new Map();
      root.traverse(o => {
        if (!o.isMesh || !o.visible) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const owner = ownerOfMesh.get(o)?.nodeId ?? "__scene_untagged__";
        const list = grouped.get(owner) ?? [];
        list.push(o);
        grouped.set(owner, list);
      });

      const isFirstGlb = prevGlbSignatures.size === 0;
      const orderedIds = [...grouped.keys()].sort((a, b) => {
        const ra = roleOrder(lastNodeMetaById.get(a)?.sceneRole ?? "subject");
        const rb = roleOrder(lastNodeMetaById.get(b)?.sceneRole ?? "subject");
        return ra - rb;
      });

      let subjectIdx = 0;
      let propIdx = 0;
      for (const nodeId of orderedIds) {
        const meshes = grouped.get(nodeId) ?? [];
        if (!meshes.length) continue;
        const box = new THREE.Box3();
        let verts = 0;
        for (const m of meshes) {
          box.expandByObject(m);
          verts += m.geometry?.attributes?.position?.count ?? 0;
        }
        const size = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());
        const minY = box.isEmpty() ? 0 : box.min.y;
        const sig = `${meshes.length}:${verts}:${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)}`;
        const changed = isFirstGlb || prevGlbSignatures.get(nodeId) !== sig;
        prevGlbSignatures.set(nodeId, sig);

        const pivot = new THREE.Group();
        pivot.position.set(0, minY, 0);
        pivot.userData.__liveNodeId = nodeId;
        const clonedMeshes = [];
        for (const m of meshes) {
          const copy = m.clone(false);
          // Clone materials per node so selecting/highlighting one node never bleeds onto shared-material siblings
          const maxAniso = Math.min(8, display.capabilities?.getMaxAnisotropy?.() ?? 1);
          const cloneMat = mat => {
            if (!mat || typeof mat.clone !== "function") return mat;
            const c = mat.clone();
            for (const mapKey of ["map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap"]) {
              const tex = c[mapKey];
              if (tex && tex.isTexture) {
                tex.anisotropy = Math.max(tex.anisotropy ?? 1, maxAniso);
                tex.needsUpdate = true;
              }
            }
            c.userData = {
              ...(c.userData ?? {}),
              __origEmissive: c.emissive ? c.emissive.clone() : null,
              __origEmissiveIntensity: c.emissiveIntensity ?? 0,
              __origOpacity: c.opacity ?? 1,
              __origTransparent: Boolean(c.transparent),
            };
            return c;
          };
          copy.material = Array.isArray(m.material) ? m.material.map(cloneMat) : cloneMat(m.material);
          copy.userData = { ...(m.userData ?? {}), __liveNodeId: nodeId };
          const worldMat = m.matrixWorld.clone();
          const shift = new THREE.Matrix4().makeTranslation(0, -minY, 0);
          copy.matrix.copy(shift.multiply(worldMat));
          copy.matrixAutoUpdate = false;
          copy.castShadow = true;
          copy.receiveShadow = true;
          pivot.add(copy);
          clonedMeshes.push(copy);
        }

        const role = lastNodeMetaById.get(nodeId)?.sceneRole ?? "subject";
        let delay = 0;
        if (isFirstGlb) {
          if (role === "terrain") delay = 0.0;
          else if (role === "background_envelope") delay = 0.35;
          else if (role === "subject") delay = 0.55 + (subjectIdx++) * 0.14;
          else delay = 1.0 + (propIdx++) * 0.07;
        } else if (changed) {
          delay = 0.05;
        }
        const initialRise = changed ? 0.02 : 1.0;
        pivot.scale.set(1, Math.max(0.015, initialRise), 1);
        sceneGlbRoot.add(pivot);
        glbNodeAnim.set(nodeId, { pivot, signature: sig, rise: initialRise, delay, role, meshes: clonedMeshes });
      }
      release(root);

      // Once a real Blender scene GLB is loaded, hide all proxy boxes except actively-building nodes
      // or nodes displaying a fresher standalone provider GLB so stray bounding boxes never cover the real scene.
      for (const [id, entry] of nodeEntries) {
        const hasStandaloneGlb = Boolean(entry.loadedModelUrl && (sceneGlb.phase === "layout" || entry.modelLoadedForGlbKey === key));
        if (entry.stageState !== "building" && !hasStandaloneGlb) {
          entry.group.visible = false;
        } else if (hasStandaloneGlb && glbNodeAnim.has(id)) {
          glbNodeAnim.get(id).pivot.visible = false;
        }
      }
      reframeBounds(viewMode === "camera" && Boolean(glbPrimaryCamera));
      applySelectionVisuals(false);
    }).catch(() => {
      activeSceneGlbKey = "";
    });
  }

  function clearStageProfileLights() {
    while (stageLightsGroup.children.length) {
      const ch = stageLightsGroup.children.pop();
      if (ch.target && ch.target.parent === stageLightsGroup) stageLightsGroup.remove(ch.target);
      if (typeof ch.dispose === "function") ch.dispose();
    }
    clearGroup(stageBeamsGroup);
    activeSunDir = null;
    skyDome.visible = false;
    scene.environment = null;
    if (stageColorTransform) {
      stageColorTransform.dispose();
      stageColorTransform = null;
      stageColorTransformKey = "";
    }
  }

  function applyEnvironmentTexture(tex, profile) {
    if (!tex) {
      scene.environment = null;
      return;
    }
    scene.environment = tex;
    const wStrength = Number.isFinite(profile?.world?.strength) ? profile.world.strength : 1.0;
    // Physical 1:1 world strength matching deliveryLighting() and Blender Cycles diffuse sky irradiance.
    scene.environmentIntensity = Math.max(0.25, Math.min(2.5, wStrength));
    scene.environmentRotation.y = profile?.world?.environmentRotationY ?? 0;
  }

  function loadEnvironmentIbl(envUrl, profile, phase) {
    const isLitPhase = ["lighting_base", "lighting", "appearance", "final"].includes(phase);
    if (!isLitPhase || !envUrl || !profile?.world?.environmentUri) {
      activeEnvironmentUrl = "";
      scene.environment = null;
      return;
    }
    activeEnvironmentUrl = envUrl;
    const cached = loadedEnvs.get(envUrl);
    if (cached) {
      applyEnvironmentTexture(cached, profile);
      return;
    }
    import("three/addons/loaders/EXRLoader.js")
      .then(({ EXRLoader }) => new EXRLoader().loadAsync(envUrl))
      .then(rawTex => {
        if (disposed || !rawTex) {
          rawTex?.dispose?.();
          return;
        }
        rawTex.colorSpace = THREE.LinearSRGBColorSpace;
        rawTex.mapping = THREE.EquirectangularReflectionMapping;
        let envTex = rawTex;
        try {
          const pmrem = new THREE.PMREMGenerator(display);
          pmrem.compileEquirectangularShader();
          const rt = pmrem.fromEquirectangular(rawTex);
          pmrem.dispose();
          rawTex.dispose();
          envTex = rt.texture;
        } catch {}
        loadedEnvs.set(envUrl, envTex);
        if (activeEnvironmentUrl === envUrl && activeLightingProfile) {
          applyEnvironmentTexture(envTex, activeLightingProfile);
          // Disable synthetic hemisphere fill once real Cycles EXR IBL is active.
          hemi.intensity = 0.0;
          rimLight.intensity = 0.0;
        }
      })
      .catch(() => {});
  }

  function applyLightingProfile(profile, phase, envUrl = "") {
    clearStageProfileLights();
    const isLitPhase = ["lighting_base", "lighting", "appearance", "final"].includes(phase);
    if (!profile || !isLitPhase) {
      display.toneMapping = THREE.ACESFilmicToneMapping;
      display.toneMappingExposure = 1.15;
      return;
    }
    const useAgX = profile.colorManagement?.viewTransform === "AgX" && THREE.AgXToneMapping !== undefined;
    const lutUri = profile.colorManagement?.displayLut?.uri || "";
    const canUseLut = Boolean(lutUri && display.extensions.has("EXT_color_buffer_float"));
    if (canUseLut) {
      if (stageColorTransformKey !== lutUri) {
        const nextKey = lutUri;
        stageColorTransformKey = nextKey;
        const msaaSamples = display.capabilities?.isWebGL2 ? 4 : 0;
        deliveryColorTransform(profile, { transparent: true, samples: msaaSamples }).then(ct => {
          if (disposed || stageColorTransformKey !== nextKey) {
            ct?.dispose();
            return;
          }
          if (stageColorTransform) stageColorTransform.dispose();
          stageColorTransform = ct || null;
          if (stageColorTransform) {
            display.toneMapping = THREE.NoToneMapping;
          }
        }).catch(() => {});
      }
      display.toneMapping = stageColorTransform ? THREE.NoToneMapping : (useAgX ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping);
    } else {
      if (stageColorTransform) {
        stageColorTransform.dispose();
        stageColorTransform = null;
        stageColorTransformKey = "";
      }
      display.toneMapping = useAgX ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    }
    const worldCol = Array.isArray(profile.world?.color) && profile.world.color.length >= 3
      ? new THREE.Color().setRGB(
        Math.max(0.02, profile.world.color[0]),
        Math.max(0.02, profile.world.color[1]),
        Math.max(0.02, profile.world.color[2]),
        THREE.LinearSRGBColorSpace,
      )
      : new THREE.Color("#6fb8f5");
    const horizonCol = worldCol.clone().lerp(new THREE.Color("#eef6fc"), 0.52);
    const zenithCol = worldCol.clone().multiplyScalar(0.84);
    skyUniforms.uZenith.value.copy(zenithCol);
    skyUniforms.uHorizon.value.copy(horizonCol);
    skyUniforms.uCloudStrength.value = 0.52;
    skyDome.visible = true;
    scene.background.copy(horizonCol);
    scene.fog.color.copy(horizonCol);
    // Avoid artificial milky haze washing out midground shadows when Blender has no world volume fog.
    const hasSceneFog = Boolean(profile.world?.hasVolume || profile.vfx?.volumes?.length);
    scene.userData.__fogNearMul = hasSceneFog ? 4.6 : 10000;
    scene.userData.__fogFarMul = hasSceneFog ? 22.0 : 20000;

    const worldStrength = Number.isFinite(profile.world?.strength) ? Math.max(0.25, Math.min(2.5, profile.world.strength)) : 0.85;
    hemi.color.copy(worldCol).lerp(new THREE.Color("#ffffff"), 0.30);
    hemi.groundColor.set("#4c5c36");
    const hasEnvIbl = Boolean(envUrl && profile.world?.environmentUri);
    hemi.intensity = hasEnvIbl ? 0.0 : (worldStrength * 1.1);
    if (hasEnvIbl) loadEnvironmentIbl(envUrl, profile, phase);

    const lights = (Array.isArray(profile.lights) ? profile.lights : []).filter(l => Number(l?.energy ?? 0) > 1e-4);
    const suns = lights.filter(l => l?.type === "SUN" && Array.isArray(l.worldMatrix) && l.worldMatrix.length === 16)
      .sort((a, b) => (Number(b.energy) || 0) - (Number(a.energy) || 0));
    const sunSpec = suns[0] ?? null;
    if (sunSpec) {
      const m = new THREE.Matrix4().fromArray(sunSpec.worldMatrix);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      m.decompose(pos, quat, scl);
      // In Blender/Three.js, a SUN light shines along -Z, so +Z points toward the sun.
      const toSun = new THREE.Vector3(0, 0, 1).applyQuaternion(quat).normalize();
      if (toSun.y < 0.08) toSun.y = 0.12;
      activeSunDir = toSun.normalize();
      skyUniforms.uSunDir.value.copy(activeSunDir);
      const sunCol = Array.isArray(sunSpec.color) && sunSpec.color.length >= 3
        ? new THREE.Color().setRGB(sunSpec.color[0], sunSpec.color[1], sunSpec.color[2], THREE.LinearSRGBColorSpace)
        : new THREE.Color("#ffe0a8");
      keyLight.color.copy(sunCol);
      skyUniforms.uSunColor.value.copy(sunCol);
      // Three.js physical units: Blender SUN energy maps 1:1 to DirectionalLight.intensity (same as deliveryLighting).
      const energy = Number.isFinite(sunSpec.energy) ? Math.max(0, sunSpec.energy) : 6.0;
      keyLight.intensity = Math.max(0.5, Math.min(40.0, energy));
      // Restore secondary/bounce SUN lights at their true physical energy.
      for (const fillSpec of suns.slice(1, 3)) {
        const fm = new THREE.Matrix4().fromArray(fillSpec.worldMatrix);
        const fpos = new THREE.Vector3();
        const fquat = new THREE.Quaternion();
        const fscl = new THREE.Vector3();
        fm.decompose(fpos, fquat, fscl);
        const toFill = new THREE.Vector3(0, 0, 1).applyQuaternion(fquat).normalize();
        const fcol = Array.isArray(fillSpec.color) && fillSpec.color.length >= 3
          ? new THREE.Color().setRGB(fillSpec.color[0], fillSpec.color[1], fillSpec.color[2], THREE.LinearSRGBColorSpace)
          : new THREE.Color("#b5d6ff");
        const fEnergy = Number.isFinite(fillSpec.energy) ? Math.max(0, fillSpec.energy) : 0.8;
        const fillLight = new THREE.DirectionalLight(fcol, Math.max(0.05, Math.min(12.0, fEnergy)));
        fillLight.position.copy(shadowFocusCenter).addScaledVector(toFill, Math.max(80, shadowFocusRadius * 2.4));
        fillLight.target.position.copy(shadowFocusCenter);
        fillLight.castShadow = false;
        stageLightsGroup.add(fillLight, fillLight.target);
      }
    } else {
      keyLight.color.set("#ffe0a8");
      keyLight.intensity = 4.0;
      skyUniforms.uSunColor.value.set("#ffe7b0");
    }
    rimLight.color.copy(worldCol).lerp(new THREE.Color("#ffffff"), 0.25);
    rimLight.intensity = hasEnvIbl ? 0.0 : 0.25;

    // Add only ACTIVE dappled sunlight SpotLights & soft translucent volumetric god-ray shafts
    const spots = lights.filter(l => l?.type === "SPOT" && Array.isArray(l.worldMatrix) && l.worldMatrix.length === 16).slice(0, 6);
    for (const sp of spots) {
      const m = new THREE.Matrix4().fromArray(sp.worldMatrix);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      m.decompose(pos, quat, scl);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
      const col = Array.isArray(sp.color) && sp.color.length >= 3
        ? new THREE.Color().setRGB(sp.color[0], sp.color[1], sp.color[2], THREE.LinearSRGBColorSpace)
        : new THREE.Color("#fff3b0");
      const energy = Number.isFinite(sp.energy) ? Math.max(10, sp.energy) : 10000;
      const angle = Number.isFinite(sp.spotSize) ? Math.max(0.08, Math.min(Math.PI * 0.45, sp.spotSize * 0.5)) : 0.35;
      const penumbra = Number.isFinite(sp.spotBlend) ? Math.max(0.15, Math.min(1.0, sp.spotBlend)) : 0.85;
      const spot = new THREE.SpotLight(col, Math.min(52, Math.max(10, Math.sqrt(energy) * 0.03)), 280, angle, penumbra, 1.0);
      spot.position.copy(pos);
      spot.target.position.copy(pos).addScaledVector(dir, 90);
      spot.castShadow = false;
      stageLightsGroup.add(spot, spot.target);

      // Soft translucent volumetric sunbeam shaft for downward-aimed elevated spotlights
      if (pos.y > 14 && dir.y < -0.25 && angle < 0.72) {
        const shaftLen = Math.min(260, Math.max(110, pos.y / Math.max(0.25, -dir.y) * 1.45));
        const topR = Math.max(2.6, shaftLen * Math.tan(angle) * 0.12);
        const botR = Math.min(42, Math.max(9, shaftLen * Math.tan(angle) * 0.42));
        const geo = new THREE.CylinderGeometry(topR, botR, shaftLen, 20, 1, true);
        geo.translate(0, -shaftLen * 0.5, 0);
        const beamMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          side: THREE.DoubleSide,
          blending: THREE.NormalBlending,
          fog: false,
          uniforms: {
            uColor: { value: col.clone().lerp(new THREE.Color("#fff5d6"), 0.65) },
            uOpacity: { value: Math.min(0.28, Math.max(0.14, 0.12 + Math.log10(energy) * 0.022)) },
          },
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vViewPos = -mv.xyz;
              vNormalView = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec2 vUv;
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            void main() {
              float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.25);
              float fadeTop = smoothstep(1.0, 0.86, vUv.y);
              float fadeBot = smoothstep(0.0, 0.45, vUv.y);
              float a = edge * fadeTop * fadeBot * uOpacity;
              gl_FragColor = vec4(uColor, a);
            }
          `,
        });
        const shaft = new THREE.Mesh(geo, beamMat);
        // Start well above the spotlight origin so rays pour diagonally from above the top frame
        shaft.position.copy(pos).addScaledVector(dir, -65);
        shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
        shaft.renderOrder = 8;
        stageBeamsGroup.add(shaft);
      }
    }

    const exp = Number.isFinite(profile.colorManagement?.exposure) ? profile.colorManagement.exposure : 0;
    // Exact Blender EV exposure: 2^exposure (with slight ACES fallback compensation when AgX is unavailable).
    const baseExp = useAgX ? 1.0 : 0.85;
    display.toneMappingExposure = Math.max(0.45, Math.min(2.2, baseExp * Math.pow(2, Math.max(-2.0, Math.min(2.0, exp)))));
    scene.fog.near = Math.max(40, sceneRadius * (scene.userData.__fogNearMul ?? 4.6));
    scene.fog.far = Math.max(240, sceneRadius * (scene.userData.__fogFarMul ?? 22.0));
    positionKeyLight();
  }

  function loadLightingProfile(profileUrl, phase, envUrl = "") {
    const isLitPhase = ["lighting_base", "lighting", "appearance", "final"].includes(phase);
    if (!isLitPhase || !profileUrl) {
      if (activeProfileUrl || activeLightingProfile || activeEnvironmentUrl) {
        activeProfileUrl = "";
        activeEnvironmentUrl = "";
        activeLightingProfile = null;
        clearStageProfileLights();
      }
      return;
    }
    if (profileUrl === activeProfileUrl) {
      if (activeLightingProfile && (!skyDome.visible || (envUrl && envUrl !== activeEnvironmentUrl))) {
        applyLightingProfile(activeLightingProfile, phase, envUrl);
      }
      return;
    }
    activeProfileUrl = profileUrl;
    const cached = loadedProfiles.get(profileUrl);
    if (cached) {
      activeLightingProfile = cached;
      applyLightingProfile(cached, phase, envUrl);
      return;
    }
    fetch(profileUrl).then(res => (res.ok ? res.json() : null)).then(profile => {
      if (disposed || !profile) return;
      loadedProfiles.set(profileUrl, profile);
      if (activeProfileUrl === profileUrl) {
        activeLightingProfile = profile;
        applyLightingProfile(profile, phase, envUrl);
      }
    }).catch(() => {});
  }

  function positionKeyLight() {
    const focusR = Math.max(18, Math.min(135, shadowFocusRadius * 1.32));
    const shadowHalf = focusR;
    const sunDist = Math.max(60, focusR * 2.6);
    keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -shadowHalf;
    keyLight.shadow.camera.right = keyLight.shadow.camera.top = shadowHalf;
    keyLight.shadow.camera.near = Math.max(2.0, sunDist - focusR * 2.4);
    keyLight.shadow.camera.far = sunDist + focusR * 3.0;
    keyLight.shadow.bias = -0.0002;
    keyLight.shadow.normalBias = 0.04;
    keyLight.shadow.camera.updateProjectionMatrix();
    if (activeSunDir) {
      keyLight.position.copy(shadowFocusCenter).addScaledVector(activeSunDir, sunDist);
    } else {
      keyLight.position.set(shadowFocusCenter.x + focusR * 0.9, shadowFocusCenter.y + focusR * 1.4, shadowFocusCenter.z + focusR * 1.0);
    }
    keyLight.target.position.copy(shadowFocusCenter);
    keyLight.target.updateMatrixWorld();
  }

  function reframeBounds(forceCamera = false) {
    const heroBox = new THREE.Box3();
    const shadowBox = new THREE.Box3();
    const fallbackBox = new THREE.Box3();
    if (demoRoot.visible && demoRoot.children.length) {
      heroBox.setFromObject(demoRoot);
      shadowBox.copy(heroBox);
    } else {
      for (const [id, entry] of nodeEntries) {
        const meta = lastNodeMetaById.get(id);
        const { cx, baseY, cz, dx, dy, dz } = entry.target;
        const pMin = new THREE.Vector3(cx - dx / 2, baseY, cz - dz / 2);
        const pMax = new THREE.Vector3(cx + dx / 2, baseY + dy, cz + dz / 2);
        fallbackBox.expandByPoint(pMin);
        fallbackBox.expandByPoint(pMax);
        const isHugeEnvelope = meta?.sceneRole === "background_envelope" ||
          Math.max(dx, dz) > 220;
        if (!isHugeEnvelope) {
          heroBox.expandByPoint(pMin);
          heroBox.expandByPoint(pMax);
          shadowBox.expandByPoint(pMin);
          shadowBox.expandByPoint(pMax);
        }
      }
      if (heroBox.isEmpty() && sceneGlbRoot.children.length) {
        const tmpObjBox = new THREE.Box3();
        const tmpObjSize = new THREE.Vector3();
        for (const [id, anim] of glbNodeAnim) {
          const role = anim.role;
          tmpObjBox.setFromObject(anim.pivot);
          if (tmpObjBox.isEmpty()) continue;
          tmpObjBox.getSize(tmpObjSize);
          const maxSpan = Math.max(tmpObjSize.x, tmpObjSize.z);
          if (role !== "background_envelope") heroBox.union(tmpObjBox);
          if (role !== "background_envelope" && maxSpan <= 220) shadowBox.union(tmpObjBox);
          fallbackBox.union(tmpObjBox);
        }
      }
    }
    const box = heroBox.isEmpty() ? fallbackBox : heroBox;
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    sceneCenter.copy(center);
    sceneRadius = Math.max(6, Math.min(260, size.length() * 0.55));
    const sBox = shadowBox.isEmpty() ? box : shadowBox;
    const sSize = sBox.getSize(new THREE.Vector3());
    shadowFocusCenter.copy(sBox.getCenter(new THREE.Vector3()));
    shadowFocusRadius = Math.max(16, Math.min(130, sSize.length() * 0.52));
    camera.far = Math.max(2400, sceneRadius * 28);
    camera.updateProjectionMatrix();
    const fogNearMul = scene.userData.__fogNearMul ?? 3.8;
    const fogFarMul = scene.userData.__fogFarMul ?? 16;
    scene.fog.near = Math.max(40, sceneRadius * fogNearMul);
    scene.fog.far = Math.max(240, sceneRadius * fogFarMul);

    const gridScale = Math.max(0.6, Math.min(10, sceneRadius / 14));
    gridMajor.scale.setScalar(gridScale);
    gridMajor.position.set(center.x, Math.min(0, box.min.y) + 0.008, center.z);
    shadowPlane.position.set(center.x, Math.min(0, box.min.y), center.z);
    scanRing.position.set(center.x, Math.min(0, box.min.y) + 0.02, center.z);
    positionKeyLight();

    if (forceCamera || !userInteracted) {
      applyViewTarget();
    }
  }

  function expandWithDescendants(ids) {
    const out = new Set();
    for (const id of ids ?? []) if (id) out.add(id);
    if (!out.size) return out;
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, meta] of lastNodeMetaById) {
        if (!out.has(id) && meta?.parentId && out.has(meta.parentId)) {
          out.add(id);
          changed = true;
        }
      }
    }
    return out;
  }

  function computeNodeSetBox(idSet) {
    const box = new THREE.Box3();
    if (!idSet?.size) return box;
    for (const id of idSet) {
      const glbAnim = glbNodeAnim.get(id);
      if (glbAnim?.pivot?.visible) {
        const prevScaleY = glbAnim.pivot.scale.y;
        glbAnim.pivot.scale.y = 1;
        glbAnim.pivot.updateMatrixWorld(true);
        box.expandByObject(glbAnim.pivot);
        glbAnim.pivot.scale.y = prevScaleY;
        glbAnim.pivot.updateMatrixWorld(true);
        continue;
      }
      const entry = nodeEntries.get(id);
      if (entry) {
        const { cx, baseY, cz, dx, dy, dz } = entry.target;
        box.expandByPoint(new THREE.Vector3(cx - dx / 2, baseY, cz - dz / 2));
        box.expandByPoint(new THREE.Vector3(cx + dx / 2, baseY + dy, cz + dz / 2));
      }
    }
    return box;
  }

  function applySelectionVisuals(frameCamera = false) {
    const expandedFocus = expandWithDescendants(focusNodeIds);
    const expandedHover = expandWithDescendants(hoverNodeIds);
    const hasFocus = expandedFocus.size > 0;
    const activeSet = hasFocus ? expandedFocus : expandedHover;
    const isFocusHighlight = hasFocus;

    for (const [nodeId, anim] of glbNodeAnim) {
      const isSelected = activeSet.has(nodeId);
      const isDimmed = hasFocus && !isSelected && anim.role !== "terrain";
      for (const mesh of anim.meshes ?? []) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat?.userData) continue;
          const origEmissive = mat.userData.__origEmissive;
          const origIntensity = mat.userData.__origEmissiveIntensity ?? 0;
          const origOpacity = mat.userData.__origOpacity ?? 1;
          const origTransparent = mat.userData.__origTransparent ?? false;
          if (isSelected) {
            if (mat.emissive) {
              mat.emissive.set(isFocusHighlight ? "#6d4aff" : "#22d3ee");
              mat.emissiveIntensity = isFocusHighlight ? 0.36 : 0.24;
            }
            mat.opacity = origOpacity;
            mat.transparent = origTransparent;
          } else if (isDimmed) {
            if (mat.emissive && origEmissive) {
              mat.emissive.copy(origEmissive);
              mat.emissiveIntensity = origIntensity;
            }
            mat.transparent = true;
            mat.opacity = Math.min(origOpacity, 0.42);
          } else {
            if (mat.emissive && origEmissive) {
              mat.emissive.copy(origEmissive);
              mat.emissiveIntensity = origIntensity;
            }
            mat.opacity = origOpacity;
            mat.transparent = origTransparent;
          }
          mat.needsUpdate = true;
        }
      }
    }

    for (const [nodeId, entry] of nodeEntries) {
      const isSelected = activeSet.has(nodeId);
      if (entry.bodyMat?.emissive) {
        if (isSelected) {
          entry.bodyMat.emissive.set(isFocusHighlight ? "#6d4aff" : "#22d3ee");
          entry.bodyMat.emissiveIntensity = isFocusHighlight ? 0.42 : 0.28;
        } else if (entry.stageState !== "building" && entry.flash <= 0) {
          entry.bodyMat.emissive.set("#000000");
          entry.bodyMat.emissiveIntensity = 0;
        }
      }
      if (entry.edgeMat) {
        entry.edgeMat.color.set(isSelected ? (isFocusHighlight ? "#6d4aff" : "#0ea5e9") : "#6b5f8c");
      }
    }

    const box = computeNodeSetBox(activeSet);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const pad = Math.max(0.18, size.length() * 0.03);
      reticleBox.scale.set(
        Math.max(0.3, size.x + pad),
        Math.max(0.3, size.y + pad),
        Math.max(0.3, size.z + pad),
      );
      reticleBox.position.copy(center);
      reticleMat.color.set(isFocusHighlight ? "#6d4aff" : "#0ea5e9");
      const ringRadius = Math.max(0.8, Math.hypot(size.x, size.z) * 0.58);
      beaconRing.scale.setScalar(ringRadius);
      beaconRing.position.set(center.x, box.min.y + 0.05, center.z);
      beaconMat.color.set(isFocusHighlight ? "#7c5cff" : "#38bdf8");
      focusOverlay.visible = true;
      focusTargetBox = hasFocus ? box : null;
    } else {
      focusOverlay.visible = false;
      focusTargetBox = null;
    }

    if (frameCamera) {
      userInteracted = false;
      applyViewTarget();
    }
  }

  function applyViewTarget() {
    if (focusTargetBox && !focusTargetBox.isEmpty()) {
      const center = focusTargetBox.getCenter(new THREE.Vector3());
      const size = focusTargetBox.getSize(new THREE.Vector3());
      const radius = Math.max(2.2, Math.min(180, size.length() * 0.58));
      const dir = currentPrimaryCamera
        ? currentPrimaryCamera.clone().sub(center)
        : new THREE.Vector3(0.68, 0, 0.74);
      dir.y = 0;
      if (dir.lengthSq() < 1e-3) dir.set(0.68, 0, 0.74);
      dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.22);
      const dist = radius * 2.5;
      // Offset camera target slightly to the right in camera space so the focused 3D object
      // frames cleanly in the open left-center area beside the right-hand Geometry card!
      const rightVec = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
      const targetOffset = rightVec.multiplyScalar(radius * 0.55);
      desiredTarget = center.clone().add(targetOffset);
      desiredCameraPos = desiredTarget.clone().add(new THREE.Vector3(
        dir.x * dist,
        Math.max(radius * 0.65, 2.2),
        dir.z * dist,
      ));
      return;
    }
    if (viewMode === "camera" && (glbPrimaryCamera || currentPrimaryCamera)) {
      controls.maxPolarAngle = Math.PI * 0.92;
      if (glbPrimaryCamera) {
        desiredCameraPos = glbPrimaryCamera.pos.clone();
        const lookDist = Math.max(12, Math.min(sceneRadius * 2.8, glbPrimaryCamera.pos.distanceTo(sceneCenter) || sceneRadius * 1.6));
        desiredTarget = glbPrimaryCamera.pos.clone().addScaledVector(glbPrimaryCamera.forward, lookDist);
        desiredFov = glbPrimaryCamera.fov;
      } else {
        desiredCameraPos = currentPrimaryCamera.clone();
        desiredTarget = sceneCenter.clone();
        desiredFov = 40;
      }
    } else if (currentPrimaryCamera || glbPrimaryCamera) {
      controls.maxPolarAngle = Math.PI * 0.49;
      desiredFov = 40;
      // Frame at an architectural 3/4 diorama angle on the SAME side as the primary camera
      const camAnchor = glbPrimaryCamera ? glbPrimaryCamera.pos : currentPrimaryCamera;
      const dir = camAnchor.clone().sub(sceneCenter);
      dir.y = 0;
      if (dir.lengthSq() < 1e-3) dir.set(0.65, 0, 0.75);
      dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.28);
      const dist = sceneRadius * 1.75;
      desiredCameraPos = new THREE.Vector3(
        sceneCenter.x + dir.x * dist,
        sceneCenter.y + Math.max(sceneRadius * 0.42, 4),
        sceneCenter.z + dir.z * dist,
      );
      desiredTarget = sceneCenter.clone();
    } else {
      controls.maxPolarAngle = Math.PI * 0.49;
      desiredFov = 40;
      const dist = sceneRadius * 1.8;
      desiredCameraPos = new THREE.Vector3(
        sceneCenter.x + dist * 0.72,
        sceneCenter.y + dist * 0.54,
        sceneCenter.z + dist * 0.82,
      );
      desiredTarget = sceneCenter.clone();
    }
  }

  function updateDemo(demoState) {
    proxyRoot.visible = false;
    sceneGlbRoot.visible = false;
    demoRoot.visible = true;
    const phase = demoState.phase || "planning";
    const builtSet = new Set(demoState.builtIds || []);
    const buildingSet = new Set(demoState.buildingIds || []);
    const isLit = ["lighting_base", "appearance", "final"].includes(phase);
    const isColored = ["materials_base", "lighting_base", "appearance", "final"].includes(phase);
    const nextKey = `${isColored ? "col" : "mono"}:${[...builtSet].sort().join(",")}:${[...buildingSet].sort().join(",")}:${phase}`;
    if (nextKey === demoKey) return;
    demoKey = nextKey;

    scene.background.set(isLit ? "#ddd3e8" : "#ece9f6");
    scene.fog.color.copy(scene.background);
    keyLight.color.set(isLit ? "#ffd9a8" : "#fffaf0");
    keyLight.intensity = isLit ? 2.55 : 1.85;
    hemi.intensity = isLit ? 1.35 : 1.55;

    const specs = [
      { id: "terrain", label: "山地地形", role: "terrain", pos: [0, 0, 0], dims: [22, 2.2, 16], delay: 0.0 },
      { id: "cabin", label: "木屋主体", role: "subject", pos: [0, 0.2, 0], dims: [4.2, 3.0, 3.4], delay: 0.16 },
      { id: "trees", label: "针叶林", role: "scatter_layer", pos: [0, 0.2, -1.5], dims: [15, 2.6, 10], delay: 0.30 },
    ];
    for (const spec of specs) {
      const isBuilt = builtSet.has(spec.id) || ["composition", "materials_base", "lighting_base", "appearance", "final"].includes(phase);
      const isBuilding = !isBuilt && buildingSet.has(spec.id);
      const modeTag = isBuilt ? (isColored ? "real-color" : "real-clay") : isBuilding ? "building" : "proxy";
      let entry = demoParts.get(spec.id);
      if (!entry) {
        const holder = new THREE.Group();
        demoRoot.add(holder);
        entry = { holder, modeTag: "", rise: 0.02, delay: spec.delay };
        demoParts.set(spec.id, entry);
      }
      if (entry.modeTag !== modeTag) {
        entry.modeTag = modeTag;
        clearGroup(entry.holder);
        if (isBuilt) {
          const mono = !isColored;
          if (spec.id === "terrain") terrain(entry.holder, mono);
          else if (spec.id === "cabin") cabin(entry.holder, mono);
          else if (spec.id === "trees") trees(entry.holder, mono, false);
          if (!isColored || entry.rise >= 0.99) entry.rise = 0.05;
        } else {
          const { body, edge } = makeNodeMaterials(isBuilding ? "building" : "massing", spec.role);
          const box = buildBoxMassing(spec.dims[0], spec.dims[1], spec.dims[2], body, edge);
          box.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
          entry.holder.add(box);
          if (isBuilding) {
            const scanGeo = new THREE.PlaneGeometry(spec.dims[0] * 1.15, spec.dims[2] * 1.15);
            scanGeo.rotateX(-Math.PI / 2);
            const scan = new THREE.Mesh(scanGeo, new THREE.MeshBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.38, side: THREE.DoubleSide }));
            scan.position.set(spec.pos[0], spec.pos[1] + spec.dims[1] * 0.5, spec.pos[2]);
            entry.scanPlane = scan;
            entry.scanH = spec.dims[1];
            entry.holder.add(scan);
          } else {
            entry.scanPlane = null;
          }
          entry.rise = 0.04;
        }
      }
    }
    currentPrimaryCamera = new THREE.Vector3(11.5, 6.2, 13.5);
    frustum.visible = true;
    frustum.position.copy(currentPrimaryCamera);
    frustum.lookAt(0, 1.4, 0);
    reframeBounds(!userInteracted);
  }

  function update(liveStage, demoState = null) {
    if (disposed) return;
    if (demoState) {
      updateDemo(demoState);
      return;
    }
    demoRoot.visible = false;
    proxyRoot.visible = true;
    sceneGlbRoot.visible = true;
    if (!liveStage) return;

    const nodes = [...(liveStage.nodes ?? [])].sort((a, b) => roleOrder(a.sceneRole) - roleOrder(b.sceneRole));
    lastNodeMetaById = new Map(nodes.map(n => [n.id, n]));
    const activeIds = new Set(nodes.map(n => n.id));
    for (const [id, entry] of nodeEntries) {
      if (!activeIds.has(id)) {
        proxyRoot.remove(entry.group);
        release(entry.group);
        nodeEntries.delete(id);
      }
    }

    nodes.forEach((node, index) => {
      let target;
      if (node.bounds?.center && node.bounds?.dimensions) {
        const c = blenderToThree(node.bounds.center);
        const d = blenderDimsToThree(node.bounds.dimensions);
        const baseY = Number.isFinite(node.bounds.minZ) ? Number(node.bounds.minZ) : c.y - d.y / 2;
        target = { cx: c.x, baseY, cz: c.z, dx: d.x, dy: d.y, dz: d.z };
      } else {
        target = heuristicBounds(node, index, nodes.length);
      }

      let entry = nodeEntries.get(node.id);
      const partsKey = `${node.stageState}:${node.parts?.length ?? 0}:${Boolean(node.bounds)}`;
      if (!entry) {
        const group = new THREE.Group();
        group.userData.__liveNodeId = node.id;
        const pivot = new THREE.Group();
        const proxyHolder = new THREE.Group();
        const modelHolder = new THREE.Group();
        pivot.add(proxyHolder, modelHolder);
        group.add(pivot);
        group.position.set(target.cx, target.baseY, target.cz);
        pivot.scale.set(1, 0.01, 1);
        proxyRoot.add(group);
        entry = {
          id: node.id,
          group,
          pivot,
          proxyHolder,
          modelHolder,
          target,
          current: { ...target },
          rise: 0.01,
          delay: Math.min(0.85, index * 0.07),
          flash: 0,
          stageState: node.stageState,
          partsKey: "",
        };
        nodeEntries.set(node.id, entry);
      }

      const prevState = entry.stageState;
      entry.stageState = node.stageState;
      entry.target = target;

      if (entry.partsKey !== partsKey) {
        entry.partsKey = partsKey;
        rebuildEntryProxy(entry, node, target);
        if (prevState !== node.stageState && (node.stageState === "massing" || node.stageState === "built" || node.stageState === "generated")) {
          entry.rise = Math.min(entry.rise, 0.14);
          entry.flash = 0.85;
        }
      }
      if (node.modelUrl) {
        if (entry.loadedModelUrl === node.modelUrl) {
          entry.modelHolder.visible = true;
          entry.proxyHolder.visible = false;
        } else {
          loadNodeGlb(entry, node.modelUrl, target);
        }
      } else if (entry.loadedModelUrl) {
        entry.modelHolder.visible = false;
        entry.proxyHolder.visible = true;
      }
      const hasRealSceneGlb = sceneGlbRoot.children.length > 0;
      const hasStandaloneGlb = Boolean(
        node.modelUrl && entry.loadedModelUrl &&
        (!liveStage.sceneGlb || liveStage.sceneGlb.phase === "layout" || entry.modelLoadedForGlbKey === activeSceneGlbKey),
      );
      const hiddenBySceneGlb = hasRealSceneGlb && node.stageState !== "building" && !hasStandaloneGlb;
      entry.group.visible = !hiddenBySceneGlb;
    });

    const prevCamKey = currentPrimaryCamera ? `${currentPrimaryCamera.x.toFixed(2)},${currentPrimaryCamera.y.toFixed(2)},${currentPrimaryCamera.z.toFixed(2)}` : "";
    currentPrimaryCameraName = liveStage.primaryCamera?.name || "";
    if (liveStage.primaryCamera?.location) {
      currentPrimaryCamera = blenderToThree(liveStage.primaryCamera.location);
      frustum.visible = viewMode !== "camera";
    } else {
      currentPrimaryCamera = null;
      frustum.visible = false;
    }
    const nextCamKey = currentPrimaryCamera ? `${currentPrimaryCamera.x.toFixed(2)},${currentPrimaryCamera.y.toFixed(2)},${currentPrimaryCamera.z.toFixed(2)}` : "";
    const cameraChanged = Boolean(nextCamKey && prevCamKey && nextCamKey !== prevCamKey);

    loadFullSceneGlb(liveStage.sceneGlb ?? null);

    const isLit = ["lighting_base", "lighting", "appearance", "final"].includes(liveStage.phase);
    const isMaterial = ["materials_base", "materials"].includes(liveStage.phase);
    isLitPhaseActive = isLit;
    loadRenderSkyBackdrop(liveStage.renderUrl || "", isLit);
    if (isLit) {
      if (!liveStage.profileUrl) {
        clearStageProfileLights();
        skyUniforms.uZenith.value.set("#5ea8e8");
        skyUniforms.uHorizon.value.set("#dceef9");
        skyUniforms.uSunColor.value.set("#ffe7b0");
        skyUniforms.uCloudStrength.value = 0.42;
        skyDome.visible = true;
        scene.background.set("#dceef9");
        scene.fog.color.set("#e3f0f9");
        scene.userData.__fogNearMul = 5.2;
        scene.userData.__fogFarMul = 24;
        hemi.color.set("#c7e4ff");
        hemi.groundColor.set("#5a6853");
        hemi.intensity = 0.95;
        keyLight.color.set("#ffe0a8");
        keyLight.intensity = 2.6;
        rimLight.color.set("#b5d6ff");
        rimLight.intensity = 0.4;
        display.toneMappingExposure = 1.15;
      } else {
        loadLightingProfile(liveStage.profileUrl, liveStage.phase, liveStage.environmentUrl || "");
      }
    } else if (isMaterial) {
      loadLightingProfile("", liveStage.phase, "");
      display.toneMappingExposure = 1.12;
      scene.background.set("#e9eef5");
      scene.fog.color.set("#edf1f7");
      scene.userData.__fogNearMul = 6.5;
      scene.userData.__fogFarMul = 28;
      hemi.color.set("#ffffff");
      hemi.groundColor.set("#9aa5b1");
      hemi.intensity = 1.65;
      keyLight.color.set("#ffffff");
      keyLight.intensity = 2.1;
      rimLight.color.set("#d0e0ff");
      rimLight.intensity = 0.55;
    } else {
      loadLightingProfile("", liveStage.phase);
      display.toneMappingExposure = 1.12;
      scene.background.set("#ece9f6");
      scene.fog.color.copy(scene.background);
      scene.userData.__fogNearMul = 3.8;
      scene.userData.__fogFarMul = 16;
      hemi.color.set("#f7f4ff");
      hemi.groundColor.set("#8e83ab");
      hemi.intensity = 1.55;
      keyLight.color.set("#fffaf0");
      keyLight.intensity = 1.85;
      rimLight.color.set("#b8cbff");
      rimLight.intensity = 0.65;
    }

    reframeBounds(cameraChanged && viewMode === "camera");
  }

  function animate(now) {
    if (disposed) return;
    requestAnimationFrame(animate);
    if (paused) {
      lastFrameTime = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    elapsed += dt;

    // Ground blueprint pulse ring
    const ringPhase = (elapsed * 0.42) % 1;
    const ringScale = 1 + ringPhase * Math.max(8, sceneRadius * 1.15);
    scanRing.scale.setScalar(ringScale);
    scanRingMat.opacity = (1 - ringPhase) * 0.22;

    const lerpAlpha = 1 - Math.exp(-7.5 * dt);

    // Animate real workflow nodes rising & tweening
    for (const entry of nodeEntries.values()) {
      if (entry.delay > 0) {
        entry.delay = Math.max(0, entry.delay - dt);
      } else if (entry.rise < 1) {
        entry.rise = Math.min(1, entry.rise + dt * 1.65);
      }
      const ease = 1 - Math.pow(1 - entry.rise, 3);
      entry.pivot.scale.y = Math.max(0.015, ease);

      entry.current.cx += (entry.target.cx - entry.current.cx) * lerpAlpha;
      entry.current.baseY += (entry.target.baseY - entry.current.baseY) * lerpAlpha;
      entry.current.cz += (entry.target.cz - entry.current.cz) * lerpAlpha;
      entry.current.dx += (entry.target.dx - entry.current.dx) * lerpAlpha;
      entry.current.dy += (entry.target.dy - entry.current.dy) * lerpAlpha;
      entry.current.dz += (entry.target.dz - entry.current.dz) * lerpAlpha;
      entry.group.position.set(entry.current.cx, entry.current.baseY, entry.current.cz);
      if (entry.unitBox) {
        entry.unitBox.scale.set(entry.current.dx, entry.current.dy, entry.current.dz);
      }
      if (entry.scanPlane && entry.scanPlane.visible) {
        const wave = 0.5 + 0.5 * Math.sin(elapsed * 4.2);
        entry.scanPlane.position.y = wave * entry.current.dy;
      }
      if (entry.flash > 0 && entry.bodyMat) {
        entry.flash = Math.max(0, entry.flash - dt * 1.8);
        entry.bodyMat.emissive?.set("#6d4aff");
        entry.bodyMat.emissiveIntensity = entry.flash * 0.35;
      }
    }

    // Animate per-node staggered rise & progressive replacement inside real scene GLB
    for (const anim of glbNodeAnim.values()) {
      if (anim.delay > 0) anim.delay = Math.max(0, anim.delay - dt);
      else if (anim.rise < 1) anim.rise = Math.min(1, anim.rise + dt * 1.45);
      const ease = 1 - Math.pow(1 - anim.rise, 3);
      anim.pivot.scale.y = Math.max(0.015, ease);
    }

    // Animate demo parts rising
    for (const entry of demoParts.values()) {
      if (entry.delay > 0) entry.delay = Math.max(0, entry.delay - dt);
      else if (entry.rise < 1) entry.rise = Math.min(1, entry.rise + dt * 1.45);
      const ease = 1 - Math.pow(1 - entry.rise, 3);
      entry.holder.scale.y = Math.max(0.015, ease);
      if (entry.scanPlane) {
        entry.scanPlane.position.y = 0.2 + (0.5 + 0.5 * Math.sin(elapsed * 4.5)) * (entry.scanH || 2);
      }
    }

    // Smoothly glide camera frustum marker
    if (frustum.visible && currentPrimaryCamera) {
      frustum.position.lerp(currentPrimaryCamera, lerpAlpha);
      frustum.lookAt(sceneCenter);
    }

    // Pulse selection reticle when highlighting/focusing a Scene Graph node
    if (focusOverlay.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);
      reticleMat.opacity = 0.62 + pulse * 0.34;
      beaconMat.opacity = 0.28 + pulse * 0.32;
    }

    // Smoothly glide camera view transition or gentle turntable
    if (Math.abs(camera.fov - desiredFov) > 0.05) {
      camera.fov += (desiredFov - camera.fov) * lerpAlpha;
      camera.updateProjectionMatrix();
    } else if (camera.fov !== desiredFov) {
      camera.fov = desiredFov;
      camera.updateProjectionMatrix();
    }
    if (desiredCameraPos && desiredTarget) {
      camera.position.lerp(desiredCameraPos, lerpAlpha);
      controls.target.lerp(desiredTarget, lerpAlpha);
      if (camera.position.distanceTo(desiredCameraPos) < 0.08 && controls.target.distanceTo(desiredTarget) < 0.08) {
        camera.position.copy(desiredCameraPos);
        controls.target.copy(desiredTarget);
        desiredCameraPos = null;
        desiredTarget = null;
      }
    } else if (!userInteracted && viewMode === "orbit") {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * (focusNodeIds.size ? 0.06 : 0.16));
      camera.position.copy(controls.target).add(offset);
    }

    if (skyDome.visible) {
      skyDome.position.copy(camera.position);
      skyUniforms.uTime.value = elapsed;
    }
    const wantRenderSky = Boolean(isLitPhaseActive && renderBackdropTex && viewMode === "camera" && !userInteracted && !focusTargetBox);
    const targetSkyOpacity = wantRenderSky ? 1.0 : 0.0;
    const curSkyOpacity = renderBackdropUniforms.uOpacity.value;
    if (Math.abs(targetSkyOpacity - curSkyOpacity) > 0.005) {
      renderBackdropUniforms.uOpacity.value += (targetSkyOpacity - curSkyOpacity) * Math.min(1, dt * 8);
    } else {
      renderBackdropUniforms.uOpacity.value = targetSkyOpacity;
    }
    renderBackdropUniforms.uVpAspect.value = camera.aspect || (16 / 9);
    renderBackdropQuad.visible = renderBackdropUniforms.uOpacity.value > 0.01 && Boolean(renderBackdropTex);
    // Avoid overlapping fake cylinder rays when the exact Cycles render sky is visible
    stageBeamsGroup.visible = isLitPhaseActive && renderBackdropUniforms.uOpacity.value < 0.85;
    controls.update();
    if (stageColorTransform && isLitPhaseActive) {
      display.toneMapping = THREE.NoToneMapping;
      const showCyclesBackdrop = renderBackdropQuad.visible && renderBackdropUniforms.uOpacity.value > 0.01;
      const prevBg = scene.background;
      const prevSkyVis = skyDome.visible;
      const prevQuadVis = renderBackdropQuad.visible;
      renderBackdropQuad.visible = false;
      if (showCyclesBackdrop) {
        scene.background = null;
        skyDome.visible = false;
      }
      stageColorTransform.render(display, scene, camera, {
        onBeforeComposite: showCyclesBackdrop ? () => {
          backdropMesh.visible = true;
          display.render(backdropScene, backdropCamera);
        } : null,
      });
      scene.background = prevBg;
      skyDome.visible = prevSkyVis;
      renderBackdropQuad.visible = prevQuadVis;
    } else {
      display.render(scene, camera);
    }
  }
  requestAnimationFrame(animate);

  return {
    update,
    setHoverNode(nodeIds) {
      const next = new Set(Array.isArray(nodeIds) ? nodeIds.filter(Boolean) : nodeIds ? [nodeIds] : []);
      if (next.size === hoverNodeIds.size && [...next].every(id => hoverNodeIds.has(id))) return;
      hoverNodeIds = next;
      applySelectionVisuals(false);
    },
    setFocusNode(nodeIds, { frame = true } = {}) {
      const next = new Set(Array.isArray(nodeIds) ? nodeIds.filter(Boolean) : nodeIds ? [nodeIds] : []);
      if (next.size === focusNodeIds.size && [...next].every(id => focusNodeIds.has(id))) return;
      focusNodeIds = next;
      applySelectionVisuals(frame);
    },
    setViewMode(mode) {
      viewMode = mode === "camera" ? "camera" : "orbit";
      frustum.visible = Boolean(currentPrimaryCamera) && viewMode !== "camera";
      userInteracted = false;
      applyViewTarget();
    },
    resetView() {
      userInteracted = false;
      applyViewTarget();
    },
    setPaused(nextPaused) {
      paused = Boolean(nextPaused);
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      controls.dispose();
      clearStageProfileLights();
      for (const tex of loadedRenderTex.values()) tex.dispose();
      loadedRenderTex.clear();
      renderBackdropQuad.geometry.dispose();
      renderBackdropQuad.material.dispose();
      skyDome.geometry.dispose();
      skyDome.material.dispose();
      clearGroup(proxyRoot);
      clearGroup(sceneGlbRoot);
      clearGroup(demoRoot);
      release(scene);
      display.dispose();
      display.forceContextLoss();
      display.domElement.remove();
    },
  };
}
