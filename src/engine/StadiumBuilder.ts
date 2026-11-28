import * as THREE from 'three';
import { GraphicsQuality, LightingMode, StadiumConfig, TeamConfig } from '../types/game';
import {
  createGoalNetTexture,
  createLedBoardTexture,
  createPitchTexture,
  GRASS_OUTER_LENGTH,
  GRASS_OUTER_WIDTH,
  PITCH_LENGTH,
  PITCH_WIDTH,
} from './textures';

export interface StadiumBuildResult {
  group: THREE.Group;
  floodlightMaterials: THREE.MeshStandardMaterial[];
  ledBoardMaterial: THREE.MeshStandardMaterial;
  varScreenMaterial: THREE.MeshStandardMaterial;
  varMonitorPosition: THREE.Vector3;
  update: (elapsed: number, excitement: number) => void;
  triggerGoalNetRipple: (side: -1 | 1) => void;
  dispose: () => void;
}

export function buildStadium(
  config: StadiumConfig,
  homeTeam: TeamConfig,
  awayTeam: TeamConfig,
  lighting: LightingMode,
  quality: GraphicsQuality,
  maxAnisotropy: number,
): StadiumBuildResult {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const floodlightMaterials: THREE.MeshStandardMaterial[] = [];

  // 1. Exterior Ground / Parkland Horizon (prevents floating void)
  const outerGroundGeo = new THREE.PlaneGeometry(520, 520);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: lighting === 'night' ? '#0b1320' : '#263829',
    roughness: 0.96,
    metalness: 0.0,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.18;
  outerGround.receiveShadow = true;
  group.add(outerGround);
  disposables.push(outerGroundGeo, outerGroundMat);

  // 2. Stadium Track / Technical Apron
  const apronGeo = new THREE.PlaneGeometry(144, 104);
  const apronMat = new THREE.MeshStandardMaterial({
    color: config.trackColor,
    roughness: 0.88,
    metalness: 0.04,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  apron.receiveShadow = true;
  group.add(apron);
  disposables.push(apronGeo, apronMat);

  // 3. Regulation Pitch Turf + Markings
  const pitchTex = createPitchTexture(config.turfPattern, maxAnisotropy);
  const pitchGeo = new THREE.PlaneGeometry(GRASS_OUTER_LENGTH, GRASS_OUTER_WIDTH);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0.0;
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);
  disposables.push(pitchTex, pitchGeo, pitchMat);

  // 4. Goals (Posts, Crossbars, Support Stanchions, Woven Nets)
  const netTex = createGoalNetTexture();
  const postMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.28,
    metalness: 0.35,
  });
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    color: '#ffffff',
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  disposables.push(netTex, postMat, netMat);

  const netGroups: { left: THREE.Group; right: THREE.Group } = {
    left: new THREE.Group(),
    right: new THREE.Group(),
  };

  const buildGoal = (side: -1 | 1) => {
    const goalGroup = new THREE.Group();
    const xLine = (PITCH_LENGTH / 2) * side;
    const halfW = 3.66; // 7.32m wide
    const height = 2.44;
    const depth = 2.15;
    const dir = side; // points outward behind goal line

    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, height, 12);
    const barGeo = new THREE.CylinderGeometry(0.06, 0.06, halfW * 2 + 0.12, 12);
    const stanchionGeo = new THREE.CylinderGeometry(0.035, 0.035, depth, 8);
    const backPostGeo = new THREE.CylinderGeometry(0.035, 0.035, height, 8);
    disposables.push(postGeo, barGeo, stanchionGeo, backPostGeo);

    // Left & right upright posts
    [-halfW, halfW].forEach((zPos) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(xLine, height / 2, zPos);
      post.castShadow = true;
      goalGroup.add(post);

      // Top rear support
      const topBar = new THREE.Mesh(stanchionGeo, postMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(xLine + dir * (depth / 2), height, zPos);
      goalGroup.add(topBar);

      // Ground rear support
      const botBar = new THREE.Mesh(stanchionGeo, postMat);
      botBar.rotation.z = Math.PI / 2;
      botBar.position.set(xLine + dir * (depth / 2), 0.04, zPos);
      goalGroup.add(botBar);

      // Back upright
      const backPost = new THREE.Mesh(backPostGeo, postMat);
      backPost.position.set(xLine + dir * depth, height / 2, zPos);
      goalGroup.add(backPost);
    });

    // Crossbar
    const crossbar = new THREE.Mesh(barGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(xLine, height, 0);
    crossbar.castShadow = true;
    goalGroup.add(crossbar);

    // Back top & bottom crossbars
    const backTop = new THREE.Mesh(barGeo, postMat);
    backTop.rotation.x = Math.PI / 2;
    backTop.position.set(xLine + dir * depth, height, 0);
    goalGroup.add(backTop);

    const backBot = new THREE.Mesh(barGeo, postMat);
    backBot.rotation.x = Math.PI / 2;
    backBot.position.set(xLine + dir * depth, 0.04, 0);
    goalGroup.add(backBot);

    // Net Group (for impact ripple)
    const netContainer = side === -1 ? netGroups.left : netGroups.right;
    netContainer.position.set(xLine + dir * (depth / 2), height / 2, 0);

    const backNetGeo = new THREE.PlaneGeometry(halfW * 2, height);
    const topNetGeo = new THREE.PlaneGeometry(depth, halfW * 2);
    const sideNetGeo = new THREE.PlaneGeometry(depth, height);
    disposables.push(backNetGeo, topNetGeo, sideNetGeo);

    const backNet = new THREE.Mesh(backNetGeo, netMat);
    backNet.position.set(dir * (depth / 2), 0, 0);
    backNet.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
    netContainer.add(backNet);

    const topNet = new THREE.Mesh(topNetGeo, netMat);
    topNet.position.set(0, height / 2, 0);
    topNet.rotation.x = Math.PI / 2;
    netContainer.add(topNet);

    [-halfW, halfW].forEach((zPos) => {
      const sNet = new THREE.Mesh(sideNetGeo, netMat);
      sNet.position.set(0, 0, zPos);
      netContainer.add(sNet);
    });

    goalGroup.add(netContainer);
    group.add(goalGroup);
  };

  buildGoal(-1);
  buildGoal(1);

  // 5. Corner Flags
  const poleGeo = new THREE.CylinderGeometry(0.022, 0.025, 1.5, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const flagGeo = new THREE.PlaneGeometry(0.45, 0.3, 6, 2);
  const flagMat = new THREE.MeshStandardMaterial({
    color: homeTeam.primaryColor,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  disposables.push(poleGeo, poleMat, flagGeo, flagMat);

  const cornerFlags: THREE.Mesh[] = [];
  const corners = [
    [-PITCH_LENGTH / 2, -PITCH_WIDTH / 2],
    [-PITCH_LENGTH / 2, PITCH_WIDTH / 2],
    [PITCH_LENGTH / 2, -PITCH_WIDTH / 2],
    [PITCH_LENGTH / 2, PITCH_WIDTH / 2],
  ];
  corners.forEach(([cx, cz]) => {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(cx, 0.75, cz);
    pole.castShadow = true;
    group.add(pole);

    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(cx + 0.22, 1.32, cz);
    group.add(flag);
    cornerFlags.push(flag);
  });

  // 6. LED Perimeter Advertising Boards
  const ledTex = createLedBoardTexture(maxAnisotropy);
  const ledBoardMaterial = new THREE.MeshStandardMaterial({
    map: ledTex,
    emissiveMap: ledTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: lighting === 'night' ? 0.65 : 0.15,
    roughness: 0.35,
    metalness: 0.1,
  });
  const ledBackMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.7,
    metalness: 0.4,
  });
  disposables.push(ledTex, ledBoardMaterial, ledBackMat);

  const boardHeight = 1.05;
  const sideBoardGeo = new THREE.BoxGeometry(108, boardHeight, 0.25);
  const endBoardGeo = new THREE.BoxGeometry(0.25, boardHeight, 66);
  disposables.push(sideBoardGeo, endBoardGeo);

  // North & South touchline boards
  [-38.2, 38.2].forEach((zPos) => {
    const board = new THREE.Mesh(sideBoardGeo, [
      ledBackMat,
      ledBackMat,
      ledBackMat,
      ledBackMat,
      ledBoardMaterial,
      ledBoardMaterial,
    ]);
    board.position.set(0, boardHeight / 2, zPos);
    board.castShadow = true;
    group.add(board);
  });

  // East & West goal-line boards (split or placed behind goals)
  [-58.5, 58.5].forEach((xPos) => {
    const board = new THREE.Mesh(endBoardGeo, [
      ledBoardMaterial,
      ledBoardMaterial,
      ledBackMat,
      ledBackMat,
      ledBackMat,
      ledBackMat,
    ]);
    board.position.set(xPos, boardHeight / 2, 0);
    board.castShadow = true;
    group.add(board);
  });

  // 7. Team Dugouts & VAR Pitchside Review Monitor (North Touchline, z = -40)
  const dugoutMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.5,
    metalness: 0.5,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: '#93c5fd',
    transparent: true,
    opacity: 0.38,
    roughness: 0.15,
    metalness: 0.1,
  });
  disposables.push(dugoutMat, canopyMat);

  [-18, 18].forEach((dx, idx) => {
    const dug = new THREE.Group();
    dug.position.set(dx, 0, -40.5);

    const base = new THREE.Mesh(new THREE.BoxGeometry(11, 0.2, 2.2), dugoutMat);
    base.position.y = 0.1;
    dug.add(base);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(11, 2.1, 0.15), canopyMat);
    backWall.position.set(0, 1.15, -1.0);
    dug.add(backWall);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.12, 2.4), canopyMat);
    roof.position.set(0, 2.2, 0.1);
    dug.add(roof);

    // Team-colored seats inside dugout
    const seatColor = idx === 0 ? homeTeam.primaryColor : awayTeam.primaryColor;
    const seatMat = new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.6 });
    const seatGeo = new THREE.BoxGeometry(0.65, 0.45, 0.55);
    disposables.push(seatMat, seatGeo);
    for (let s = 0; s < 8; s++) {
      const seat = new THREE.Mesh(seatGeo, seatMat);
      seat.position.set(-4.2 + s * 1.2, 0.45, -0.35);
      dug.add(seat);
    }

    group.add(dug);
  });

  // VAR Monitor Kiosk at Halfway Touchline
  const varMonitorPosition = new THREE.Vector3(0, 0, -37.2);
  const varGroup = new THREE.Group();
  varGroup.position.copy(varMonitorPosition);
  const varPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 1.35, 10),
    dugoutMat,
  );
  varPedestal.position.y = 0.68;
  varGroup.add(varPedestal);

  const varHood = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, 0.45), dugoutMat);
  varHood.position.set(0, 1.55, 0);
  varGroup.add(varHood);

  const varScreenMaterial = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    emissive: '#0ea5e9',
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });
  const varScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.54), varScreenMaterial);
  varScreen.position.set(0, 1.55, 0.235);
  varGroup.add(varScreen);
  disposables.push(varScreenMaterial);
  group.add(varGroup);

  // 8. Multi-Tiered Grandstands & Roof Structures
  const concreteMat = new THREE.MeshStandardMaterial({
    color: config.concreteColor,
    roughness: 0.9,
    metalness: 0.05,
  });
  const seatBaseMat = new THREE.MeshStandardMaterial({
    color: config.seatPrimary,
    roughness: 0.72,
    metalness: 0.04,
  });
  const seatAccentMat = new THREE.MeshStandardMaterial({
    color: config.seatSecondary,
    roughness: 0.72,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: config.roofStyle === 'nordic-timber' ? '#3f2e21' : '#e2e8f0',
    roughness: 0.55,
    metalness: config.roofStyle === 'nordic-timber' ? 0.1 : 0.45,
    side: THREE.DoubleSide,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.4,
    metalness: 0.7,
  });
  disposables.push(concreteMat, seatBaseMat, seatAccentMat, roofMat, steelMat);

  // Spectator InstancedMesh data collector
  const crowdPositions: { x: number; y: number; z: number; rotY: number; color: THREE.Color }[] = [];
  const spectatorPalette = [
    new THREE.Color(homeTeam.primaryColor),
    new THREE.Color(homeTeam.secondaryColor),
    new THREE.Color(awayTeam.primaryColor),
    new THREE.Color('#cbd5e1'),
    new THREE.Color('#334155'),
    new THREE.Color('#f59e0b'),
  ];

  const crowdStride = quality === 'high' ? 1 : quality === 'medium' ? 2 : 3;

  const buildStandSide = (
    length: number,
    distFromCenter: number,
    rotY: number,
    tiers: number,
    rowsPerTier: number,
  ) => {
    const standGroup = new THREE.Group();
    standGroup.rotation.y = rotY;

    let currentDist = distFromCenter;
    let currentY = 1.2;

    for (let t = 0; t < tiers; t++) {
      const tierDepth = rowsPerTier * 1.15;
      const tierHeight = rowsPerTier * 0.65;

      // Sloped concrete deck via wedge/stepped blocks
      for (let r = 0; r < rowsPerTier; r++) {
        const rowZ = -(currentDist + r * 1.15);
        const rowY = currentY + r * 0.65;

        // Seat step block
        const stepGeo = new THREE.BoxGeometry(length, 0.65, 1.2);
        const stepMat = r % 4 === 0 ? seatAccentMat : seatBaseMat;
        const step = new THREE.Mesh(stepGeo, stepMat);
        step.position.set(0, rowY, rowZ);
        step.receiveShadow = true;
        standGroup.add(step);
        disposables.push(stepGeo);

        // Populate spectators along this row
        if (r % crowdStride === 0) {
          const seatSpacing = quality === 'high' ? 1.55 : quality === 'medium' ? 2.1 : 2.8;
          const count = Math.floor((length - 4) / seatSpacing);
          for (let c = 0; c < count; c++) {
            // Deterministic pseudo-random occupancy (~86% full)
            const hash = Math.abs(Math.sin((c + 1) * 12.9898 + (r + 1) * 78.233 + t * 37.7));
            if ((hash % 1) < 0.86) {
              const localX = -length / 2 + 2 + c * seatSpacing + ((hash * 13) % 0.3);
              const cosR = Math.cos(rotY);
              const sinR = Math.sin(rotY);
              const wx = localX * cosR + rowZ * sinR;
              const wz = -localX * sinR + rowZ * cosR;
              const colorIdx = Math.floor((hash * 100) % spectatorPalette.length);
              crowdPositions.push({
                x: wx,
                y: rowY + 0.55,
                z: wz,
                rotY,
                color: spectatorPalette[colorIdx],
              });
            }
          }
        }
      }

      // Rear fascia / concourse wall
      const backWallGeo = new THREE.BoxGeometry(length + 1, tierHeight + 3.2, 1.4);
      const backWall = new THREE.Mesh(backWallGeo, concreteMat);
      backWall.position.set(0, currentY + tierHeight / 2 + 0.5, -(currentDist + tierDepth + 0.7));
      standGroup.add(backWall);
      disposables.push(backWallGeo);

      currentDist += tierDepth + 1.8;
      currentY += tierHeight + 2.2;
    }

    // Roof canopy (for metropolis and nordic styles)
    if (config.roofStyle !== 'bowl-open') {
      const canopyDepth = currentDist - distFromCenter + 8;
      const canopyGeo = new THREE.BoxGeometry(length + 4, 0.55, canopyDepth);
      const canopy = new THREE.Mesh(canopyGeo, roofMat);
      canopy.position.set(
        0,
        currentY + 4.2,
        -(distFromCenter + canopyDepth / 2 - 4),
      );
      canopy.rotation.x = 0.08;
      canopy.castShadow = quality === 'high';
      standGroup.add(canopy);
      disposables.push(canopyGeo);

      // Steel support columns along rear
      const colGeo = new THREE.CylinderGeometry(0.45, 0.55, currentY + 4.5, 8);
      disposables.push(colGeo);
      for (let x = -length / 2 + 6; x <= length / 2 - 6; x += 22) {
        const col = new THREE.Mesh(colGeo, steelMat);
        col.position.set(x, (currentY + 4.5) / 2, -(currentDist + 0.5));
        standGroup.add(col);
      }

      // Roof-mounted floodlight strip
      const lightStripGeo = new THREE.BoxGeometry(length * 0.7, 0.45, 0.8);
      const lightStripMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#e0f2fe',
        emissiveIntensity: lighting === 'night' ? 3.2 : 0.2,
        roughness: 0.2,
      });
      const strip = new THREE.Mesh(lightStripGeo, lightStripMat);
      strip.position.set(0, currentY + 3.1, -(distFromCenter - 1.5));
      standGroup.add(strip);
      floodlightMaterials.push(lightStripMat);
      disposables.push(lightStripGeo, lightStripMat);
    }

    group.add(standGroup);
  };

  const tierCount = config.id === 'metropolis' ? 3 : 2;
  const rowsPerTier = config.id === 'nordic' ? 8 : 10;

  // North & South Main Stands
  buildStandSide(120, 44, 0, tierCount, rowsPerTier);
  buildStandSide(120, 44, Math.PI, tierCount, rowsPerTier);
  // East & West End Stands
  buildStandSide(80, 64, Math.PI / 2, tierCount, rowsPerTier);
  buildStandSide(80, 64, -Math.PI / 2, tierCount, rowsPerTier);

  // Corner Bowls / Floodlight Pylons
  const cornerCoords = [
    [-68, -48],
    [68, -48],
    [-68, 48],
    [68, 48],
  ];
  const pylonGeo = new THREE.CylinderGeometry(0.7, 1.15, 42, 10);
  const headFrameGeo = new THREE.BoxGeometry(8.5, 4.6, 1.2);
  const floodPanelGeo = new THREE.PlaneGeometry(7.6, 3.8);
  const floodPanelMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: '#e0f2fe',
    emissiveIntensity: lighting === 'night' ? 4.5 : 0.3,
    roughness: 0.15,
  });
  floodlightMaterials.push(floodPanelMat);
  disposables.push(pylonGeo, headFrameGeo, floodPanelGeo, floodPanelMat);

  cornerCoords.forEach(([px, pz]) => {
    // Corner concrete enclosure wall
    const cornerWallGeo = new THREE.CylinderGeometry(16, 16, 16, 12);
    const cornerWall = new THREE.Mesh(cornerWallGeo, concreteMat);
    cornerWall.position.set(px, 8, pz);
    group.add(cornerWall);
    disposables.push(cornerWallGeo);

    // Towering Floodlight Pylon
    const pylonGroup = new THREE.Group();
    pylonGroup.position.set(px * 1.06, 0, pz * 1.06);
    pylonGroup.lookAt(0, 12, 0);

    const mast = new THREE.Mesh(pylonGeo, steelMat);
    mast.position.y = 21;
    pylonGroup.add(mast);

    const head = new THREE.Mesh(headFrameGeo, steelMat);
    head.position.set(0, 42.5, 0);
    head.rotation.x = 0.35;
    pylonGroup.add(head);

    const panel = new THREE.Mesh(floodPanelGeo, floodPanelMat);
    panel.position.set(0, 42.3, 0.65);
    panel.rotation.x = 0.35;
    pylonGroup.add(panel);

    group.add(pylonGroup);
  });

  // 9. Instanced Animated Crowd
  const totalCrowd = crowdPositions.length;
  const crowdGeo = new THREE.CapsuleGeometry(0.22, 0.42, 4, 6);
  const crowdMat = new THREE.MeshStandardMaterial({
    roughness: 0.85,
    metalness: 0.02,
  });
  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, totalCrowd);
  crowdMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < totalCrowd; i++) {
    const p = crowdPositions[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 0.92 + (i % 5) * 0.04, 1);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);
    crowdMesh.setColorAt(i, p.color);
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();
  group.add(crowdMesh);
  disposables.push(crowdGeo, crowdMat);

  // 10. Distant Horizon Skyline Silhouettes (so horizon looks rich beyond stadium)
  const skylineGeo = new THREE.BoxGeometry(1, 1, 1);
  const skylineMat = new THREE.MeshStandardMaterial({
    color: lighting === 'night' ? '#0f172a' : '#475569',
    roughness: 0.9,
  });
  const skylineMesh = new THREE.InstancedMesh(skylineGeo, skylineMat, 64);
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2;
    const dist = 165 + ((i * 29) % 55);
    const h = 10 + ((i * 47) % 34);
    const w = 10 + ((i * 19) % 16);
    dummy.position.set(Math.cos(ang) * dist, h / 2 - 0.2, Math.sin(ang) * dist);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    skylineMesh.setMatrixAt(i, dummy.matrix);
  }
  skylineMesh.instanceMatrix.needsUpdate = true;
  skylineMesh.computeBoundingSphere();
  group.add(skylineMesh);
  disposables.push(skylineGeo, skylineMat);

  // Animation state for goal nets & crowd wave
  let leftNetImpulse = 0;
  let rightNetImpulse = 0;
  let lastCrowdTick = 0;
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();

  const update = (elapsed: number, excitement: number) => {
    // Flutter corner flags gently
    cornerFlags.forEach((flag, idx) => {
      flag.rotation.y = Math.sin(elapsed * 4.5 + idx) * 0.28;
    });

    // Goal net ripple decay
    if (leftNetImpulse > 0.001) {
      leftNetImpulse = Math.max(0, leftNetImpulse - 0.025);
      netGroups.left.scale.set(1 + Math.sin(elapsed * 28) * leftNetImpulse * 0.14, 1, 1);
    } else {
      netGroups.left.scale.set(1, 1, 1);
    }
    if (rightNetImpulse > 0.001) {
      rightNetImpulse = Math.max(0, rightNetImpulse - 0.025);
      netGroups.right.scale.set(1 + Math.sin(elapsed * 28) * rightNetImpulse * 0.14, 1, 1);
    } else {
      netGroups.right.scale.set(1, 1, 1);
    }

    // Subtle animated crowd cheering (throttled to ~20Hz for Android performance)
    if (elapsed - lastCrowdTick > 0.05 && totalCrowd > 0) {
      lastCrowdTick = elapsed;
      const amp = 0.04 + excitement * 0.22;
      const step = Math.max(1, Math.floor(totalCrowd / 240));
      const offset = Math.floor(elapsed * 60) % step;
      for (let i = offset; i < totalCrowd; i += step) {
        crowdMesh.getMatrixAt(i, _mat);
        _mat.decompose(_pos, _quat, _scale);
        const base = crowdPositions[i].y;
        const hop = Math.max(0, Math.sin(elapsed * (3.5 + excitement * 5.0) + i * 0.7)) * amp;
        _pos.y = base + hop;
        _mat.compose(_pos, _quat, _scale);
        crowdMesh.setMatrixAt(i, _mat);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const triggerGoalNetRipple = (side: -1 | 1) => {
    if (side === -1) leftNetImpulse = 1.0;
    else rightNetImpulse = 1.0;
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return {
    group,
    floodlightMaterials,
    ledBoardMaterial,
    varScreenMaterial,
    varMonitorPosition,
    update,
    triggerGoalNetRipple,
    dispose,
  };
}
