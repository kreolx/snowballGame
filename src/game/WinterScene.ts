import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
} from 'three';
import { PALETTE } from './palette';
import { ENVIRONMENT_FACTORIES } from './environments';
import { createFence, createLantern, createPineTree } from './environments/primitives';
import type { EnvironmentBuild } from './environments/types';
import type { MissionEnvironmentId } from './config/missions';
import { getCanvasViewport } from './viewport';
import type { CanvasViewport } from './viewport';
import type { Object3D } from 'three';

const CAMERA_FOV_DEGREES = 42;
const CAMERA_HEIGHT = 2.2;
const MIN_VIEW_WIDTH = 12;
const MIN_VIEW_HEIGHT = 8;
const CAMERA_NEAR = 0.5;
const CAMERA_FAR = 260;

export const PREFERS_REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const MAX_FRAME_DELTA_SECONDS = 0.05;
const SNOWFLAKE_COUNT = 220;
const SNOWFIELD_HALF_WIDTH = 16;
const SNOWFIELD_DEPTH = 24;
const SNOWFIELD_TOP = 16;
const LANTERN_BASE_INTENSITY = 1.25;
const LANTERN_FLICKER_AMPLITUDE = 0.12;
const LANTERN_FLICKER_SPEED = 2.2;

interface Snowflake {
  baseX: number;
  speed: number;
  sway: number;
  phase: number;
}

function createSkyDome(
  skyColor: number,
  horizonColorValue: number,
): Mesh<SphereGeometry, MeshBasicMaterial> {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 256;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas context is unavailable for the sky gradient');
  }

  const sky = new Color(skyColor).getStyle();
  const horizon = new Color(horizonColorValue).getStyle();
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, sky);
  gradient.addColorStop(0.36, sky);
  gradient.addColorStop(0.52, horizon);
  gradient.addColorStop(1, horizon);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;

  const dome = new Mesh(
    new SphereGeometry(140, 32, 16),
    new MeshBasicMaterial({
      map: texture,
      side: BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  dome.renderOrder = -1;
  return dome;
}

function createSnowfall(): {
  points: Points<BufferGeometry, PointsMaterial>;
  update: (delta: number, elapsed: number) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas context is unavailable for the snowflake sprite');
  }

  const sprite = context.createRadialGradient(16, 16, 1, 16, 16, 15);
  sprite.addColorStop(0, 'rgba(255, 255, 255, 1)');
  sprite.addColorStop(0.45, 'rgba(255, 255, 255, 0.85)');
  sprite.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = sprite;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;

  const positions = new Float32Array(SNOWFLAKE_COUNT * 3);
  const flakes: Snowflake[] = [];

  for (let i = 0; i < SNOWFLAKE_COUNT; i += 1) {
    positions[i * 3] = (Math.random() * 2 - 1) * SNOWFIELD_HALF_WIDTH;
    positions[i * 3 + 1] = Math.random() * SNOWFIELD_TOP;
    positions[i * 3 + 2] = -SNOWFIELD_DEPTH * Math.random() + 4;
    flakes.push({
      baseX: positions[i * 3]!,
      speed: 0.55 + Math.random() * 0.75,
      sway: 0.35 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
    });
  }

  const geometry = new BufferGeometry();
  const positionAttribute = new BufferAttribute(positions, 3);
  geometry.setAttribute('position', positionAttribute);

  const points = new Points(
    geometry,
    new PointsMaterial({
      color: PALETTE.snow,
      map: texture,
      size: 0.17,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  points.frustumCulled = false;

  const update = (delta: number, elapsed: number): void => {
    flakes.forEach((flake, index) => {
      let y = positionAttribute.getY(index) - flake.speed * delta;
      if (y < 0) {
        y += SNOWFIELD_TOP;
      }
      positionAttribute.setY(index, y);
      positionAttribute.setX(
        index,
        flake.baseX +
          Math.sin(elapsed * 0.6 + flake.phase) * flake.sway +
          Math.sin(elapsed * 0.17 + flake.phase) * 0.6,
      );
    });
    positionAttribute.needsUpdate = true;
  };

  return { points, update };
}

function createClouds(): Group {
  const clouds = new Group();
  const geometry = new SphereGeometry(1, 12, 8);
  const material = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    fog: false,
  });
  const specifications = [
    { x: -13, y: 12.5, z: -38, scale: 1.5 },
    { x: 8, y: 14.5, z: -46, scale: 1.9 },
    { x: 20, y: 10.5, z: -36, scale: 1.25 },
    { x: -25, y: 16, z: -52, scale: 2.1 },
  ];
  const lobes = [
    { x: -1.2, y: 0, z: 0, sx: 1.25, sy: 0.55, sz: 0.75 },
    { x: 0, y: 0.35, z: 0, sx: 1.5, sy: 0.85, sz: 0.9 },
    { x: 1.35, y: 0.05, z: 0, sx: 1.2, sy: 0.6, sz: 0.75 },
    { x: 0.25, y: -0.2, z: 0, sx: 2.1, sy: 0.45, sz: 0.7 },
  ];

  for (const specification of specifications) {
    const cloud = new Group();
    cloud.position.set(specification.x, specification.y, specification.z);
    cloud.scale.setScalar(specification.scale);
    cloud.renderOrder = -5;
    for (const lobe of lobes) {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(lobe.x, lobe.y, lobe.z);
      mesh.scale.set(lobe.sx, lobe.sy, lobe.sz);
      cloud.add(mesh);
    }
    clouds.add(cloud);
  }

  return clouds;
}

export function disposeSceneResources(scene: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();

  const collectTexture = (value: unknown): void => {
    if (value instanceof Texture) {
      textures.add(value);
    }
  };

  scene.traverse((object) => {
    const renderable = object as Partial<Mesh>;
    if (renderable.geometry instanceof BufferGeometry) {
      geometries.add(renderable.geometry);
    }
    const material = renderable.material;
    if (Array.isArray(material)) {
      for (const entry of material) {
        materials.add(entry);
      }
    } else if (material instanceof Material) {
      materials.add(material);
    }
  });

  if (scene instanceof Scene) {
    collectTexture(scene.background);
    collectTexture(scene.environment);
  }

  for (const material of materials) {
    for (const value of Object.values(material)) {
      collectTexture(value);
    }
  }

  for (const texture of textures) {
    texture.dispose();
  }
  for (const material of materials) {
    material.dispose();
  }
  for (const geometry of geometries) {
    geometry.dispose();
  }
}

export class WinterScene {
  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene?: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly resizeObserver?: ResizeObserver;
  private readonly hemisphereLight?: HemisphereLight;
  private readonly sunLight?: DirectionalLight;
  private readonly snowfallPoints?: Points<BufferGeometry, PointsMaterial>;
  private readonly motionQuery?: MediaQueryList;
  private readonly updateSnowfall: (delta: number, elapsed: number) => void;
  private lanternGlowMaterial: MeshStandardMaterial | undefined;
  private environmentRoot?: Group;
  private skyDome?: Mesh<SphereGeometry, MeshBasicMaterial>;
  private clouds?: Group;
  private currentEnvironmentId: MissionEnvironmentId | null = null;

  private viewport: CanvasViewport = { width: 0, height: 0, pixelRatio: 0 };
  private animationFrameId: number | null = null;
  private lastTimestamp: number | null = null;
  private elapsedSeconds = 0;
  private reducedMotion = false;
  private started = false;
  private paused = false;
  private disposed = false;
  private frameUpdate: ((deltaSeconds: number, elapsedSeconds: number) => void) | null = null;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });

    try {
      this.renderer.outputColorSpace = SRGBColorSpace;
      this.renderer.toneMapping = NoToneMapping;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;

      const canvas = this.renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.touchAction = 'none';
      this.container.appendChild(canvas);

      const scene = new Scene();
      this.scene = scene;
      scene.background = new Color(PALETTE.sky);
      scene.fog = new Fog(PALETTE.skyLight, 42, 115);

      this.camera = new PerspectiveCamera(CAMERA_FOV_DEGREES, 1, CAMERA_NEAR, CAMERA_FAR);
      this.camera.position.set(0, CAMERA_HEIGHT, MIN_VIEW_HEIGHT);
      this.camera.lookAt(0, CAMERA_HEIGHT, 0);

      const hemisphereLight = new HemisphereLight(PALETTE.skyLight, PALETTE.snowShadow, 1.7);
      this.hemisphereLight = hemisphereLight;
      scene.add(hemisphereLight);

      const sunLight = new DirectionalLight(0xfff3df, 2.1);
      this.sunLight = sunLight;
      sunLight.position.set(-12, 18, 14);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.left = -15;
      sunLight.shadow.camera.right = 15;
      sunLight.shadow.camera.top = 15;
      sunLight.shadow.camera.bottom = -15;
      sunLight.shadow.camera.near = 1;
      sunLight.shadow.camera.far = 55;
      sunLight.shadow.camera.updateProjectionMatrix();
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.025;
      scene.add(sunLight);

      const snowMaterial = new MeshStandardMaterial({
        color: PALETTE.snow,
        roughness: 0.95,
        metalness: 0,
      });
      const snowShadeMaterial = new MeshStandardMaterial({
        color: PALETTE.snowShadow,
        roughness: 1,
        metalness: 0,
      });
      this.buildTerrain(scene, snowMaterial, snowShadeMaterial);
      this.clouds = createClouds();
      scene.add(this.clouds);
      this.setEnvironment('winter-yard');

      const snowfall = createSnowfall();
      this.snowfallPoints = snowfall.points;
      this.updateSnowfall = snowfall.update;
      scene.add(snowfall.points);

      if (typeof window.matchMedia === 'function') {
        const motionQuery = window.matchMedia(PREFERS_REDUCED_MOTION_QUERY);
        this.motionQuery = motionQuery;
        this.reducedMotion = motionQuery.matches;
        this.applyReducedMotion();
        if (typeof motionQuery.addEventListener === 'function') {
          motionQuery.addEventListener('change', this.handleMotionPreferenceChange);
        } else {
          motionQuery.addListener(this.handleMotionPreferenceChange);
        }
      }

      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
      window.addEventListener('resize', this.handleResize);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  setEnvironment(environmentId: MissionEnvironmentId): void {
    if (this.disposed || !this.scene || this.currentEnvironmentId === environmentId) {
      return;
    }

    const environment =
      environmentId === 'winter-yard'
        ? this.buildOriginalEnvironment()
        : ENVIRONMENT_FACTORIES[environmentId]();

    if (this.environmentRoot) {
      this.scene.remove(this.environmentRoot);
      disposeSceneResources(this.environmentRoot);
    }
    if (this.skyDome) {
      this.scene.remove(this.skyDome);
      disposeSceneResources(this.skyDome);
    }

    if (environmentId !== 'winter-yard') {
      this.lanternGlowMaterial = undefined;
    }
    this.currentEnvironmentId = environmentId;
    this.container.dataset.environment = environmentId;
    this.container.dataset.hudContrast = environment.lightHud ? 'light' : 'dark';
    this.environmentRoot = environment.root;
    this.skyDome = createSkyDome(environment.skyColor, environment.fogColor);
    this.scene.add(this.skyDome, environment.root);
    this.scene.background = new Color(environment.skyColor);
    this.scene.fog?.color.set(environment.fogColor);
    if (this.hemisphereLight) {
      this.hemisphereLight.color.set(environment.hemisphereSkyColor ?? PALETTE.skyLight);
      this.hemisphereLight.groundColor.set(environment.hemisphereGroundColor ?? PALETTE.snowShadow);
      this.hemisphereLight.intensity = environment.hemisphereIntensity ?? 1.7;
    }
    if (this.sunLight) {
      this.sunLight.color.set(environment.sunColor ?? 0xfff3df);
      this.sunLight.intensity = environment.sunIntensity ?? 2.1;
    }
    if (this.clouds) {
      this.clouds.visible = environment.showClouds ?? environmentId !== 'northern-lights';
    }

    if (this.viewport.pixelRatio > 0 && (!this.started || this.paused)) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  addObject(object: Object3D): void {
    if (!this.disposed) {
      this.scene?.add(object);
    }
  }

  removeObject(object: Object3D): void {
    this.scene?.remove(object);
  }

  setFrameUpdate(update: ((deltaSeconds: number, elapsedSeconds: number) => void) | null): void {
    this.frameUpdate = update;
  }

  start(): void {
    if (this.disposed || this.started) {
      return;
    }

    this.started = true;
    this.resize();
    this.lastTimestamp = null;

    if (!this.paused) {
      this.scheduleFrame();
    }
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) {
      return;
    }

    this.paused = paused;
    this.lastTimestamp = null;

    if (paused) {
      this.cancelFrame();
      return;
    }

    if (this.started) {
      this.scheduleFrame();
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.cancelFrame();
    this.frameUpdate = null;
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    if (this.motionQuery) {
      if (typeof this.motionQuery.removeEventListener === 'function') {
        this.motionQuery.removeEventListener('change', this.handleMotionPreferenceChange);
      } else {
        this.motionQuery.removeListener(this.handleMotionPreferenceChange);
      }
    }

    if (this.scene) {
      disposeSceneResources(this.scene);
      this.scene.clear();
    }
    this.sunLight?.shadow.dispose();

    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private readonly handleResize = (): void => {
    if (this.disposed) {
      return;
    }
    this.resize();
  };

  private readonly handleMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    if (this.disposed) {
      return;
    }
    this.reducedMotion = event.matches;
    this.applyReducedMotion();
    if (this.scene && (!this.started || this.paused)) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private applyReducedMotion(): void {
    if (this.snowfallPoints) {
      this.snowfallPoints.visible = !this.reducedMotion;
    }
    if (this.reducedMotion) {
      if (this.lanternGlowMaterial) {
        this.lanternGlowMaterial.emissiveIntensity = LANTERN_BASE_INTENSITY;
      }
    }
  }

  private resize(): void {
    const nextViewport = getCanvasViewport(
      this.container.clientWidth,
      this.container.clientHeight,
      window.devicePixelRatio,
    );

    const sizeChanged =
      nextViewport.width !== this.viewport.width ||
      nextViewport.height !== this.viewport.height;
    const ratioChanged = nextViewport.pixelRatio !== this.viewport.pixelRatio;
    this.viewport = nextViewport;

    if (ratioChanged) {
      this.renderer.setPixelRatio(nextViewport.pixelRatio);
    }

    if (sizeChanged || ratioChanged) {
      this.renderer.setSize(nextViewport.width, nextViewport.height, false);
      this.updateCameraFraming(nextViewport.width, nextViewport.height);
    }

    if (this.scene && (!this.started || this.paused)) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateCameraFraming(width: number, height: number): void {
    const aspect = width / height;
    const halfFovTangent = Math.tan((this.camera.fov * Math.PI) / 360);
    const distanceForHeight = MIN_VIEW_HEIGHT * 0.5 / halfFovTangent;
    const distanceForWidth = MIN_VIEW_WIDTH * 0.5 / (halfFovTangent * aspect);
    const distance = Math.max(distanceForHeight, distanceForWidth);

    this.camera.aspect = aspect;
    this.camera.position.set(0, CAMERA_HEIGHT, distance);
    this.camera.lookAt(0, CAMERA_HEIGHT, 0);
    this.camera.updateProjectionMatrix();
  }

  private buildTerrain(scene: Scene, snowMaterial: Material, snowShadeMaterial: Material): void {
    const ground = new Mesh(new PlaneGeometry(240, 240), snowMaterial);
    ground.rotation.x = -Math.PI * 0.5;
    ground.receiveShadow = true;
    scene.add(ground);

    const driftGeometry = new SphereGeometry(1, 20, 12);
    const drifts = [
      { x: -4.8, y: -0.18, z: 3.2, sx: 2.6, sy: 0.42, sz: 1.7, material: snowMaterial },
      { x: 4.9, y: -0.22, z: 3.8, sx: 2.9, sy: 0.48, sz: 1.9, material: snowMaterial },
      { x: -6.2, y: -0.2, z: -2.2, sx: 2.2, sy: 0.5, sz: 1.6, material: snowShadeMaterial },
      { x: 6.4, y: -0.2, z: -2.6, sx: 2.4, sy: 0.52, sz: 1.7, material: snowMaterial },
      { x: -8.5, y: -0.3, z: -12, sx: 5.5, sy: 1.0, sz: 3.2, material: snowMaterial },
      { x: 8.8, y: -0.3, z: -13, sx: 6.0, sy: 1.1, sz: 3.4, material: snowMaterial },
    ];

    for (const drift of drifts) {
      const mound = new Mesh(driftGeometry, drift.material);
      mound.position.set(drift.x, drift.y, drift.z);
      mound.scale.set(drift.sx, drift.sy, drift.sz);
      mound.receiveShadow = true;
      mound.castShadow = true;
      scene.add(mound);
    }

    const hillGeometry = new SphereGeometry(1, 24, 14);
    const hills = [
      { x: -26, z: -58, sx: 28, sy: 6.5, sz: 14 },
      { x: 4, z: -66, sx: 34, sy: 8.5, sz: 16 },
      { x: 32, z: -56, sx: 26, sy: 5.8, sz: 13 },
    ];

    for (const hill of hills) {
      const mound = new Mesh(hillGeometry, snowMaterial);
      mound.position.set(hill.x, -0.5, hill.z);
      mound.scale.set(hill.sx, hill.sy, hill.sz);
      scene.add(mound);
    }
  }

  private buildOriginalEnvironment(): EnvironmentBuild {
    const root = new Group();
    const snowMaterial = new MeshStandardMaterial({
      color: PALETTE.snow,
      roughness: 0.95,
      metalness: 0,
    });
    const barkMaterial = new MeshStandardMaterial({
      color: PALETTE.bark,
      roughness: 0.9,
      metalness: 0,
    });
    const foliageMaterial = new MeshStandardMaterial({
      color: PALETTE.denim,
      roughness: 0.85,
      metalness: 0,
    });
    const warmRedMaterial = new MeshStandardMaterial({
      color: PALETTE.warmRed,
      roughness: 0.8,
      metalness: 0,
    });
    this.lanternGlowMaterial = new MeshStandardMaterial({
      color: PALETTE.warmGold,
      emissive: PALETTE.warmGold,
      emissiveIntensity: LANTERN_BASE_INTENSITY,
      roughness: 0.5,
      metalness: 0,
    });

    root.add(createFence(barkMaterial, snowMaterial));

    const trees = [
      { x: -8.6, z: -4.2, height: 3.4 },
      { x: -10.4, z: -9.5, height: 4.6 },
      { x: -6.9, z: -11.5, height: 3.1 },
      { x: 7.4, z: -4.6, height: 3.7 },
      { x: 10.2, z: -10.5, height: 4.9 },
      { x: 5.8, z: -13.5, height: 2.9 },
      { x: -2.8, z: -16.5, height: 3.5 },
      { x: 2.6, z: -18, height: 3.9 },
    ];

    for (const tree of trees) {
      root.add(
        createPineTree(tree.x, tree.z, tree.height, barkMaterial, foliageMaterial, snowMaterial),
      );
    }

    root.add(
      createLantern(-6.1, -3.2, barkMaterial, warmRedMaterial, snowMaterial, this.lanternGlowMaterial),
      createLantern(6.1, -3.2, barkMaterial, warmRedMaterial, snowMaterial, this.lanternGlowMaterial),
    );

    return {
      root,
      skyColor: PALETTE.sky,
      fogColor: PALETTE.skyLight,
    };
  }

  private scheduleFrame(): void {
    if (this.animationFrameId !== null || this.disposed || this.paused || !this.started) {
      return;
    }
    this.animationFrameId = requestAnimationFrame(this.handleFrame);
  }

  private cancelFrame(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private readonly handleFrame = (timestamp: number): void => {
    this.animationFrameId = null;
    if (this.disposed || this.paused || !this.started) {
      this.lastTimestamp = null;
      return;
    }

    const deltaSeconds =
      this.lastTimestamp === null
        ? 0
        : Math.min(Math.max((timestamp - this.lastTimestamp) / 1000, 0), MAX_FRAME_DELTA_SECONDS);
    this.lastTimestamp = timestamp;

    this.elapsedSeconds += deltaSeconds;
    if (!this.reducedMotion) {
      this.updateSnowfall(deltaSeconds, this.elapsedSeconds);
      if (this.lanternGlowMaterial) {
        this.lanternGlowMaterial.emissiveIntensity =
          LANTERN_BASE_INTENSITY +
          Math.sin(this.elapsedSeconds * LANTERN_FLICKER_SPEED) * LANTERN_FLICKER_AMPLITUDE;
      }
    }
    this.frameUpdate?.(deltaSeconds, this.elapsedSeconds);

    if (this.scene) {
      this.renderer.render(this.scene, this.camera);
    }
    this.scheduleFrame();
  };
}
