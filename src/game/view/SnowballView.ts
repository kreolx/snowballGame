import { Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { BALANCE } from '../config/balance';
import { PALETTE } from '../palette';
import type { Vec3 } from '../types';

export class SnowballView {
  readonly object: Mesh<SphereGeometry, MeshStandardMaterial>;

  constructor() {
    this.object = new Mesh(
      new SphereGeometry(BALANCE.snowballRadius, 12, 10),
      new MeshStandardMaterial({
        color: PALETTE.snow,
        roughness: 0.55,
        metalness: 0,
      }),
    );
    this.object.castShadow = true;
    this.object.visible = false;
  }

  setPosition(position: Vec3): void {
    this.object.position.set(position.x, position.y, position.z);
  }

  setVisible(visible: boolean): void {
    this.object.visible = visible;
  }

  setRadiusMultiplier(multiplier: number): void {
    const scale = Number.isFinite(multiplier) ? Math.max(0.01, multiplier) : 1;
    this.object.scale.setScalar(scale);
  }
}
