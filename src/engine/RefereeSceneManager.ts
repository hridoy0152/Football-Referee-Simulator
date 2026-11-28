import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from '../audio/SoundEngine';
import { STADIUMS } from '../data/gameData';
import {
  BroadcastCameraId,
  CameraMode,
  GameSettings,
  InputState,
  LightingMode,
  MatchConfig,
  MatchHudSnapshot,
  RefereeCustomization,
  StadiumId,
} from '../types/game';
import { MatchSimulation } from './MatchSimulation';
import { buildStadium, StadiumBuildResult } from './StadiumBuilder';

export type SceneViewMode = 'menu' | 'stadium-preview' | 'referee-custom' | 'playing';

const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1, 0);

const QUAD_CAMERAS: BroadcastCameraId[] = [
  'main-broadcast',
  'side-on-offside',
  'behind-goal',
  'close-up',
];

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class RefereeSceneManager {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly quadCameras: THREE.PerspectiveCamera[] = [];
  private readonly isSoftwareGl: boolean;
  private readonly maxAnisotropy: number;
  private readonly sound: SoundEngine;

  // Lighting rig
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyDome: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;

  // Active World Objects
  private stadium: StadiumBuildResult | null = null;
  private simulation: MatchSimulation | null = null;

  // State
  private viewMode: SceneViewMode = 'menu';
  private cameraMode: CameraMode = 'TPP';
  private paused = false;
  private settings: GameSettings;
  private matchConfig: MatchConfig;
  private refCustom: RefereeCustomization;

  // Input buffer (look only; referee movement is automatic AI)
  private readonly inputState: InputState = {
    lookDeltaX: 0,
    lookDeltaY: 0,
  };
  private previewYaw = 0.4;
  private headBobPhase = 0;

  // Loop
  private readonly clock = new THREE.Clock();
  private elapsed = 0;
  private frameId = 0;
  private disposed = false;
  private hudEmitAccum = 0;
  private onHudUpdate?: (snap: MatchHudSnapshot) => void;

  constructor(
    container: HTMLElement,
    initialConfig: MatchConfig,
    initialRef: RefereeCustomization,
    initialSettings: GameSettings,
    sound: SoundEngine,
    onHudUpdate?: (snap: MatchHudSnapshot) => void,
  ) {
    this.container = container;
    this.matchConfig = initialConfig;
    this.refCustom = initialRef;
    this.settings = initialSettings;
    this.cameraMode = initialSettings.defaultCamera;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQualitySettings(initialSettings);

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.12, 420);
    this.camera.position.set(0, 22, 48);

    for (let i = 0; i < 4; i++) {
      this.quadCameras.push(new THREE.PerspectiveCamera(46, w / h, 0.15, 420));
    }

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#091326') },
        horizonColor: { value: new THREE.Color('#132238') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          gl_FragColor = vec4(mix(horizonColor, topColor, pow(h, 0.55)), 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(320, 20, 14), this.skyMat);
    this.scene.add(this.skyDome);

    this.hemiLight = new THREE.HemisphereLight('#87ceeb', '#1e3a20', 0.65);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff4d6', 2.2);
    this.keyLight.position.set(55, 78, 42);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 210;
    const d = 66;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.applyShadowSize(initialSettings.graphicsQuality);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#bfd7ff', 0.85);
    this.fillLight.position.set(-58, 52, -45);
    this.scene.add(this.fillLight);

    this.rebuildWorld(initialConfig, true);
    this.applyLighting(initialConfig.lighting);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.clock.start();
    this.tick();
  }

  private applyShadowSize(quality: GameSettings['graphicsQuality']): void {
    const size = quality === 'high' ? 2048 : quality === 'medium' ? 1024 : 512;
    this.keyLight.shadow.mapSize.set(size, size);
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
  }

  public applyQualitySettings(settings: GameSettings): void {
    this.settings = settings;
    const maxPr = settings.graphicsQuality === 'high' ? 2 : settings.graphicsQuality === 'medium' ? 1.5 : 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxPr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    if (this.keyLight) {
      this.keyLight.castShadow = this.renderer.shadowMap.enabled;
      this.applyShadowSize(settings.graphicsQuality);
    }
  }

  public applyLighting(mode: LightingMode): void {
    if (mode === 'daylight') {
      this.skyMat.uniforms.topColor.value.set('#2563eb');
      this.skyMat.uniforms.horizonColor.value.set('#bae6fd');
      this.scene.fog = new THREE.FogExp2('#bae6fd', 0.0022);
      this.keyLight.color.set('#fff5d9');
      this.keyLight.intensity = 2.55;
      this.keyLight.position.set(58, 86, 42);
      this.fillLight.color.set('#bfdbfe');
      this.fillLight.intensity = 0.72;
      this.hemiLight.color.set('#93c5fd');
      this.hemiLight.groundColor.set('#2b4a26');
      this.hemiLight.intensity = 0.85;
      this.renderer.toneMappingExposure = 1.06;
    } else {
      this.skyMat.uniforms.topColor.value.set('#050914');
      this.skyMat.uniforms.horizonColor.value.set('#0e1a2f');
      this.scene.fog = new THREE.FogExp2('#0e1a2f', 0.0026);
      this.keyLight.color.set('#e8f2ff');
      this.keyLight.intensity = 2.1;
      this.keyLight.position.set(48, 66, 46);
      this.fillLight.color.set('#cbd5ff');
      this.fillLight.intensity = 1.15;
      this.hemiLight.color.set('#1e3a8a');
      this.hemiLight.groundColor.set('#0c1710');
      this.hemiLight.intensity = 0.58;
      this.renderer.toneMappingExposure = 1.18;
    }

    if (this.stadium) {
      this.stadium.floodlightMaterials.forEach((mat) => {
        mat.emissiveIntensity = mode === 'night' ? 4.2 : 0.25;
      });
      this.stadium.ledBoardMaterial.emissiveIntensity = mode === 'night' ? 0.65 : 0.15;
    }
  }

  public rebuildWorld(config: MatchConfig, ambientOnly: boolean): void {
    this.matchConfig = config;
    if (this.stadium) {
      this.scene.remove(this.stadium.group);
      this.stadium.dispose();
      this.stadium = null;
    }
    if (this.simulation) {
      this.scene.remove(this.simulation.group);
      this.simulation.dispose();
      this.simulation = null;
    }

    const stadiumCfg = STADIUMS.find((s) => s.id === config.stadiumId) ?? STADIUMS[0];
    this.stadium = buildStadium(
      stadiumCfg,
      config.homeTeam,
      config.awayTeam,
      config.lighting,
      this.settings.graphicsQuality,
      this.maxAnisotropy,
    );
    this.scene.add(this.stadium.group);

    this.simulation = new MatchSimulation(
      config,
      this.refCustom,
      this.sound,
      this.maxAnisotropy,
      ambientOnly,
      (side) => this.stadium?.triggerGoalNetRipple(side),
    );
    this.scene.add(this.simulation.group);
    this.applyLighting(config.lighting);
  }

  public setViewMode(mode: SceneViewMode): void {
    this.viewMode = mode;
    if (mode !== 'playing') {
      this.paused = false;
      this.simulation?.refereeChar.setFirstPersonMode(false);
    } else {
      this.simulation?.refereeChar.setFirstPersonMode(this.cameraMode === 'FPP');
    }
  }

  public previewStadium(stadiumId: StadiumId, lighting: LightingMode): void {
    if (this.matchConfig.stadiumId !== stadiumId) {
      this.rebuildWorld({ ...this.matchConfig, stadiumId, lighting }, true);
    } else if (this.matchConfig.lighting !== lighting) {
      this.matchConfig = { ...this.matchConfig, lighting };
      this.applyLighting(lighting);
    }
  }

  public updateRefereeCustomization(refCustom: RefereeCustomization): void {
    this.refCustom = refCustom;
    this.simulation?.updateRefereeCustomization(refCustom);
  }

  public startMatch(config: MatchConfig): void {
    this.paused = false;
    this.cameraMode = this.settings.defaultCamera;
    this.rebuildWorld(config, false);
    this.setViewMode('playing');
    this.emitHudNow();
  }

  public returnToMenu(): void {
    this.setViewMode('menu');
    this.rebuildWorld(this.matchConfig, true);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public toggleCameraMode(): CameraMode {
    this.cameraMode = this.cameraMode === 'TPP' ? 'FPP' : 'TPP';
    if (this.viewMode === 'playing' && !this.simulation?.replay.state.active) {
      this.simulation?.refereeChar.setFirstPersonMode(this.cameraMode === 'FPP');
    }
    this.emitHudNow();
    return this.cameraMode;
  }

  public addLookDelta(dx: number, dy: number): void {
    if (this.viewMode === 'referee-custom' || this.viewMode === 'stadium-preview') {
      this.previewYaw -= dx * 1.4;
    } else {
      this.inputState.lookDeltaX += dx;
      this.inputState.lookDeltaY += dy;
    }
  }

  // Referee Match Actions
  public blowWhistle(): void {
    this.simulation?.blowWhistle();
    this.emitHudNow();
  }

  public showCard(type: 'yellow' | 'red'): void {
    this.simulation?.showCard(type);
    this.emitHudNow();
  }

  public callPlayOn(): void {
    this.simulation?.callPlayOn();
    this.emitHudNow();
  }

  public callOffside(): void {
    this.simulation?.callOffside();
    this.emitHudNow();
  }

  public callPenalty(): void {
    this.simulation?.callPenalty();
    this.emitHudNow();
  }

  public callRestartSetPiece(kind: 'freekick' | 'throw-in' | 'corner' | 'goalkick'): void {
    this.simulation?.callRestartSetPiece(kind);
    this.emitHudNow();
  }

  public adjustAddedTime(delta: number): void {
    this.simulation?.adjustAddedTime(delta);
    this.emitHudNow();
  }

  // Replay & VAR Controls
  public openReplayOrVar(isVarReview: boolean): void {
    if (!this.simulation) return;
    this.simulation.openReplayOrVar(isVarReview);
    this.simulation.refereeChar.setFirstPersonMode(false);
    this.emitHudNow();
  }

  public closeReplayOrVar(): void {
    if (!this.simulation) return;
    this.simulation.closeReplayOrVar();
    if (this.viewMode === 'playing') {
      this.simulation.refereeChar.setFirstPersonMode(this.cameraMode === 'FPP');
    }
    this.emitHudNow();
  }

  public setReplayCamera(cam: BroadcastCameraId): void {
    this.simulation?.setReplayCamera(cam);
    this.emitHudNow();
  }

  public toggleReplayPlaying(): void {
    if (!this.simulation) return;
    this.simulation.replay.state.playing = !this.simulation.replay.state.playing;
    this.emitHudNow();
  }

  public setReplaySpeed(speed: 1 | 0.5 | 0.2): void {
    if (!this.simulation) return;
    this.simulation.replay.state.speed = speed;
    this.emitHudNow();
  }

  public stepReplayFrame(delta: number): void {
    this.simulation?.replay.stepFrame(delta);
    this.emitHudNow();
  }

  public seekReplayFrame(frameIdx: number): void {
    this.simulation?.replay.seekFrame(frameIdx);
    this.emitHudNow();
  }

  public adjustReplayZoom(delta: number): void {
    if (!this.simulation) return;
    const z = THREE.MathUtils.clamp(this.simulation.replay.state.zoom + delta, 1.0, 2.5);
    this.simulation.replay.state.zoom = Number(z.toFixed(2));
    this.emitHudNow();
  }

  public toggleReplayMultiScreen(): void {
    this.simulation?.toggleReplayMultiScreen();
    this.emitHudNow();
  }

  public toggleReplayOffsideLine(): void {
    this.simulation?.toggleReplayOffsideLine();
    this.emitHudNow();
  }

  public jumpToVarPassFrame(): void {
    this.simulation?.jumpToVarPassFrame();
    this.emitHudNow();
  }

  public resolveVarDecision(
    choice:
      | 'confirm-original'
      | 'confirm-foul'
      | 'confirm-penalty'
      | 'confirm-red'
      | 'confirm-offside'
      | 'confirm-goal'
      | 'disallow-goal'
      | 'overturn-clean',
  ): void {
    if (!this.simulation) return;
    this.simulation.resolveVarDecision(choice);
    // Keep full 3D referee visible during 'var-returning' animation
    this.simulation.refereeChar.setFirstPersonMode(false);
    this.emitHudNow();
  }

  private emitHudNow(): void {
    if (this.simulation && this.onHudUpdate && this.viewMode === 'playing') {
      this.onHudUpdate(this.simulation.getHudSnapshot(this.cameraMode));
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private positionBroadcastCamera(
    cam: THREE.PerspectiveCamera,
    camId: BroadcastCameraId,
    focus: THREE.Vector3,
    zoom: number,
  ): void {
    const rState = this.simulation?.replay.state;
    const goalSide = focus.x >= 0 ? 1 : -1;
    let baseFov = 48;
    let lookX = focus.x;
    let lookY = 0.9;
    let lookZ = focus.z;

    if (camId === 'main-broadcast') {
      cam.position.set(focus.x * 0.45, 22, -46);
      baseFov = 40;
    } else if (camId === 'high-sideline') {
      cam.position.set(focus.x * 0.72, 14.5, 38.5);
      baseFov = 44;
    } else if (camId === 'tactical-overhead') {
      cam.position.set(focus.x, 40, focus.z + 3.5);
      baseFov = 54;
    } else if (camId === 'side-on-offside') {
      const lineX = rState?.offsideLineX ?? focus.x;
      const sideZ = focus.z >= 0 ? -36.5 : 36.5;
      cam.position.set(lineX, 3.1, sideZ);
      lookX = lineX;
      lookY = 0.85;
      lookZ = THREE.MathUtils.clamp(focus.z * 0.45, -18, 18);
      baseFov = 28;
    } else if (camId === 'behind-goal') {
      cam.position.set(goalSide * 58, 2.8, focus.z * 0.28);
      baseFov = 46;
    } else if (camId === 'goal-line') {
      cam.position.set(goalSide * 52.5, 4.8, 22);
      baseFov = 36;
    } else if (camId === 'close-up') {
      const incPos = this.simulation?.replay.incidentPos;
      const useInc =
        rState &&
        rState.incidentType !== null &&
        rState.incidentType !== 'goal-check' &&
        Math.abs(rState.currentFrame - rState.incidentFrame) <= 25 &&
        incPos;
      const tx = useInc ? incPos.x * 0.45 + focus.x * 0.55 : focus.x;
      const tz = useInc ? incPos.z * 0.45 + focus.z * 0.55 : focus.z;
      lookX = tx;
      lookZ = tz;
      cam.position.set(
        THREE.MathUtils.clamp(tx - goalSide * 4.2, -52, 52),
        1.25,
        THREE.MathUtils.clamp(tz + 4.1, -34, 34),
      );
      baseFov = 40;
    } else {
      // super-slo-mo low sideline angle
      cam.position.set(
        THREE.MathUtils.clamp(focus.x + 5.5, -52, 52),
        0.95,
        THREE.MathUtils.clamp(focus.z - 5.8, -34, 34),
      );
      baseFov = 38;
    }

    cam.fov = THREE.MathUtils.clamp(baseFov / zoom, 12, 65);
    cam.updateProjectionMatrix();
    cam.lookAt(lookX, lookY, lookZ);
  }

  private updateCamera(dt: number): void {
    if (this.viewMode === 'menu') {
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      const ang = this.elapsed * 0.11;
      _camDesiredPos.set(Math.cos(ang) * 56, 20 + Math.sin(ang * 0.7) * 4, Math.sin(ang) * 42);
      _camDesiredLook.set(0, 1.5, 0);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 3, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 3, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 3, dt);
      _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-4 * dt));
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    if (this.viewMode === 'stadium-preview') {
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.previewYaw += dt * 0.12;
      _camDesiredPos.set(Math.cos(this.previewYaw) * 68, 28, Math.sin(this.previewYaw) * 54);
      _camDesiredLook.set(0, 4, 0);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 4, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 4, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 4, dt);
      _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    if (this.viewMode === 'referee-custom' && this.simulation) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      const rp = this.simulation.refPos;
      this.simulation.refereeChar.root.position.set(rp.x, 0, rp.z);
      this.simulation.refereeChar.root.rotation.y = this.previewYaw;
      _camDesiredPos.set(rp.x + 1.15, 1.38, rp.z + 2.55);
      _camDesiredLook.set(rp.x + 0.35, 1.05, rp.z);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 7, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 7, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 7, dt);
      _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-8 * dt));
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    if (!this.simulation) return;

    // VAR / Replay Broadcast Camera System
    if (this.simulation.replay.state.active) {
      this.simulation.refereeChar.setFirstPersonMode(false);
      const rState = this.simulation.replay.state;
      const focus = this.simulation.ballPos;
      if (!rState.multiScreen) {
        this.positionBroadcastCamera(this.camera, rState.cameraId, focus, rState.zoom);
      }
      return;
    }

    // Cinematic Referee Tracking during VAR Monitor Approach & Pitch Return
    if (
      this.simulation.phase === 'var-approach' ||
      this.simulation.phase === 'var-returning'
    ) {
      this.simulation.refereeChar.setFirstPersonMode(false);
      this.camera.fov = 54;
      this.camera.updateProjectionMatrix();
      const refPos = this.simulation.refPos;
      if (this.simulation.phase === 'var-approach') {
        _camDesiredPos.set(
          THREE.MathUtils.clamp(refPos.x + 4.8, -50, 50),
          2.6,
          THREE.MathUtils.clamp(refPos.z + 5.8, -32, 34),
        );
        _camDesiredLook.set(refPos.x * 0.7, 1.25, Math.min(refPos.z, -35.8));
      } else {
        _camDesiredPos.set(
          THREE.MathUtils.clamp(refPos.x + 4.2, -50, 50),
          2.35,
          THREE.MathUtils.clamp(refPos.z - 4.4, -39, 34),
        );
        _camDesiredLook.set(refPos.x, 1.25, refPos.z + 2.0);
      }
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 8, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 8, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 8, dt);
      _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-9 * dt));
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    // Ensure FPP/TPP visibility matches active user camera setting once back on pitch
    this.simulation.refereeChar.setFirstPersonMode(this.cameraMode === 'FPP');

    this.camera.fov = 60;
    this.camera.updateProjectionMatrix();

    // Active Referee Camera (FPP or TPP) following Automatic Main Referee gaze & position
    const refPos = this.simulation.refPos;
    const viewYaw = this.simulation.refLookYaw + this.simulation.refLookYawOffset + Math.PI;
    const pitch = this.simulation.refPitch;
    const fwdX = -Math.sin(viewYaw);
    const fwdZ = -Math.cos(viewYaw);

    if (this.cameraMode === 'FPP') {
      const spd = Math.hypot(this.simulation.refVel.x, this.simulation.refVel.z);
      if (spd > 0.35) {
        this.headBobPhase += dt * (6 + spd * 0.9);
      }
      const bobY = spd > 0.35 ? Math.sin(this.headBobPhase * 2) * 0.035 : 0;
      _camDesiredPos.set(refPos.x + fwdX * 0.14, 1.66 + bobY, refPos.z + fwdZ * 0.14);
      const lookDist = 14;
      _camDesiredLook.set(
        _camDesiredPos.x + fwdX * Math.cos(pitch) * lookDist,
        _camDesiredPos.y + Math.sin(pitch) * lookDist,
        _camDesiredPos.z + fwdZ * Math.cos(pitch) * lookDist,
      );
      this.camera.position.copy(_camDesiredPos);
      this.camera.lookAt(_camDesiredLook);
      _camCurrentLook.copy(_camDesiredLook);
    } else {
      const camDist = 5.6;
      const camHeight = Math.max(1.15, 2.45 - pitch * 3.1);
      const rightX = Math.cos(viewYaw) * 0.55;
      const rightZ = -Math.sin(viewYaw) * 0.55;

      _camDesiredPos.set(
        refPos.x - fwdX * camDist + rightX,
        camHeight,
        refPos.z - fwdZ * camDist + rightZ,
      );
      _camDesiredLook.set(
        refPos.x + fwdX * 7.5,
        1.35 + pitch * 4.2,
        refPos.z + fwdZ * 7.5,
      );

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 10, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 10, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 10, dt);
      _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-12 * dt));
      this.camera.lookAt(_camCurrentLook);
    }
  }

  private renderMultiScreenVar(): void {
    if (!this.simulation) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const halfW = Math.floor(w / 2);
    const halfH = Math.floor(h / 2);
    const focus = this.simulation.ballPos;
    const zoom = this.simulation.replay.state.zoom;

    const rects: [number, number, number, number][] = [
      [0, halfH, halfW, h - halfH],       // Top-left
      [halfW, halfH, w - halfW, h - halfH], // Top-right
      [0, 0, halfW, halfH],               // Bottom-left
      [halfW, 0, w - halfW, halfH],       // Bottom-right
    ];

    this.renderer.setScissorTest(true);
    for (let i = 0; i < 4; i++) {
      const [rx, ry, rw, rh] = rects[i];
      const qCam = this.quadCameras[i];
      qCam.aspect = rw / Math.max(1, rh);
      this.positionBroadcastCamera(qCam, QUAD_CAMERAS[i], focus, zoom);
      this.renderer.setViewport(rx, ry, rw, rh);
      this.renderer.setScissor(rx, ry, rw, rh);
      this.renderer.render(this.scene, qCam);
    }
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (!this.paused) {
      if (this.simulation) {
        if (this.viewMode === 'playing') {
          this.simulation.update(dt, this.inputState, this.settings.showPositioningGuide);
          this.inputState.lookDeltaX = 0;
          this.inputState.lookDeltaY = 0;

          this.hudEmitAccum += dt;
          if (this.hudEmitAccum >= 0.06 && this.onHudUpdate) {
            this.hudEmitAccum = 0;
            this.onHudUpdate(this.simulation.getHudSnapshot(this.cameraMode));
          }
        } else if (this.viewMode === 'menu') {
          this.simulation.update(dt, this.inputState, false);
        } else {
          this.simulation.refereeChar.updatePose(dt, 0, 8.8, 'idle', 0);
        }
      }

      this.stadium?.update(this.elapsed, this.simulation?.excitement ?? 0.25);
      if (this.stadium && this.simulation) {
        const varActive =
          this.simulation.phase === 'var-approach' || this.simulation.phase === 'var-review';
        this.stadium.varScreenMaterial.emissiveIntensity = varActive ? 2.6 : 0.75;
      }
    }

    this.updateCamera(dt);

    if (
      this.viewMode === 'playing' &&
      this.simulation?.replay.state.active &&
      this.simulation.replay.state.multiScreen
    ) {
      this.renderMultiScreenVar();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);

    this.stadium?.dispose();
    this.simulation?.dispose();
    this.skyDome.geometry.dispose();
    this.skyMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
