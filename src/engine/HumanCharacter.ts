import * as THREE from 'three';
import { createJerseyNumberTexture } from './textures';

export type HumanAnimState =
  | 'idle'
  | 'waiting'
  | 'move'
  | 'pass'
  | 'kick'
  | 'volley'
  | 'header'
  | 'throw'
  | 'tackle'
  | 'whistle'
  | 'card-yellow'
  | 'card-red'
  | 'celebrate'
  | 'dive'
  | 'dive-left'
  | 'dive-right'
  | 'gk-punch'
  | 'flag-offside'
  | 'flag-throw-home'
  | 'flag-throw-away'
  | 'flag-corner'
  | 'flag-goalkick'
  | 'flag-foul'
  | 'var-signal';

export interface HumanAppearance {
  jerseyColor: string;
  secondaryColor: string;
  shortsColor: string;
  socksColor: string;
  skinTone: string;
  hairStyle: 'short' | 'buzz' | 'slick' | 'bald';
  hairColor: string;
  bootColor: string;
  number?: number;
  isReferee?: boolean;
  isAssistantRef?: boolean;
  build?: 'athletic' | 'lean' | 'strong';
  heightScale?: number;
}

interface SharedGeos {
  torso: THREE.LatheGeometry;
  pelvis: THREE.CylinderGeometry;
  shoulderCap: THREE.SphereGeometry;
  sleeve: THREE.CylinderGeometry;
  upperArm: THREE.CylinderGeometry;
  forearm: THREE.CylinderGeometry;
  hand: THREE.SphereGeometry;
  thigh: THREE.CylinderGeometry;
  shortsLeg: THREE.CylinderGeometry;
  shin: THREE.CylinderGeometry;
  sockCuff: THREE.CylinderGeometry;
  bootUpper: THREE.BoxGeometry;
  bootToe: THREE.SphereGeometry;
  neck: THREE.CylinderGeometry;
  head: THREE.SphereGeometry;
  jaw: THREE.BoxGeometry;
  hairCap: THREE.SphereGeometry;
  hairSlick: THREE.BoxGeometry;
  collar: THREE.TorusGeometry;
  numberPlate: THREE.PlaneGeometry;
  pocket: THREE.BoxGeometry;
  card: THREE.BoxGeometry;
  whistleBody: THREE.CylinderGeometry;
  flagHandle: THREE.CylinderGeometry;
  flagCloth: THREE.PlaneGeometry;
  contactShadow: THREE.PlaneGeometry;
}

let cachedGeos: SharedGeos | null = null;

function getSharedGeos(): SharedGeos {
  if (cachedGeos) return cachedGeos;

  // Athletic tapered human torso profile (waist -> chest -> shoulders)
  const torsoPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.145, 0.02),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.165, 0.30),
    new THREE.Vector2(0.195, 0.44),
    new THREE.Vector2(0.165, 0.51),
    new THREE.Vector2(0.075, 0.54),
    new THREE.Vector2(0.0, 0.54),
  ];
  const torso = new THREE.LatheGeometry(torsoPts, 14);
  torso.scale(1.05, 1.0, 0.72); // Wider across shoulders than front-to-back depth

  cachedGeos = {
    torso,
    pelvis: new THREE.CylinderGeometry(0.148, 0.142, 0.16, 12),
    shoulderCap: new THREE.SphereGeometry(0.068, 10, 8),
    sleeve: new THREE.CylinderGeometry(0.06, 0.052, 0.15, 10),
    upperArm: new THREE.CylinderGeometry(0.048, 0.041, 0.25, 10),
    forearm: new THREE.CylinderGeometry(0.04, 0.031, 0.24, 10),
    hand: new THREE.SphereGeometry(0.036, 8, 8),
    thigh: new THREE.CylinderGeometry(0.076, 0.058, 0.39, 10),
    shortsLeg: new THREE.CylinderGeometry(0.088, 0.082, 0.21, 10),
    shin: new THREE.CylinderGeometry(0.055, 0.039, 0.39, 10),
    sockCuff: new THREE.CylinderGeometry(0.058, 0.056, 0.05, 10),
    bootUpper: new THREE.BoxGeometry(0.088, 0.065, 0.19),
    bootToe: new THREE.SphereGeometry(0.044, 8, 6),
    neck: new THREE.CylinderGeometry(0.048, 0.055, 0.1, 10),
    head: new THREE.SphereGeometry(0.105, 14, 12),
    jaw: new THREE.BoxGeometry(0.11, 0.075, 0.11),
    hairCap: new THREE.SphereGeometry(0.109, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairSlick: new THREE.BoxGeometry(0.13, 0.045, 0.17),
    collar: new THREE.TorusGeometry(0.072, 0.015, 6, 14),
    numberPlate: new THREE.PlaneGeometry(0.18, 0.18),
    pocket: new THREE.BoxGeometry(0.065, 0.075, 0.015),
    card: new THREE.BoxGeometry(0.075, 0.105, 0.006),
    whistleBody: new THREE.CylinderGeometry(0.014, 0.014, 0.045, 8),
    flagHandle: new THREE.CylinderGeometry(0.012, 0.012, 0.54, 8),
    flagCloth: new THREE.PlaneGeometry(0.38, 0.28),
    contactShadow: new THREE.PlaneGeometry(0.75, 0.75),
  };

  return cachedGeos;
}

export class HumanCharacter {
  public readonly root = new THREE.Group();
  private readonly bodyScaleGroup = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly torsoPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  private readonly cardMesh: THREE.Mesh;
  private readonly whistleMesh: THREE.Mesh;
  private readonly flagGroup: THREE.Group;
  private readonly flagMat: THREE.MeshStandardMaterial;
  private readonly cardMat: THREE.MeshStandardMaterial;
  private readonly headHideables: THREE.Object3D[] = [];
  private readonly torsoHideables: THREE.Object3D[] = [];

  private stridePhase = Math.random() * Math.PI * 2;
  private lookSeed = Math.random() * 10;
  private smoothSpeed = 0;

  // Materials owned by this instance for live customization / disposal
  private jerseyMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private shortsMat: THREE.MeshStandardMaterial;
  private socksMat: THREE.MeshStandardMaterial;
  private skinMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private bootMat: THREE.MeshStandardMaterial;
  private numberTex: THREE.CanvasTexture | null = null;
  private hairMesh: THREE.Mesh | null = null;
  private hairSlickMesh: THREE.Mesh | null = null;

  constructor(
    appearance: HumanAppearance,
    contactShadowTex: THREE.Texture,
    castShadow = true,
  ) {
    const geos = getSharedGeos();

    this.jerseyMat = new THREE.MeshStandardMaterial({
      color: appearance.jerseyColor,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: appearance.secondaryColor,
      roughness: 0.65,
      metalness: 0.05,
    });
    this.shortsMat = new THREE.MeshStandardMaterial({
      color: appearance.shortsColor,
      roughness: 0.82,
      metalness: 0.02,
    });
    this.socksMat = new THREE.MeshStandardMaterial({
      color: appearance.socksColor,
      roughness: 0.85,
      metalness: 0.0,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: appearance.skinTone,
      roughness: 0.58,
      metalness: 0.02,
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: appearance.hairColor,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.bootMat = new THREE.MeshStandardMaterial({
      color: appearance.bootColor,
      roughness: 0.34,
      metalness: 0.18,
    });

    // Grounded contact shadow disc
    const shadowPlane = new THREE.Mesh(
      geos.contactShadow,
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.02;
    this.root.add(shadowPlane);

    // Build scale group
    const hScale = appearance.heightScale ?? 1.0;
    const widthMult =
      appearance.build === 'strong' ? 1.09 : appearance.build === 'lean' ? 0.93 : 1.0;
    this.bodyScaleGroup.scale.set(widthMult, hScale, widthMult);
    this.root.add(this.bodyScaleGroup);

    // Pelvis sits at ~0.92m above ground
    this.pelvis.position.set(0, 0.92, 0);
    this.bodyScaleGroup.add(this.pelvis);

    const pelvisMesh = new THREE.Mesh(geos.pelvis, this.shortsMat);
    pelvisMesh.castShadow = castShadow;
    this.pelvis.add(pelvisMesh);
    this.torsoHideables.push(pelvisMesh);

    // Torso pivot at top of pelvis
    this.torsoPivot.position.set(0, 0.06, 0);
    this.pelvis.add(this.torsoPivot);

    const torsoMesh = new THREE.Mesh(geos.torso, this.jerseyMat);
    torsoMesh.castShadow = castShadow;
    torsoMesh.receiveShadow = true;
    this.torsoPivot.add(torsoMesh);
    this.torsoHideables.push(torsoMesh);

    // Collar accent
    const collar = new THREE.Mesh(geos.collar, this.accentMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.535, 0.01);
    this.torsoPivot.add(collar);
    this.torsoHideables.push(collar);

    // Referee breast pockets & FIFA badge OR player back jersey number
    if (appearance.isReferee) {
      const pocketL = new THREE.Mesh(geos.pocket, this.jerseyMat);
      pocketL.position.set(-0.075, 0.36, 0.128);
      this.torsoPivot.add(pocketL);

      const pocketR = new THREE.Mesh(geos.pocket, this.jerseyMat);
      pocketR.position.set(0.075, 0.36, 0.128);
      this.torsoPivot.add(pocketR);

      const badge = new THREE.Mesh(
        new THREE.BoxGeometry(0.042, 0.052, 0.008),
        this.accentMat,
      );
      badge.position.set(-0.075, 0.37, 0.138);
      this.torsoPivot.add(badge);
      this.torsoHideables.push(pocketL, pocketR, badge);
    } else if (appearance.number !== undefined) {
      this.numberTex = createJerseyNumberTexture(
        appearance.number,
        appearance.jerseyColor,
        appearance.secondaryColor,
      );
      const plateMat = new THREE.MeshStandardMaterial({
        map: this.numberTex,
        roughness: 0.75,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const backPlate = new THREE.Mesh(geos.numberPlate, plateMat);
      backPlate.position.set(0, 0.32, -0.128);
      backPlate.rotation.y = Math.PI;
      this.torsoPivot.add(backPlate);
      this.torsoHideables.push(backPlate);
    }

    // Neck & Head
    const neck = new THREE.Mesh(geos.neck, this.skinMat);
    neck.position.set(0, 0.57, 0);
    neck.castShadow = castShadow;
    this.torsoPivot.add(neck);
    this.headHideables.push(neck);

    this.headGroup.position.set(0, 0.68, 0.01);
    this.torsoPivot.add(this.headGroup);
    this.headHideables.push(this.headGroup);

    const headMesh = new THREE.Mesh(geos.head, this.skinMat);
    headMesh.scale.set(0.92, 1.06, 0.98);
    headMesh.castShadow = castShadow;
    this.headGroup.add(headMesh);

    const jawMesh = new THREE.Mesh(geos.jaw, this.skinMat);
    jawMesh.position.set(0, -0.055, 0.032);
    this.headGroup.add(jawMesh);

    // Hair
    this.hairMesh = new THREE.Mesh(geos.hairCap, this.hairMat);
    this.hairMesh.position.set(0, 0.012, -0.006);
    this.hairMesh.scale.set(0.94, 1.06, 1.0);
    this.headGroup.add(this.hairMesh);

    this.hairSlickMesh = new THREE.Mesh(geos.hairSlick, this.hairMat);
    this.hairSlickMesh.position.set(0, 0.088, 0.01);
    this.headGroup.add(this.hairSlickMesh);
    this.applyHairStyle(appearance.hairStyle);

    // Arms (Left & Right)
    const buildArm = (side: -1 | 1, shoulderGrp: THREE.Group, elbowGrp: THREE.Group) => {
      shoulderGrp.position.set(side * 0.225, 0.455, 0);
      this.torsoPivot.add(shoulderGrp);

      const cap = new THREE.Mesh(geos.shoulderCap, this.jerseyMat);
      cap.castShadow = castShadow;
      shoulderGrp.add(cap);

      const sleeve = new THREE.Mesh(geos.sleeve, this.jerseyMat);
      sleeve.position.set(0, -0.07, 0);
      sleeve.castShadow = castShadow;
      shoulderGrp.add(sleeve);

      const upper = new THREE.Mesh(geos.upperArm, this.skinMat);
      upper.position.set(0, -0.15, 0);
      upper.castShadow = castShadow;
      shoulderGrp.add(upper);

      elbowGrp.position.set(0, -0.27, 0);
      shoulderGrp.add(elbowGrp);

      const fore = new THREE.Mesh(geos.forearm, this.skinMat);
      fore.position.set(0, -0.12, 0);
      fore.castShadow = castShadow;
      elbowGrp.add(fore);

      const hand = new THREE.Mesh(geos.hand, this.skinMat);
      hand.position.set(0, -0.25, 0);
      elbowGrp.add(hand);
    };

    buildArm(-1, this.leftShoulder, this.leftElbow);
    buildArm(1, this.rightShoulder, this.rightElbow);

    // Referee Whistle & Card held in right hand
    this.whistleMesh = new THREE.Mesh(
      geos.whistleBody,
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.88,
        roughness: 0.18,
      }),
    );
    this.whistleMesh.position.set(0, -0.26, 0.03);
    this.whistleMesh.rotation.x = Math.PI / 2;
    this.whistleMesh.visible = Boolean(appearance.isReferee);
    this.rightElbow.add(this.whistleMesh);

    this.cardMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      roughness: 0.35,
      metalness: 0.05,
      emissive: '#422006',
      emissiveIntensity: 0.2,
    });
    this.cardMesh = new THREE.Mesh(geos.card, this.cardMat);
    this.cardMesh.position.set(0, -0.31, 0.02);
    this.cardMesh.visible = false;
    this.rightElbow.add(this.cardMesh);

    // Assistant Referee Signal Flag
    this.flagGroup = new THREE.Group();
    this.flagGroup.position.set(0, -0.25, 0.03);
    this.flagGroup.rotation.x = Math.PI / 2;
    const flagHandleMesh = new THREE.Mesh(
      geos.flagHandle,
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.3 }),
    );
    flagHandleMesh.position.y = 0.22;
    this.flagGroup.add(flagHandleMesh);

    this.flagMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#78350f',
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.75,
    });
    const flagCloth = new THREE.Mesh(geos.flagCloth, this.flagMat);
    flagCloth.position.set(0, 0.35, 0.19);
    flagCloth.rotation.y = Math.PI / 2;
    this.flagGroup.add(flagCloth);
    this.flagGroup.visible = Boolean(appearance.isAssistantRef);
    this.rightElbow.add(this.flagGroup);

    // Legs (Left & Right)
    const buildLeg = (side: -1 | 1, hipGrp: THREE.Group, kneeGrp: THREE.Group) => {
      hipGrp.position.set(side * 0.092, -0.05, 0);
      this.pelvis.add(hipGrp);

      const shorts = new THREE.Mesh(geos.shortsLeg, this.shortsMat);
      shorts.position.set(0, -0.1, 0);
      shorts.castShadow = castShadow;
      hipGrp.add(shorts);

      const thigh = new THREE.Mesh(geos.thigh, this.skinMat);
      thigh.position.set(0, -0.21, 0);
      thigh.castShadow = castShadow;
      hipGrp.add(thigh);

      kneeGrp.position.set(0, -0.41, 0);
      hipGrp.add(kneeGrp);

      const cuff = new THREE.Mesh(geos.sockCuff, this.accentMat);
      cuff.position.set(0, -0.04, 0);
      kneeGrp.add(cuff);

      const shin = new THREE.Mesh(geos.shin, this.socksMat);
      shin.position.set(0, -0.21, 0);
      shin.castShadow = castShadow;
      kneeGrp.add(shin);

      // Football Boot
      const bootGroup = new THREE.Group();
      bootGroup.position.set(0, -0.425, 0.035);
      kneeGrp.add(bootGroup);

      const bootUpper = new THREE.Mesh(geos.bootUpper, this.bootMat);
      bootUpper.castShadow = castShadow;
      bootGroup.add(bootUpper);

      const bootToe = new THREE.Mesh(geos.bootToe, this.bootMat);
      bootToe.position.set(0, -0.008, 0.09);
      bootToe.scale.set(1.0, 0.65, 1.15);
      bootGroup.add(bootToe);
    };

    buildLeg(-1, this.leftHip, this.leftKnee);
    buildLeg(1, this.rightHip, this.rightKnee);
  }

  private applyHairStyle(style: HumanAppearance['hairStyle']): void {
    if (!this.hairMesh || !this.hairSlickMesh) return;
    this.hairMesh.visible = style !== 'bald';
    this.hairSlickMesh.visible = style === 'slick' || style === 'short';
    if (style === 'buzz') {
      this.hairMesh.scale.set(0.93, 1.03, 0.99);
    } else if (style === 'short') {
      this.hairMesh.scale.set(0.97, 1.09, 1.03);
      this.hairSlickMesh.scale.set(1.0, 0.7, 0.95);
    } else if (style === 'slick') {
      this.hairMesh.scale.set(0.97, 1.08, 1.04);
      this.hairSlickMesh.scale.set(1.02, 1.15, 1.05);
    }
  }

  public updateAppearance(appearance: Partial<HumanAppearance>): void {
    if (appearance.jerseyColor) this.jerseyMat.color.set(appearance.jerseyColor);
    if (appearance.secondaryColor) this.accentMat.color.set(appearance.secondaryColor);
    if (appearance.shortsColor) this.shortsMat.color.set(appearance.shortsColor);
    if (appearance.socksColor) this.socksMat.color.set(appearance.socksColor);
    if (appearance.skinTone) this.skinMat.color.set(appearance.skinTone);
    if (appearance.hairColor) this.hairMat.color.set(appearance.hairColor);
    if (appearance.bootColor) this.bootMat.color.set(appearance.bootColor);
    if (appearance.hairStyle) this.applyHairStyle(appearance.hairStyle);
    if (appearance.build) {
      const w = appearance.build === 'strong' ? 1.09 : appearance.build === 'lean' ? 0.93 : 1.0;
      this.bodyScaleGroup.scale.set(w, this.bodyScaleGroup.scale.y, w);
    }
  }

  public setFirstPersonMode(isFpp: boolean): void {
    this.headHideables.forEach((obj) => {
      obj.visible = !isFpp;
    });
    this.torsoHideables.forEach((obj) => {
      obj.visible = !isFpp;
    });
  }

  public updatePose(
    dt: number,
    speed: number,
    maxSpeed: number,
    animState: HumanAnimState,
    animTimer = 0,
  ): void {
    this.smoothSpeed = THREE.MathUtils.damp(this.smoothSpeed, speed, 10, dt);
    const normSpeed = Math.min(1, this.smoothSpeed / Math.max(0.1, maxSpeed));

    // Synchronize stride frequency with actual ground speed to prevent foot sliding
    const freq = normSpeed > 0.06 ? 3.8 + normSpeed * 8.2 : 1.5;
    this.stridePhase += dt * freq;

    const swing = Math.sin(this.stridePhase) * (0.1 + normSpeed * 0.8);
    const oppSwing = Math.sin(this.stridePhase + Math.PI) * (0.1 + normSpeed * 0.8);

    // Target joint angles (damped at end of frame for smooth transitions)
    let pelvisY = 0.92;
    let torsoPitch = normSpeed * 0.22;
    let torsoRoll = 0;
    let headYaw = 0;
    let headPitch = 0;

    let lHipX = -0.04;
    let rHipX = 0.04;
    let rHipZ = 0;
    let lKneeX = 0.1;
    let rKneeX = 0.1;

    let lShX = 0.05;
    let rShX = -0.05;
    let lShZ = -0.1;
    let rShZ = 0.1;
    let lElbX = -0.25;
    let rElbX = -0.25;

    let jointLambda = 14;

    if (animState === 'tackle') {
      pelvisY = 0.44;
      torsoPitch = -0.38;
      torsoRoll = -0.18;
      lHipX = -0.95;
      lKneeX = 0.18;
      rHipX = 0.42;
      rKneeX = 1.22;
      lShX = -0.55;
      rShX = 0.48;
      lShZ = -0.28;
      rShZ = 0.28;
      lElbX = -0.45;
      rElbX = -0.45;
      jointLambda = 16;
    } else if (animState === 'dive' || animState === 'dive-left' || animState === 'dive-right') {
      const diveDir = animState === 'dive-left' ? -1 : 1;
      pelvisY = 0.72;
      torsoPitch = 0.08;
      torsoRoll = diveDir * 1.12;
      lHipX = 0.18;
      rHipX = -0.12;
      lKneeX = 0.22;
      rKneeX = 0.35;
      lShX = -2.65;
      rShX = -2.65;
      lShZ = -0.18;
      rShZ = 0.18;
      lElbX = -0.12;
      rElbX = -0.12;
      jointLambda = 15;
    } else if (animState === 'gk-punch') {
      const jumpPhase = Math.sin(Math.min(1, animTimer * 2.4) * Math.PI);
      pelvisY = 0.94 + jumpPhase * 0.36;
      torsoPitch = 0.1;
      lHipX = -0.35;
      rHipX = 0.25;
      lKneeX = 0.65;
      rKneeX = 0.45;
      lShX = -1.2;
      rShX = -2.85;
      lShZ = -0.35;
      rShZ = 0.12;
      lElbX = -0.4;
      rElbX = -0.15;
      jointLambda = 18;
    } else if (animState === 'header') {
      const jump = Math.sin(Math.min(1, animTimer * 2.2) * Math.PI);
      pelvisY = 0.93 + jump * 0.34;
      torsoPitch = -0.18 + (1 - Math.min(1, animTimer * 2.0)) * 0.52;
      headPitch = 0.28;
      lHipX = -0.28;
      rHipX = 0.22;
      lKneeX = 0.52;
      rKneeX = 0.48;
      lShX = -0.45;
      rShX = -0.45;
      lShZ = -0.58;
      rShZ = 0.58;
      lElbX = -0.65;
      rElbX = -0.65;
      jointLambda = 18;
    } else if (animState === 'throw') {
      const t = Math.min(1, animTimer * 2.2);
      const fwd = 1 - t;
      pelvisY = 0.91;
      torsoPitch = -0.22 + fwd * 0.42;
      lHipX = -0.24;
      rHipX = 0.28;
      lKneeX = 0.16;
      rKneeX = 0.14;
      lShX = -2.55 + fwd * 1.15;
      rShX = -2.55 + fwd * 1.15;
      lShZ = -0.12;
      rShZ = 0.12;
      lElbX = -1.05 + fwd * 0.75;
      rElbX = -1.05 + fwd * 0.75;
      jointLambda = 18;
    } else if (normSpeed > 0.06) {
      // Natural walking / running / sprinting kinematics
      const bounce = Math.abs(Math.sin(this.stridePhase)) * normSpeed * 0.055;
      pelvisY = 0.92 - normSpeed * 0.03 + bounce;
      lHipX = swing;
      rHipX = oppSwing;
      lKneeX = Math.max(0.08, -Math.cos(this.stridePhase) * (0.32 + normSpeed * 0.88));
      rKneeX = Math.max(0.08, -Math.cos(this.stridePhase + Math.PI) * (0.32 + normSpeed * 0.88));
      lShX = oppSwing * 0.82;
      rShX = swing * 0.82;
      lShZ = -0.08;
      rShZ = 0.08;
      lElbX = -(0.32 + normSpeed * 0.78);
      rElbX = -(0.32 + normSpeed * 0.78);
    } else {
      // Athletic ready idle breathing
      const breath = Math.sin(this.stridePhase) * 0.016;
      pelvisY = 0.92 + breath * 0.35;
      torsoPitch = 0.04 + breath;
    }

    if (animState === 'waiting') {
      const scan = Math.sin(this.stridePhase * 0.75 + this.lookSeed);
      const tilt = Math.sin(this.stridePhase * 0.45 + this.lookSeed * 1.7);
      headYaw = scan * 0.42;
      headPitch = tilt * 0.08;
      torsoRoll = Math.sin(this.stridePhase * 0.35 + this.lookSeed) * 0.03;
      lShZ = -0.18;
      rShZ = 0.18;
      lElbX = -0.55;
      rElbX = -0.55;
    }

    // Action overlays blended smoothly with damping
    this.cardMesh.visible = false;

    if (animState === 'pass') {
      const k = Math.sin(Math.min(1, animTimer * 3.6) * Math.PI);
      rHipX = -k * 0.72;
      rHipZ = -k * 0.24;
      rKneeX = 0.28 + (1 - k) * 0.35;
      lKneeX = 0.24;
      lShX = -k * 0.42;
      rShX = k * 0.3;
      lShZ = -0.24;
      rShZ = 0.22;
      torsoPitch = 0.14 - k * 0.12;
      jointLambda = 20;
    } else if (animState === 'kick') {
      const k = Math.sin(Math.min(1, animTimer * 3.2) * Math.PI);
      rHipX = -k * 1.18;
      rKneeX = (1 - k) * 0.72;
      lKneeX = 0.25;
      lShX = -k * 0.78;
      rShX = k * 0.45;
      lShZ = -0.32;
      rShZ = 0.24;
      torsoPitch = 0.18 - k * 0.28;
      torsoRoll = -k * 0.14;
      jointLambda = 20;
    } else if (animState === 'volley') {
      const k = Math.sin(Math.min(1, animTimer * 2.8) * Math.PI);
      pelvisY = 0.88 + k * 0.1;
      torsoPitch = -0.24;
      torsoRoll = -0.42 * k;
      rHipX = -k * 1.38;
      rHipZ = -k * 0.48;
      rKneeX = 0.15;
      lShZ = -0.62;
      rShZ = 0.45;
      jointLambda = 20;
    } else if (animState === 'whistle') {
      rShX = -1.35;
      rShZ = -0.22;
      rElbX = -1.65;
    } else if (animState === 'card-yellow' || animState === 'card-red') {
      this.cardMesh.visible = true;
      this.cardMat.color.set(animState === 'card-yellow' ? '#facc15' : '#ef4444');
      this.cardMat.emissive.set(animState === 'card-yellow' ? '#713f12' : '#7f1d1d');
      rShX = -2.75;
      rShZ = 0.12;
      rElbX = -0.18;
    } else if (animState === 'celebrate') {
      const cheer = Math.sin(this.stridePhase * 2.2) * 0.2;
      pelvisY = 0.94 + Math.abs(Math.sin(this.stridePhase * 1.4)) * 0.12;
      lShX = -2.4 + cheer;
      rShX = -2.4 - cheer;
      lShZ = -0.35;
      rShZ = 0.35;
      lElbX = -0.2;
      rElbX = -0.2;
    } else if (animState === 'flag-offside') {
      rShX = -3.05;
      rShZ = 0.08;
      rElbX = -0.05;
      this.flagMat.color.set('#facc15');
    } else if (animState === 'flag-throw-home' || animState === 'flag-throw-away') {
      rShX = -2.1;
      rShZ = animState === 'flag-throw-home' ? -0.65 : 0.65;
      rElbX = -0.1;
      this.flagMat.color.set('#facc15');
    } else if (animState === 'flag-corner') {
      rShX = -0.75;
      rShZ = 0.35;
      rElbX = -0.15;
      this.flagMat.color.set('#f97316');
    } else if (animState === 'flag-goalkick') {
      rShX = -1.55;
      rShZ = 0.05;
      rElbX = -0.05;
      this.flagMat.color.set('#facc15');
    } else if (animState === 'flag-foul') {
      const wave = Math.sin(this.stridePhase * 5.0) * 0.35;
      rShX = -2.8;
      rShZ = 0.25 + wave;
      rElbX = -0.1;
      this.flagMat.color.set('#ef4444');
    } else if (animState === 'var-signal') {
      // Iconic FIFA VAR TV rectangle sign traced in front of chest, then decisive arm point
      const cycle = Math.max(0, animTimer);
      if (cycle > 0.35) {
        const phase = (cycle * 3.8) % 1;
        const rectW = Math.sin(phase * Math.PI * 2) * 0.28;
        const rectH = Math.cos(phase * Math.PI * 2) * 0.22;
        pelvisY = 0.92;
        torsoPitch = 0.03;
        headPitch = -0.04;
        lShX = -1.35 + rectH;
        rShX = -1.35 + rectH;
        lShZ = -0.22 - Math.abs(rectW);
        rShZ = 0.22 + Math.abs(rectW);
        lElbX = -1.15;
        rElbX = -1.15;
      } else {
        // Point decisively onto the pitch
        pelvisY = 0.92;
        torsoPitch = 0.06;
        rShX = -1.55;
        rShZ = 0.12;
        rElbX = -0.18;
        lShX = -0.15;
        lElbX = -0.35;
      }
      jointLambda = 16;
    }

    this.leftHip.rotation.x = THREE.MathUtils.damp(this.leftHip.rotation.x, lHipX, jointLambda, dt);
    this.rightHip.rotation.x = THREE.MathUtils.damp(this.rightHip.rotation.x, rHipX, jointLambda, dt);
    this.rightHip.rotation.z = THREE.MathUtils.damp(this.rightHip.rotation.z, rHipZ, jointLambda, dt);
    this.leftKnee.rotation.x = THREE.MathUtils.damp(this.leftKnee.rotation.x, lKneeX, jointLambda, dt);
    this.rightKnee.rotation.x = THREE.MathUtils.damp(this.rightKnee.rotation.x, rKneeX, jointLambda, dt);

    this.leftShoulder.rotation.x = THREE.MathUtils.damp(this.leftShoulder.rotation.x, lShX, jointLambda, dt);
    this.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rightShoulder.rotation.x, rShX, jointLambda, dt);
    this.leftShoulder.rotation.z = THREE.MathUtils.damp(this.leftShoulder.rotation.z, lShZ, jointLambda, dt);
    this.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rightShoulder.rotation.z, rShZ, jointLambda, dt);
    this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, lElbX, jointLambda, dt);
    this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, rElbX, jointLambda, dt);

    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, headYaw, 6, dt);
    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, headPitch, 6, dt);
    this.pelvis.position.y = THREE.MathUtils.damp(this.pelvis.position.y, pelvisY, 14, dt);
    this.torsoPivot.rotation.x = THREE.MathUtils.damp(this.torsoPivot.rotation.x, torsoPitch, 12, dt);
    this.torsoPivot.rotation.z = THREE.MathUtils.damp(this.torsoPivot.rotation.z, torsoRoll, 12, dt);
  }

  public dispose(): void {
    this.jerseyMat.dispose();
    this.accentMat.dispose();
    this.shortsMat.dispose();
    this.socksMat.dispose();
    this.skinMat.dispose();
    this.hairMat.dispose();
    this.bootMat.dispose();
    this.cardMat.dispose();
    this.flagMat.dispose();
    this.numberTex?.dispose();
  }
}
