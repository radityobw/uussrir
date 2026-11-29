import * as THREE from 'three';

/**
 * Generates an offline, zero-CDN warm studio environment map using PMREMGenerator.
 * Gives metallic gold and clearcoat navy crisp reflections without external HDRI fetches.
 */
export function createWarmStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#f7efe2');

  const panelGeo = new THREE.PlaneGeometry(1, 1);

  const addPanel = (
    color: string,
    intensity: number,
    position: [number, number, number],
    lookAt: [number, number, number],
    scale: [number, number]
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.position.set(...position);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // Warm overhead softbox
  addPanel('#fff8eb', 2.6, [0, 7, 2], [0, 0, 0], [10, 8]);
  // Golden warm key light on right
  addPanel('#ffe3a8', 3.0, [6, 2.5, 4], [0, 0, 0], [5, 7]);
  // Crisp cool-blue fill on left for depth against gold & navy
  addPanel('#d7e6f7', 1.8, [-6.5, 1.5, 3], [0, 0, 0], [6, 6]);
  // Rim highlight behind emblem to separate edges on cream background
  addPanel('#fff3d9', 2.4, [0, 3, -6], [0, 0, 0], [9, 5]);
  // Soft cream floor bounce
  addPanel('#f6e8d2', 1.3, [0, -6, 1], [0, 0, 0], [12, 12]);

  const target = pmrem.fromScene(envScene, 0.04);
  panelGeo.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
      obj.material.dispose();
    }
  });
  pmrem.dispose();

  return target.texture;
}
