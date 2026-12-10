import type { Group } from 'three';

export interface EnvironmentBuild {
  root: Group;
  skyColor: number;
  fogColor: number;
  hemisphereSkyColor?: number;
  hemisphereGroundColor?: number;
  hemisphereIntensity?: number;
  sunColor?: number;
  sunIntensity?: number;
}

export type EnvironmentFactory = () => EnvironmentBuild;
