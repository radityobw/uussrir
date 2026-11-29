import * as THREE from 'three';
import type { LogoRig } from './buildLogoRig';

interface KeyframePose {
  stop: number;
  emblemRotX: number;
  emblemRotY: number;
  emblemRotZ: number;
  emblemScale: number;
  camZ: number;
  camY: number;
  bookOpenAngle: number;
  bookDropDown: number;
  letterULift: number;
  bubbleSlideRight: number;
  bubbleLiftUp: number;
  bubbleScale: number;
  leafUnfurl: number;
  leafBloomOut: number;
  sparkleLift: number;
  sparkleSpin: number;
  dotGlow: number;
}

const KEYFRAMES: KeyframePose[] = [
  {
    // Chapter 1: Hero (0%): crisp assembled emblem centered inside dedicated studio stage
    stop: 0.0,
    emblemRotX: 0.04,
    emblemRotY: -0.18,
    emblemRotZ: 0.0,
    emblemScale: 0.96,
    camZ: 4.8,
    camY: 0.0,
    bookOpenAngle: 0.0,
    bookDropDown: 0.0,
    letterULift: 0.0,
    bubbleSlideRight: 0.0,
    bubbleLiftUp: 0.0,
    bubbleScale: 1.0,
    leafUnfurl: 0.0,
    leafBloomOut: 0.0,
    sparkleLift: 0.0,
    sparkleSpin: 0.0,
    dotGlow: 0.12,
  },
  {
    // Chapter 2: Open Book (27%): wings hinge gently open without intersecting Letter U
    stop: 0.27,
    emblemRotX: 0.14,
    emblemRotY: -0.32,
    emblemRotZ: -0.02,
    emblemScale: 1.0,
    camZ: 4.75,
    camY: 0.02,
    bookOpenAngle: 0.08,
    bookDropDown: 0.005,
    letterULift: 0.006,
    bubbleSlideRight: 0.003,
    bubbleLiftUp: 0.002,
    bubbleScale: 1.0,
    leafUnfurl: 0.02,
    leafBloomOut: 0.002,
    sparkleLift: 0.006,
    sparkleSpin: 0.35,
    dotGlow: 0.14,
  },
  {
    // Chapter 3: Speech Bubble & Dots (53%): bubble slides softly outward while keeping Y depth behind U
    stop: 0.53,
    emblemRotX: -0.04,
    emblemRotY: -0.12,
    emblemRotZ: 0.02,
    emblemScale: 1.02,
    camZ: 4.75,
    camY: 0.0,
    bookOpenAngle: 0.03,
    bookDropDown: 0.002,
    letterULift: 0.003,
    bubbleSlideRight: 0.015,
    bubbleLiftUp: 0.005,
    bubbleScale: 1.04,
    leafUnfurl: 0.03,
    leafBloomOut: 0.003,
    sparkleLift: 0.01,
    sparkleSpin: 0.75,
    dotGlow: 0.45,
  },
  {
    // Chapter 4: Leaf & Star Growth (77%): leaf lifts upward away from book in-plane, star rises clear
    stop: 0.77,
    emblemRotX: 0.08,
    emblemRotY: -0.24,
    emblemRotZ: -0.02,
    emblemScale: 1.0,
    camZ: 4.8,
    camY: -0.01,
    bookOpenAngle: 0.02,
    bookDropDown: 0.002,
    letterULift: 0.002,
    bubbleSlideRight: 0.005,
    bubbleLiftUp: 0.002,
    bubbleScale: 1.01,
    leafUnfurl: 0.08,
    leafBloomOut: 0.01,
    sparkleLift: 0.018,
    sparkleSpin: 1.57,
    dotGlow: 0.18,
  },
  {
    // Chapter 5: Unified Workspace Lock-In (100%): balanced front emblem beside final CTA
    stop: 1.0,
    emblemRotX: 0.02,
    emblemRotY: 0.0,
    emblemRotZ: 0.0,
    emblemScale: 0.94,
    camZ: 4.85,
    camY: 0.0,
    bookOpenAngle: 0.0,
    bookDropDown: 0.0,
    letterULift: 0.0,
    bubbleSlideRight: 0.0,
    bubbleLiftUp: 0.0,
    bubbleScale: 1.0,
    leafUnfurl: 0.0,
    leafBloomOut: 0.0,
    sparkleLift: 0.0,
    sparkleSpin: Math.PI,
    dotGlow: 0.14,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function samplePose(progress: number): KeyframePose {
  const p = Math.max(0, Math.min(1, progress));
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const curr = KEYFRAMES[i];
    const next = KEYFRAMES[i + 1];
    if (p >= curr.stop && p <= next.stop) {
      const span = next.stop - curr.stop || 1;
      const t = smoothstep01((p - curr.stop) / span);
      return {
        stop: p,
        emblemRotX: lerp(curr.emblemRotX, next.emblemRotX, t),
        emblemRotY: lerp(curr.emblemRotY, next.emblemRotY, t),
        emblemRotZ: lerp(curr.emblemRotZ, next.emblemRotZ, t),
        emblemScale: lerp(curr.emblemScale, next.emblemScale, t),
        camZ: lerp(curr.camZ, next.camZ, t),
        camY: lerp(curr.camY, next.camY, t),
        bookOpenAngle: lerp(curr.bookOpenAngle, next.bookOpenAngle, t),
        bookDropDown: lerp(curr.bookDropDown, next.bookDropDown, t),
        letterULift: lerp(curr.letterULift, next.letterULift, t),
        bubbleSlideRight: lerp(curr.bubbleSlideRight, next.bubbleSlideRight, t),
        bubbleLiftUp: lerp(curr.bubbleLiftUp, next.bubbleLiftUp, t),
        bubbleScale: lerp(curr.bubbleScale, next.bubbleScale, t),
        leafUnfurl: lerp(curr.leafUnfurl, next.leafUnfurl, t),
        leafBloomOut: lerp(curr.leafBloomOut, next.leafBloomOut, t),
        sparkleLift: lerp(curr.sparkleLift, next.sparkleLift, t),
        sparkleSpin: lerp(curr.sparkleSpin, next.sparkleSpin, t),
        dotGlow: lerp(curr.dotGlow, next.dotGlow, t),
      };
    }
  }
  return KEYFRAMES[KEYFRAMES.length - 1];
}

export interface PointerState {
  parallaxX: number;
  parallaxY: number;
  dragRotX: number;
  dragRotY: number;
}

export function createChoreographyState(rig: LogoRig) {
  let introElapsed = 0;
  let initialized = false;

  const basePos = {
    leftWing: rig.leftBookWing.position.clone(),
    rightWing: rig.rightBookWing.position.clone(),
    bookCenter: rig.bookCenterFold.position.clone(),
    letterU: rig.letterU.position.clone(),
    bubble: rig.speechBubble.position.clone(),
    dots: rig.dots.map((d) => d.position.clone()),
    leaf: rig.leafGroup.position.clone(),
    sparkle: rig.sparkleGroup.position.clone(),
  };

  return function update(
    camera: THREE.PerspectiveCamera,
    scrollProgress: number,
    elapsed: number,
    dt: number,
    _isMobile: boolean,
    reducedMotion: boolean,
    pointer: PointerState,
    scrollVelocity = 0
  ) {
    const pose = reducedMotion ? KEYFRAMES[0] : samplePose(scrollProgress);
    const lambda = reducedMotion ? 16 : 6.5;

    introElapsed = reducedMotion ? 0.95 : Math.min(introElapsed + dt, 0.95);
    const introRaw = reducedMotion ? 1 : Math.min(introElapsed / 0.95, 1);
    const introEase = 1 - Math.pow(1 - introRaw, 3);
    const introScaleFactor = reducedMotion ? 1 : lerp(0.86, 1, introEase);
    const introOffsetY = reducedMotion ? 0 : (1 - introEase) * -0.14;
    const introYawOffset = reducedMotion ? 0 : (1 - introEase) * -0.26;

    const velTiltX = reducedMotion ? 0 : THREE.MathUtils.clamp(scrollVelocity * 0.0042, -0.085, 0.085);
    const velTiltZ = reducedMotion ? 0 : THREE.MathUtils.clamp(-scrollVelocity * 0.0018, -0.032, 0.032);

    camera.position.z = THREE.MathUtils.damp(camera.position.z, pose.camZ, lambda, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, pose.camY, lambda, dt);

    // Compute exact fit scale inside the dedicated studio container so no corner ever clips
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.position.z;
    const halfW = halfH * (camera.aspect || 1);
    const maxEmblemSpan = 2.15;
    const fitScale = Math.min((halfW * 2 * 0.8) / maxEmblemSpan, (halfH * 2 * 0.8) / maxEmblemSpan);
    const targetScale = fitScale * pose.emblemScale * introScaleFactor;

    const targetX = 0;
    const targetY = 0;
    const floatY = reducedMotion ? 0 : Math.sin(elapsed * 1.45) * 0.025;
    const idleTiltY = reducedMotion ? 0 : Math.sin(elapsed * 0.85) * 0.04;

    if (!initialized) {
      rig.root.position.set(targetX, targetY + introOffsetY, 0);
      rig.root.scale.setScalar(targetScale);
      rig.emblem.rotation.set(pose.emblemRotX, pose.emblemRotY + introYawOffset, pose.emblemRotZ);
      initialized = true;
    }

    rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, targetX, lambda, dt);
    rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, targetY + floatY + introOffsetY, lambda, dt);
    const nextScale = THREE.MathUtils.damp(rig.root.scale.x, targetScale, lambda, dt);
    rig.root.scale.setScalar(nextScale);

    const targetRotX = pose.emblemRotX + pointer.parallaxY * 0.07 + pointer.dragRotX + velTiltX;
    const targetRotY = pose.emblemRotY + idleTiltY + pointer.parallaxX * 0.12 + pointer.dragRotY + introYawOffset;
    rig.emblem.rotation.x = THREE.MathUtils.damp(rig.emblem.rotation.x, targetRotX, lambda, dt);
    rig.emblem.rotation.y = THREE.MathUtils.damp(rig.emblem.rotation.y, targetRotY, lambda, dt);
    rig.emblem.rotation.z = THREE.MathUtils.damp(rig.emblem.rotation.z, pose.emblemRotZ + velTiltZ, lambda, dt);

    // Inside uprightPivot (+90 deg X): local +X = right, local +Y = toward camera, local -Z = upward.

    // 1. Open Book wings spread slightly outward (+/-X) and lower cleanly downward (+Z)
    rig.leftBookWing.rotation.z = THREE.MathUtils.damp(rig.leftBookWing.rotation.z, -pose.bookOpenAngle, lambda, dt);
    rig.rightBookWing.rotation.z = THREE.MathUtils.damp(rig.rightBookWing.rotation.z, pose.bookOpenAngle, lambda, dt);
    rig.leftBookWing.position.x = THREE.MathUtils.damp(
      rig.leftBookWing.position.x,
      basePos.leftWing.x - pose.bookOpenAngle * 0.035,
      lambda,
      dt
    );
    rig.rightBookWing.position.x = THREE.MathUtils.damp(
      rig.rightBookWing.position.x,
      basePos.rightWing.x + pose.bookOpenAngle * 0.035,
      lambda,
      dt
    );
    rig.leftBookWing.position.z = THREE.MathUtils.damp(
      rig.leftBookWing.position.z,
      basePos.leftWing.z + pose.bookDropDown,
      lambda,
      dt
    );
    rig.rightBookWing.position.z = THREE.MathUtils.damp(
      rig.rightBookWing.position.z,
      basePos.rightWing.z + pose.bookDropDown,
      lambda,
      dt
    );
    rig.bookCenterFold.position.z = THREE.MathUtils.damp(
      rig.bookCenterFold.position.z,
      basePos.bookCenter.z + pose.bookDropDown,
      lambda,
      dt
    );

    // 2. Letter U elevates subtly upward (-Z) and forward (+Y) in its foreground plane
    rig.letterU.position.z = THREE.MathUtils.damp(
      rig.letterU.position.z,
      basePos.letterU.z - pose.letterULift,
      lambda,
      dt
    );
    rig.letterU.position.y = THREE.MathUtils.damp(
      rig.letterU.position.y,
      basePos.letterU.y + pose.letterULift * 0.25,
      lambda,
      dt
    );

    // 3. Speech Bubble slides gently right/up in-plane while holding rear Y plane behind Letter U
    rig.speechBubble.position.x = THREE.MathUtils.damp(
      rig.speechBubble.position.x,
      basePos.bubble.x + pose.bubbleSlideRight,
      lambda,
      dt
    );
    rig.speechBubble.position.z = THREE.MathUtils.damp(
      rig.speechBubble.position.z,
      basePos.bubble.z - pose.bubbleLiftUp,
      lambda,
      dt
    );
    rig.speechBubble.position.y = basePos.bubble.y;
    const bScale = THREE.MathUtils.damp(rig.speechBubble.scale.x, pose.bubbleScale, lambda, dt);
    rig.speechBubble.scale.setScalar(bScale);

    // Dots are parented to speechBubble; subtle wave (<= 0.0015) stays strictly behind Letter U
    rig.dots.forEach((dot, idx) => {
      const wave = reducedMotion ? 0 : Math.sin(elapsed * 3.4 - idx * 0.85) * 0.0015;
      const targetDotY = basePos.dots[idx].y + Math.max(0, wave);
      dot.position.y = THREE.MathUtils.damp(dot.position.y, targetDotY, 10, dt);
      const pulse = 1 + (reducedMotion ? 0 : Math.sin(elapsed * 3.4 - idx * 0.85) * 0.05);
      dot.scale.setScalar(pulse);
      rig.dotMaterials[idx].emissiveIntensity = THREE.MathUtils.damp(
        rig.dotMaterials[idx].emissiveIntensity,
        pose.dotGlow + (wave > 0 ? 0.12 : 0),
        8,
        dt
      );
    });

    // 4. Sage Leaf unfurls upward & outward in-plane around Y, staying strictly behind Letter U
    const leafSway = reducedMotion ? 0 : Math.sin(elapsed * 1.9) * 0.025;
    rig.leafGroup.rotation.y = THREE.MathUtils.damp(
      rig.leafGroup.rotation.y,
      +(pose.leafUnfurl + leafSway),
      lambda,
      dt
    );
    rig.leafGroup.position.x = THREE.MathUtils.damp(
      rig.leafGroup.position.x,
      basePos.leaf.x + pose.leafBloomOut,
      lambda,
      dt
    );
    rig.leafGroup.position.z = THREE.MathUtils.damp(
      rig.leafGroup.position.z,
      basePos.leaf.z - pose.leafBloomOut * 0.5,
      lambda,
      dt
    );
    rig.leafGroup.position.y = basePos.leaf.y;

    // 5. Inspiration Star lifts cleanly upward (-Z) and spins in-plane around Y
    const idleSpin = reducedMotion ? 0 : Math.sin(elapsed * 1.3) * 0.16;
    rig.sparkleGroup.position.z = THREE.MathUtils.damp(
      rig.sparkleGroup.position.z,
      basePos.sparkle.z - pose.sparkleLift,
      lambda,
      dt
    );
    rig.sparkleGroup.rotation.y = THREE.MathUtils.damp(
      rig.sparkleGroup.rotation.y,
      pose.sparkleSpin + idleSpin,
      lambda,
      dt
    );
    const shimmer = 1 + (reducedMotion ? 0 : Math.sin(elapsed * 2.5) * 0.04);
    rig.sparkleGroup.scale.setScalar(shimmer);
  };
}
