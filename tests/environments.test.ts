import { describe, expect, it, vi } from 'vitest';
import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Texture,
  Vector3,
} from 'three';
import { MISSIONS } from '../src/game/config/missions';
import type { MissionEnvironmentId } from '../src/game/config/missions';
import { PALETTE } from '../src/game/palette';
import { ENVIRONMENT_FACTORIES } from '../src/game/environments';
import { disposeSceneResources } from '../src/game/WinterScene';

type ThemedEnvironmentId = Exclude<MissionEnvironmentId, 'winter-yard'>;

function relativeLuminance(color: number): number {
  const channels = [
    (color >> 16) & 0xff,
    (color >> 8) & 0xff,
    color & 0xff,
  ].map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastRatio(first: number, second: number): number {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

describe('mission environments', () => {
  it('provides a factory for every themed mission and keeps the original scene separate', () => {
    expect(Object.keys(ENVIRONMENT_FACTORIES).sort()).toEqual(
      MISSIONS.map((mission) => mission.environment)
        .filter((environment) => environment !== 'winter-yard')
        .sort(),
    );
    expect(ENVIRONMENT_FACTORIES['winter-yard' as keyof typeof ENVIRONMENT_FACTORIES]).toBeUndefined();
  });

  it('uses a distinct sky and fog palette for every themed mission', () => {
    const palettes = MISSIONS.filter((mission) => mission.environment !== 'winter-yard').map(
      (mission) => {
        const environment = ENVIRONMENT_FACTORIES[mission.environment as ThemedEnvironmentId]();
        const palette = `${environment.skyColor}:${environment.fogColor}`;
        disposeSceneResources(environment.root);
        return palette;
      },
    );

    expect(new Set(palettes).size).toBe(MISSIONS.length - 1);
  });

  it.each([
    'northern-lights',
    'polar-night',
    'snowy-station',
    'winter-market',
    'toy-workshop',
    'lantern-festival',
    'ice-cave',
    'space-observatory',
  ] as const)('uses a light HUD without obscuring clouds for %s', (environmentId) => {
    const environment = ENVIRONMENT_FACTORIES[environmentId]();

    expect(environment.lightHud).toBe(true);
    expect(environment.showClouds).toBe(false);
    disposeSceneResources(environment.root);
  });

  it.each(
    MISSIONS.filter((mission) => mission.environment !== 'winter-yard').map(
      (mission) => mission.environment as ThemedEnvironmentId,
    ),
  )('builds an independent, bounded scene for %s', (environmentId) => {
    const first = ENVIRONMENT_FACTORIES[environmentId]();
    const second = ENVIRONMENT_FACTORIES[environmentId]();

    expect(first.root).not.toBe(second.root);
    expect(first.root.children.length).toBeGreaterThan(0);
    expect(first.root.children[0]).not.toBe(second.root.children[0]);
    expect(Number.isFinite(first.skyColor)).toBe(true);
    expect(Number.isFinite(first.fogColor)).toBe(true);
    const hudColor = first.lightHud ? PALETTE.snow : PALETTE.bark;
    expect(
      contrastRatio(first.skyColor, hudColor),
      `${environmentId} must have readable HUD text`,
    ).toBeGreaterThanOrEqual(3);
    const accentColor = first.lightHud ? 0xffd166 : 0x7f2f1f;
    expect(
      contrastRatio(first.skyColor, accentColor),
      `${environmentId} must have a readable countdown and urgent timer`,
    ).toBeGreaterThanOrEqual(3);

    let meshCount = 0;
    const worldPosition = new Vector3();
    const worldBounds = new Box3();
    first.root.updateMatrixWorld(true);
    first.root.traverse((object) => {
      if (!(object instanceof Mesh)) {
        return;
      }
      meshCount += 1;
      worldBounds.setFromObject(object).getCenter(worldPosition);
      expect(Math.abs(worldPosition.x)).toBeLessThanOrEqual(30);
      expect(worldPosition.z).toBeGreaterThanOrEqual(-60);
      expect(worldPosition.z).toBeLessThanOrEqual(5);
      expect(worldPosition.y).toBeLessThanOrEqual(25);
      expect(
        worldPosition.z <= -4 || Math.abs(worldPosition.x) > 8,
        `${environmentId}: x=${worldPosition.x}, z=${worldPosition.z}`,
      ).toBe(true);
    });
    expect(meshCount).toBeGreaterThan(0);
    expect(meshCount).toBeLessThanOrEqual(90);
    disposeSceneResources(first.root);
    disposeSceneResources(second.root);
  });

  it('disposes shared environment resources only once', () => {
    const root = new Group();
    const geometry = new BoxGeometry(1, 1, 1);
    const texture = new Texture();
    const material = new MeshBasicMaterial({ map: texture });
    root.add(new Mesh(geometry, material), new Mesh(geometry, material));
    const geometryDispose = vi.spyOn(geometry, 'dispose');
    const materialDispose = vi.spyOn(material, 'dispose');
    const textureDispose = vi.spyOn(texture, 'dispose');

    disposeSceneResources(root);

    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
    expect(textureDispose).toHaveBeenCalledTimes(1);
  });
});
