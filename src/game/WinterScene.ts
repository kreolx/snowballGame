import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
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
const SNOWFLAKE_COUNT = 140;
const SNOWFIELD_HALF_WIDTH = 16;
const SNOWFIELD_DEPTH = 24;
const SNOWFIELD_TOP = 16;
const LANTERN_BASE_INTENSITY = 1.25;
const LANTERN_FLICKER_AMPLITUDE = 0.12;
const LANTERN_FLICKER_SPEED = 2.2;

interface Snowflake {
  speed: number;
  sway: number;
  phase: number;
}

function createSkyDome(): Mesh<SphereGeometry, MeshBasicMaterial> {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 256;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas context is unavailable for the sky gradient');
  }

  const skyColor = new Color(PALETTE.sky).getStyle();
  const horizonColor = new Color(PALETTE.skyLight).getStyle();
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, skyColor);
  gradient.addColorStop(0.36, skyColor);
  gradient.addColorStop(0.52, horizonColor);
  gradient.addColorStop(1, horizonColor);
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
      speed: 0.55 + Math.random() * 0.75,
      sway: 0.15 + Math.random() * 0.35,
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
      size: 0.15,
      transparent: true,
      opacity: 0.8,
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
        positionAttribute.getX(index) + Math.sin(elapsed * 0.6 + flake.phase) * flake.sway * delta,
      );
    });
    positionAttribute.needsUpdate = true;
  };

  return { points, update };
}

function createPineTree(
  x: number,
  z: number,
  height: number,
  barkMaterial: Material,
  foliageMaterial: Material,
  snowMaterial: Material,
): Group {
  const tree = new Group();
  const trunkHeight = height * 0.28;

  const trunk = new Mesh(new CylinderGeometry(height * 0.035, height * 0.055, trunkHeight, 7), barkMaterial);
  trunk.position.y = trunkHeight * 0.5;
  trunk.castShadow = true;
  tree.add(trunk);

  const tiers = [
    { base: 0.2, radius: 0.3, tierHeight: 0.36 },
    { base: 0.42, radius: 0.23, tierHeight: 0.32 },
    { base: 0.62, radius: 0.16, tierHeight: 0.3 },
  ];

  for (const tier of tiers) {
    const coneHeight = height * tier.tierHeight;
    const coneRadius = height * tier.radius;
    const centerY = height * tier.base + coneHeight * 0.5;

    const foliage = new Mesh(new ConeGeometry(coneRadius, coneHeight, 8), foliageMaterial);
    foliage.position.y = centerY;
    foliage.castShadow = true;
    tree.add(foliage);

    const snowCap = new Mesh(
      new ConeGeometry(coneRadius * 0.94, coneHeight * 0.42, 8),
      snowMaterial,
    );
    snowCap.position.y = centerY + coneHeight * 0.3;
    snowCap.castShadow = true;
    tree.add(snowCap);
  }

  tree.position.set(x, 0, z);
  tree.rotation.y = (x * 0.7 + z * 0.3) % Math.PI;
  return tree;
}

function createFence(barkMaterial: Material, snowMaterial: Material): Group {
  const fence = new Group();
  const length = 22;
  const postCount = 12;

  for (let i = 0; i < postCount; i += 1) {
    const x = -length * 0.5 + (length / (postCount - 1)) * i;
    const post = new Mesh(new CylinderGeometry(0.06, 0.075, 1.0, 6), barkMaterial);
    post.position.set(x, 0.5, 0);
    post.castShadow = true;
    fence.add(post);

    const cap = new Mesh(new SphereGeometry(0.09, 8, 6), snowMaterial);
    cap.scale.y = 0.55;
    cap.position.set(x, 1.0, 0);
    fence.add(cap);
  }

  for (const railY of [0.38, 0.76]) {
    const rail = new Mesh(new CylinderGeometry(0.04, 0.04, length, 6), barkMaterial);
    rail.rotation.z = Math.PI * 0.5;
    rail.position.y = railY;
    rail.castShadow = true;
    fence.add(rail);

    const railSnow = new Mesh(new CylinderGeometry(0.032, 0.032, length, 6), snowMaterial);
    railSnow.rotation.z = Math.PI * 0.5;
    railSnow.position.y = railY + 0.035;
    fence.add(railSnow);
  }

  fence.position.set(0, 0, -6.5);
  return fence;
}

function createLantern(
  x: number,
  z: number,
  barkMaterial: Material,
  roofMaterial: Material,
  snowMaterial: Material,
  glowMaterial: Material,
): Group {
  const lantern = new Group();

  const post = new Mesh(new CylinderGeometry(0.055, 0.08, 1.75, 8), barkMaterial);
  post.position.y = 0.875;
  post.castShadow = true;
  lantern.add(post);

  const arm = new Mesh(new CylinderGeometry(0.035, 0.035, 0.42, 6), barkMaterial);
  arm.rotation.z = Math.PI * 0.5;
  arm.position.y = 1.72;
  arm.castShadow = true;
  lantern.add(arm);

  const inward = x < 0 ? 1 : -1;
  const lampX = inward * 0.16;

  const glow = new Mesh(new SphereGeometry(0.11, 10, 8), glowMaterial);
  glow.scale.y = 1.25;
  glow.position.set(lampX, 1.52, 0);
  lantern.add(glow);

  const roof = new Mesh(new ConeGeometry(0.19, 0.14, 4), roofMaterial);
  roof.rotation.y = Math.PI * 0.25;
  roof.position.set(lampX, 1.69, 0);
  roof.castShadow = true;
  lantern.add(roof);

  const roofSnow = new Mesh(new ConeGeometry(0.17, 0.07, 4), snowMaterial);
  roofSnow.rotation.y = Math.PI * 0.25;
  roofSnow.position.set(lampX, 1.75, 0);
  lantern.add(roofSnow);

  lantern.position.set(x, 0, z);
  return lantern;
}

function disposeSceneResources(scene: Scene): void {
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

  collectTexture(scene.background);
  collectTexture(scene.environment);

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
  private readonly sunLight?: DirectionalLight;
  private readonly snowfallPoints?: Points<BufferGeometry, PointsMaterial>;
  private readonly motionQuery?: MediaQueryList;
  private readonly updateSnowfall: (delta: number, elapsed: number) => void;
  private readonly lanternGlowMaterial: MeshStandardMaterial;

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

      scene.add(createSkyDome());
      this.buildTerrain(scene, snowMaterial, snowShadeMaterial);
      this.buildDecorations(scene, barkMaterial, foliageMaterial, snowMaterial, warmRedMaterial);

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
      this.lanternGlowMaterial.emissiveIntensity = LANTERN_BASE_INTENSITY;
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

  private buildDecorations(
    scene: Scene,
    barkMaterial: Material,
    foliageMaterial: Material,
    snowMaterial: Material,
    warmRedMaterial: Material,
  ): void {
    scene.add(createFence(barkMaterial, snowMaterial));

    const trees = [
      { x: -8.6, z: -4.2, height: 3.4 },
      { x: -10.4, z: -9.5, height: 4.6 },
      { x: -6.9, z: -11.5, height: 3.1 },
      { x: 7.4, z: -4.6, height: 3.7 },
      { x: 10.2, z: -10.5, height: 4.9 },
      { x: 5.8, z: -13.5, height: 2.9 },
      { x: -2.8, z: -16.5, height: 3.5 },
      { x: 2.6, z: -18.0, height: 3.9 },
    ];

    for (const tree of trees) {
      scene.add(
        createPineTree(tree.x, tree.z, tree.height, barkMaterial, foliageMaterial, snowMaterial),
      );
    }

    scene.add(
      createLantern(-6.1, -3.2, barkMaterial, warmRedMaterial, snowMaterial, this.lanternGlowMaterial),
      createLantern(6.1, -3.2, barkMaterial, warmRedMaterial, snowMaterial, this.lanternGlowMaterial),
    );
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
      this.lanternGlowMaterial.emissiveIntensity =
        LANTERN_BASE_INTENSITY +
        Math.sin(this.elapsedSeconds * LANTERN_FLICKER_SPEED) * LANTERN_FLICKER_AMPLITUDE;
    }
    this.frameUpdate?.(deltaSeconds, this.elapsedSeconds);

    if (this.scene) {
      this.renderer.render(this.scene, this.camera);
    }
    this.scheduleFrame();
  };
}
