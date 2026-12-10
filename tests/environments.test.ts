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
import { ENVIRONMENT_FACTORIES } from '../src/game/environments';
import { disposeSceneResources } from '../src/game/WinterScene';

type ThemedEnvironmentId = Exclude<MissionEnvironmentId, 'winter-yard'>;

describe('mission environments', () => {
  it('provides a factory for every themed mission and keeps the original scene separate', () => {
    expect(Object.keys(ENVIRONMENT_FACTORIES).sort()).toEqual(
      MISSIONS.map((mission) => mission.environment)
        .filter((environment) => environment !== 'winter-yard')
        .sort(),
    );
    expect(ENVIRONMENT_FACTORIES['winter-yard' as keyof typeof ENVIRONMENT_FACTORIES]).toBeUndefined();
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
    expect(meshCount).toBeLessThanOrEqual(90);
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
