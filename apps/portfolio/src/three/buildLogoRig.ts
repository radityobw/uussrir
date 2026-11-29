import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface LogoRig {
  root: THREE.Group;
  emblem: THREE.Group;
  leftBookWing: THREE.Group;
  rightBookWing: THREE.Group;
  bookCenterFold: THREE.Group;
  letterU: THREE.Group;
  speechBubble: THREE.Group;
  dots: [THREE.Group, THREE.Group, THREE.Group];
  leafGroup: THREE.Group;
  sparkleGroup: THREE.Group;
  dotMaterials: THREE.MeshPhysicalMaterial[];
  goldMaterials: THREE.MeshPhysicalMaterial[];
  dispose: () => void;
}

const SPINE_PIVOT = new THREE.Vector3(0.215, 0, -0.022);
const LEAF_STEM_PIVOT = new THREE.Vector3(0.245, 0, -0.078);

function createPartMaterials() {
  const navy = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0D3B66'),
    metalness: 0.22,
    roughness: 0.25,
    clearcoat: 0.55,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.25,
  });

  const gold = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D4A53C'),
    metalness: 0.86,
    roughness: 0.21,
    clearcoat: 0.35,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.55,
    emissive: new THREE.Color('#4a3204'),
    emissiveIntensity: 0.08,
  });

  const goldRibbon = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E3B84F'),
    metalness: 0.88,
    roughness: 0.2,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rose = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D65A71'),
    metalness: 0.14,
    roughness: 0.28,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.15,
  });

  const sage = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#5F8F72'),
    metalness: 0.1,
    roughness: 0.3,
    clearcoat: 0.28,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.1,
  });

  const leafVein = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#B4DFC4'),
    metalness: 0.08,
    roughness: 0.32,
    envMapIntensity: 1.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const dots = [0, 1, 2].map(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#FFFDF8'),
        metalness: 0.05,
        roughness: 0.2,
        clearcoat: 0.3,
        emissive: new THREE.Color('#FFF1DA'),
        emissiveIntensity: 0.1,
        envMapIntensity: 1.1,
      })
  );

  return { navy, gold, goldRibbon, rose, sage, leafVein, dots };
}

function attachAtPivot(
  parent: THREE.Group,
  mesh: THREE.Mesh,
  pivotLocal: THREE.Vector3,
  material: THREE.Material,
  yScale = 1
): THREE.Group {
  const geo = mesh.geometry.clone();
  geo.translate(-pivotLocal.x, -pivotLocal.y, -pivotLocal.z);
  if (yScale !== 1) geo.scale(1, yScale, 1);
  const newMesh = new THREE.Mesh(geo, material);
  newMesh.name = mesh.name;
  newMesh.castShadow = true;
  newMesh.receiveShadow = true;

  const holder = new THREE.Group();
  holder.position.copy(pivotLocal);
  holder.add(newMesh);
  parent.add(holder);
  return holder;
}

function attachDualRibbon(
  parent: THREE.Group,
  mesh: THREE.Mesh,
  pivotLocal: THREE.Vector3,
  yOffsets: [number, number],
  material: THREE.Material
): THREE.Group {
  const holder = new THREE.Group();
  holder.position.copy(pivotLocal);

  for (const offset of yOffsets) {
    const geo = mesh.geometry.clone();
    geo.translate(-pivotLocal.x, -pivotLocal.y + offset, -pivotLocal.z);
    const ribbon = new THREE.Mesh(geo, material);
    ribbon.name = `${mesh.name}_${offset > 0 ? 'front' : 'back'}`;
    holder.add(ribbon);
  }

  parent.add(holder);
  return holder;
}

function getMeshCenter(mesh: THREE.Mesh): THREE.Vector3 {
  mesh.geometry.computeBoundingBox();
  const center = new THREE.Vector3();
  mesh.geometry.boundingBox?.getCenter(center);
  return center;
}

export async function loadUussrirLogoRig(url = '/assets/uussrir.glb'): Promise<LogoRig> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);

  const rawMeshes = new Map<string, THREE.Mesh>();
  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      rawMeshes.set(obj.name, obj);
    }
  });

  const globalBox = new THREE.Box3();
  rawMeshes.forEach((m) => {
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) globalBox.union(m.geometry.boundingBox);
  });
  const globalCenter = new THREE.Vector3();
  const globalSize = new THREE.Vector3();
  globalBox.getCenter(globalCenter);
  globalBox.getSize(globalSize);

  const mats = createPartMaterials();

  const normalizedSpace = new THREE.Group();
  normalizedSpace.position.copy(globalCenter).multiplyScalar(-1);

  // Layer 1 (Lower Base): book sits cleanly downward (+0.014 Z) and mid-depth (-0.006 Y)
  // while separating left & right book wings horizontally across the spine (+/-0.0058 X).
  const bookGroup = new THREE.Group();
  bookGroup.position.set(0, -0.006, 0.014);
  normalizedSpace.add(bookGroup);

  const leftBookWing = new THREE.Group();
  leftBookWing.position.set(SPINE_PIVOT.x - 0.0058, SPINE_PIVOT.y - 0.0003, SPINE_PIVOT.z);
  bookGroup.add(leftBookWing);

  const rightBookWing = new THREE.Group();
  rightBookWing.position.set(SPINE_PIVOT.x + 0.0058, SPINE_PIVOT.y + 0.0003, SPINE_PIVOT.z);
  bookGroup.add(rightBookWing);

  const addToWing = (name: string, wing: THREE.Group, mat: THREE.Material, isGold: boolean) => {
    const src = rawMeshes.get(name);
    if (!src) return;
    const geo = src.geometry.clone();
    geo.translate(-SPINE_PIVOT.x, -SPINE_PIVOT.y, -SPINE_PIVOT.z);
    geo.scale(1, isGold ? 0.52 : 0.48, 1);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wing.add(mesh);
  };

  addToWing('book-left-gold', leftBookWing, mats.gold, true);
  addToWing('book-left-lower-navy', leftBookWing, mats.navy, false);
  addToWing('book-left-upper-navy', leftBookWing, mats.navy, false);

  addToWing('book-right-gold', rightBookWing, mats.gold, true);
  addToWing('book-right-lower-navy', rightBookWing, mats.navy, false);
  addToWing('book-right-upper-navy', rightBookWing, mats.navy, false);

  const centerFoldSrc = rawMeshes.get('book-center-fold-gold');
  const bookCenterFold = centerFoldSrc
    ? attachDualRibbon(bookGroup, centerFoldSrc, SPINE_PIVOT, [0.0168, -0.0168], mats.goldRibbon)
    : new THREE.Group();

  // Layer 2 (Foreground): Letter U occupies Y = [+0.0030 .. +0.0240], strictly in front of rear accents
  const letterUSrc = rawMeshes.get('letter-U-navy');
  const letterU = letterUSrc
    ? attachAtPivot(normalizedSpace, letterUSrc, getMeshCenter(letterUSrc), mats.navy, 0.5)
    : new THREE.Group();
  letterU.position.y += 0.0135;

  // Layer 3 (Mid-Rear): Speech bubble occupies Y = [-0.0189 .. -0.0031], dots parented cleanly inside it
  const bubbleSrc = rawMeshes.get('speech-bubble-red');
  const bubbleCenter = bubbleSrc ? getMeshCenter(bubbleSrc) : new THREE.Vector3(0.26, 0, -0.173);
  const speechBubble = bubbleSrc
    ? attachAtPivot(normalizedSpace, bubbleSrc, bubbleCenter, mats.rose, 0.72)
    : new THREE.Group();
  speechBubble.position.y -= 0.011;

  const dotNames = ['dot-left-white', 'dot-middle-white', 'dot-right-white'] as const;
  const dots = dotNames.map((name, idx) => {
    const src = rawMeshes.get(name);
    if (!src) return new THREE.Group();
    const dotCenter = getMeshCenter(src);
    const geo = src.geometry.clone();
    geo.translate(-dotCenter.x, -dotCenter.y, -dotCenter.z);
    // Scaled 0.44x in Y (+/-0.0092) so dots sit flush/proud on bubble faces while staying behind Letter U
    geo.scale(1, 0.44, 1);
    const dotMesh = new THREE.Mesh(geo, mats.dots[idx]);
    dotMesh.name = src.name;
    dotMesh.castShadow = true;
    dotMesh.receiveShadow = true;
    const holder = new THREE.Group();
    holder.position.copy(dotCenter).sub(bubbleCenter);
    holder.add(dotMesh);
    speechBubble.add(holder);
    return holder;
  }) as [THREE.Group, THREE.Group, THREE.Group];

  // Layer 4 (Mid-Rear): Sage Leaf & veins occupy Y = [-0.0192 .. -0.0028], strictly behind Letter U
  const leafGroup = new THREE.Group();
  leafGroup.position.set(LEAF_STEM_PIVOT.x + 0.003, LEAF_STEM_PIVOT.y - 0.011, LEAF_STEM_PIVOT.z - 0.002);
  normalizedSpace.add(leafGroup);

  const leafSrc = rawMeshes.get('leaf-green');
  if (leafSrc) {
    const geo = leafSrc.geometry.clone();
    geo.translate(-LEAF_STEM_PIVOT.x, -LEAF_STEM_PIVOT.y, -LEAF_STEM_PIVOT.z);
    geo.scale(1, 0.7, 1);
    const mesh = new THREE.Mesh(geo, mats.sage);
    mesh.name = 'leaf-green';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    leafGroup.add(mesh);
  }

  const veinSrc = rawMeshes.get('leaf-vein-green-light');
  if (veinSrc) {
    for (const offset of [0.0082, -0.0082]) {
      const geo = veinSrc.geometry.clone();
      geo.translate(-LEAF_STEM_PIVOT.x, -LEAF_STEM_PIVOT.y + offset, -LEAF_STEM_PIVOT.z);
      const mesh = new THREE.Mesh(geo, mats.leafVein);
      mesh.name = `leaf-vein_${offset > 0 ? 'front' : 'back'}`;
      leafGroup.add(mesh);
    }
  }

  // Layer 5 (Upper Crown): Gold star lifted clear above Letter U & speech bubble
  const sparkleSrc = rawMeshes.get('sparkle-gold');
  const sparkleGroup = sparkleSrc
    ? attachAtPivot(normalizedSpace, sparkleSrc, getMeshCenter(sparkleSrc), mats.gold, 0.75)
    : new THREE.Group();
  sparkleGroup.position.y += 0.008;
  sparkleGroup.position.z -= 0.012;

  const uprightPivot = new THREE.Group();
  uprightPivot.rotation.x = Math.PI / 2;
  const maxDim = Math.max(globalSize.x, globalSize.z) || 0.3;
  const targetScale = 2.05 / maxDim;
  uprightPivot.scale.setScalar(targetScale);
  uprightPivot.add(normalizedSpace);

  const emblem = new THREE.Group();
  emblem.add(uprightPivot);

  const root = new THREE.Group();
  root.add(emblem);

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else if (m) m.dispose();
      }
    });
    [mats.navy, mats.gold, mats.goldRibbon, mats.rose, mats.sage, mats.leafVein, ...mats.dots].forEach((m) =>
      m.dispose()
    );
  };

  return {
    root,
    emblem,
    leftBookWing,
    rightBookWing,
    bookCenterFold,
    letterU,
    speechBubble,
    dots,
    leafGroup,
    sparkleGroup,
    dotMaterials: mats.dots,
    goldMaterials: [mats.gold, mats.goldRibbon],
    dispose,
  };
}
