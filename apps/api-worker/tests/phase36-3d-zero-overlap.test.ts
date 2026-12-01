import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 36/37 Gate: Disjoint 3D Relief Layers & Dedicated Split-Column Stage', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('places every 3D logo mesh on strictly disjoint relief/vertical layers in buildLogoRig.ts', () => {
    const rigSrc = readRepo('apps/portfolio/src/three/buildLogoRig.ts');

    expect(rigSrc).toContain('polygonOffset: true');
    expect(rigSrc).toContain('speechBubble.add(holder)');
    expect(rigSrc).toContain('letterU.position.y += 0.0135');
    expect(rigSrc).toContain('speechBubble.position.y -= 0.011');
    expect(rigSrc).toContain('geo.scale(1, 0.44, 1)');
    expect(rigSrc).toContain('bookGroup.position.set(0, -0.006, 0.014)');
    expect(rigSrc).toContain('SPINE_PIVOT.x - 0.0058');
    expect(rigSrc).toContain('SPINE_PIVOT.x + 0.0058');
    expect(rigSrc).toContain('sparkleGroup.position.z -= 0.012');
    expect(rigSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('uses auto-fit scale and non-piercing animations centered inside studio stage in logoChoreography.ts', () => {
    const choreoSrc = readRepo('apps/portfolio/src/three/logoChoreography.ts');

    expect(choreoSrc).not.toContain('bubbleForward');
    expect(choreoSrc).toContain('rig.leafGroup.rotation.y');
    expect(choreoSrc).toContain('+(pose.leafUnfurl + leafSway)');
    expect(choreoSrc).toContain('const fitScale =');
    expect(choreoSrc).toContain('const targetX = 0');
    expect(choreoSrc).toContain('const targetY = 0');
    expect(choreoSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('isolates Logo3DStage into its own non-overlapping grid column in apps/portfolio', () => {
    const stageSrc = readRepo('apps/portfolio/src/components/Logo3DStage.tsx');
    const appSrc = readRepo('apps/portfolio/src/App.tsx');
    const snapSrc = readRepo('apps/portfolio/src/hooks/useSmoothSectionSnap.ts');

    expect(stageSrc).toContain('relative h-full w-full');
    expect(stageSrc).toContain('ResizeObserver');
    expect(stageSrc).not.toContain('fixed inset-0');
    expect(appSrc).toContain('relative z-10 h-[220px]');
    expect(appSrc).toContain('lg:sticky');
    expect(appSrc).not.toContain('sticky top-14 z-10 h-[38vh]');
    expect(appSrc).toContain('lg:grid-cols-12');
    expect(appSrc).toContain('lg:col-span-6');
    expect(appSrc).toContain('lg:order-2');
    expect(appSrc).toContain('lg:order-1');
    expect(appSrc).not.toContain('-mt-[100vh]');
    expect(appSrc).not.toMatch(/[\u2013\u2014]/);
    expect(snapSrc).toContain('isDesktopSnapViewport');
    expect(snapSrc).toContain('if (idx === 0) return 0');
  });
});
