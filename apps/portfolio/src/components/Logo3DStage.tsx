import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createWarmStudioEnv } from '../three/studioEnv';
import { loadUussrirLogoRig, type LogoRig } from '../three/buildLogoRig';
import { createChoreographyState, type PointerState } from '../three/logoChoreography';

interface Logo3DStageProps {
  scrollProgressRef: React.MutableRefObject<number>;
  scrollVelocityRef?: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}

export default function Logo3DStage({ scrollProgressRef, scrollVelocityRef, reducedMotion }: Logo3DStageProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(() => !isWebGLSupported());
  const [dragging, setDragging] = useState(false);

  const pointerRef = useRef<PointerState>({
    parallaxX: 0,
    parallaxY: 0,
    dragRotX: 0,
    dragRotY: 0,
  });

  useEffect(() => {
    if (fallbackMode) return;
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let envTexture: THREE.Texture | null = null;
    let rig: LogoRig | null = null;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, container.clientWidth / (container.clientHeight || 1), 0.1, 30);
    camera.position.set(0, 0.02, 5.0);

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    const isMobileViewport = () => window.innerWidth < 1024;
    const applySize = () => {
      if (!renderer || !container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const maxDpr = isMobileViewport() ? 1.5 : 2;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    applySize();
    container.appendChild(renderer.domElement);

    envTexture = createWarmStudioEnv(renderer);
    scene.environment = envTexture;

    // Warm studio directional + subtle hemisphere fill
    const hemi = new THREE.HemisphereLight('#fffaf0', '#e6d6bd', 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2d6', 2.0);
    keyLight.position.set(3.5, 4.5, 5.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#dbeafe', 1.15);
    rimLight.position.set(-4.5, 2.0, -3.5);
    scene.add(rimLight);

    const warmBounce = new THREE.PointLight('#ffdf9e', 1.2, 12);
    warmBounce.position.set(1.5, -2.5, 3.0);
    scene.add(warmBounce);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackMode(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    let updateChoreography: ReturnType<typeof createChoreographyState> | null = null;

    loadUussrirLogoRig('/assets/uussrir.glb')
      .then((loadedRig) => {
        if (disposed) {
          loadedRig.dispose();
          return;
        }
        rig = loadedRig;
        scene.add(loadedRig.root);
        updateChoreography = createChoreographyState(loadedRig);
        setReady(true);
      })
      .catch(() => {
        if (!disposed) setFallbackMode(true);
      });

    // Pointer parallax & drag-to-tilt spring
    let isPointerDown = false;
    let lastClientX = 0;
    let lastClientY = 0;

    const onWindowPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ny = rect.height > 0 ? ((e.clientY - rect.top) / rect.height) * 2 - 1 : 0;
      pointerRef.current.parallaxX = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.parallaxY = THREE.MathUtils.clamp(ny, -1, 1);

      if (isPointerDown) {
        const dx = e.clientX - lastClientX;
        const dy = e.clientY - lastClientY;
        lastClientX = e.clientX;
        lastClientY = e.clientY;
        pointerRef.current.dragRotY = THREE.MathUtils.clamp(pointerRef.current.dragRotY + dx * 0.008, -1.1, 1.1);
        pointerRef.current.dragRotX = THREE.MathUtils.clamp(pointerRef.current.dragRotX + dy * 0.006, -0.55, 0.55);
      }
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      setDragging(true);
    };

    const onWindowPointerUp = () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      setDragging(false);
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => applySize()) : null;
    resizeObserver?.observe(container);

    window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('resize', applySize);
    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);

    const clock = new THREE.Clock();
    let isTabVisible = !document.hidden;

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) clock.getDelta();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isTabVisible || !renderer || !updateChoreography) return;

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      // Elastic spring back after drag release
      if (!isPointerDown) {
        pointerRef.current.dragRotX = THREE.MathUtils.damp(pointerRef.current.dragRotX, 0, 4.2, dt);
        pointerRef.current.dragRotY = THREE.MathUtils.damp(pointerRef.current.dragRotY, 0, 4.2, dt);
      }

      const velocity = scrollVelocityRef ? scrollVelocityRef.current : 0;
      if (scrollVelocityRef) {
        scrollVelocityRef.current = THREE.MathUtils.damp(scrollVelocityRef.current, 0, 7.5, dt);
      }

      updateChoreography(
        camera,
        scrollProgressRef.current,
        elapsed,
        dt,
        isMobileViewport(),
        reducedMotion,
        pointerRef.current,
        velocity
      );

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('resize', applySize);
      if (renderer) {
        renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.dispose();
        renderer.domElement.remove();
      }
      if (envTexture) envTexture.dispose();
      if (rig) rig.dispose();
    };
  }, [fallbackMode, reducedMotion, scrollProgressRef, scrollVelocityRef]);

  if (fallbackMode) {
    return (
      <div className="pointer-events-none relative flex h-full w-full items-center justify-center overflow-hidden p-4 sm:p-6">
        <img
          src="/assets/uussrir-logo.png"
          alt="Uus Sri Rahayuningsih, S.Pd. Emblem"
          className="h-36 w-36 object-contain drop-shadow-xl sm:h-48 sm:w-48 lg:h-72 lg:w-72"
        />
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Instant LCP Poster crossfades cleanly once GLB is ready */}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center p-4 sm:p-6 transition-opacity duration-500 ${
          ready ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <img
          src="/assets/uussrir-logo.png"
          alt="Uus Teaching Workspace Emblem"
          className="h-36 w-36 object-contain opacity-90 sm:h-48 sm:w-48 lg:h-72 lg:w-72"
        />
      </div>

      {/* Interactive 3D WebGL Canvas */}
      <div
        ref={mountRef}
        aria-hidden="true"
        className={`absolute inset-0 transition-opacity duration-700 ${
          ready ? 'opacity-100' : 'opacity-0'
        } ${dragging ? 'cursor-grabbing' : 'cursor-grab'} pointer-events-auto`}
      />
    </div>
  );
}
