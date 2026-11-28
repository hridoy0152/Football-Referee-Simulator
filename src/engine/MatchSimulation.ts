import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import {
  ActiveIncident,
  AssistantFlagSignal,
  AssistantSignalReport,
  BroadcastCameraId,
  CameraMode,
  InputState,
  MatchConfig,
  MatchHudSnapshot,
  MatchPhase,
  MinimapEntity,
  NearestPlayerInfo,
  RefereeCustomization,
} from '../types/game';
import { REFEREE_KIT_COLORS, SKIN_TONES } from '../data/gameData';
import { HumanAnimState, HumanCharacter } from './HumanCharacter';
import { PassMomentMeta, RecordedMatchFrame, ReplaySystem } from './ReplaySystem';
import {
  createContactShadowTexture,
  createFootballTexture,
  PITCH_LENGTH,
  PITCH_WIDTH,
} from './textures';

interface SimPlayer {
  id: string;
  name: string;
  number: number;
  team: 'home' | 'away';
  role: 'GK' | 'DEF' | 'MID' | 'FWD';
  baseX: number;
  baseZ: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  maxSpeed: number;
  animState: HumanAnimState;
  animTimer: number;
  yellowCards: number;
  redCard: boolean;
  sentOff: boolean;
  tackleCooldown: number;
  stamina: number;
  actionLockTimer: number;
  decisionTimer: number;
  reactionTimer: number;
  dribblePhase: number;
  character: HumanCharacter;
}

interface SimAssistantRef {
  id: string;
  name: string;
  side: 'north' | 'south';
  zLine: number;
  xMin: number;
  xMax: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  maxSpeed: number;
  signal: AssistantFlagSignal;
  signalTimer: number;
  animState: HumanAnimState;
  animTimer: number;
  character: HumanCharacter;
}

const HOME_NAMES = [
  'Alvarez', 'Silva', 'Mendes', 'Keller', 'Vidal', 'Moreno',
  'Costa', 'Rojas', 'Becker', 'Sato', 'Diallo',
];
const AWAY_NAMES = [
  'Meyer', 'Lindqvist', 'Torres', 'Kone', 'Bauer', 'Novak',
  'Rossi', 'Larsen', 'Diaz', 'Mensah', 'Petrov',
];

const FORMATION_SLOTS: { role: 'GK' | 'DEF' | 'MID' | 'FWD'; x: number; z: number; num: number }[] = [
  { role: 'GK', x: -50.6, z: 0, num: 1 },
  { role: 'DEF', x: -34, z: -18, num: 2 },
  { role: 'DEF', x: -37, z: -6.5, num: 4 },
  { role: 'DEF', x: -37, z: 6.5, num: 5 },
  { role: 'DEF', x: -34, z: 18, num: 3 },
  { role: 'MID', x: -16, z: -14, num: 8 },
  { role: 'MID', x: -20, z: 0, num: 6 },
  { role: 'MID', x: -16, z: 14, num: 10 },
  { role: 'FWD', x: -4, z: -16, num: 11 },
  { role: 'FWD', x: -2, z: 0, num: 9 },
  { role: 'FWD', x: -4, z: 16, num: 7 },
];

// Reusable scratch vectors (zero GC in loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _target = new THREE.Vector3();
const _refTarget = new THREE.Vector3();
const _avoid = new THREE.Vector3();
const _predBall = new THREE.Vector3();
const _playFocus = new THREE.Vector3();

export class MatchSimulation {
  public readonly group = new THREE.Group();
  public readonly players: SimPlayer[] = [];
  public readonly assistants: SimAssistantRef[] = [];
  public readonly refereeChar: HumanCharacter;
  public readonly replay = new ReplaySystem();

  public readonly refPos = new THREE.Vector3(-4, 0, 14);
  public refYaw = Math.atan2(4, -14);
  public refLookYaw = Math.atan2(4, -14);
  public refLookYawOffset = 0;
  public refPitch = -0.14;
  public refVel = new THREE.Vector3();
  public refStamina = 100;
  public refIsSprinting = false;
  public refSpeedLabel: MatchHudSnapshot['refSpeedLabel'] = 'IDLE';
  public refAnimState: HumanAnimState = 'idle';
  public refAnimTimer = 0;
  private refDiagZSign: -1 | 1 = 1;
  private refSmoothDiagZ = 1;
  private refPlayDirX = 1;
  private refPatrolPhase = 0;
  private readonly smoothRefTarget = new THREE.Vector3(-4, 0, 14);

  public readonly ballMesh: THREE.Mesh;
  public readonly ballShadow: THREE.Mesh;
  public readonly ballPos = new THREE.Vector3(0, 0.115, 0);
  public readonly ballVel = new THREE.Vector3(0, 0, 0);
  private readonly ballSpin = new THREE.Vector3(0, 0, 0);
  private ballRadius = 0.115;
  private lastTouchTeam: 'home' | 'away' = 'home';
  private lastBallKicker: SimPlayer | null = null;
  private ballCarrier: SimPlayer | null = null;
  private kickCooldown = 0;
  private transitionTimer = 0;
  private prevPossessionTeam: 'home' | 'away' = 'home';
  private setPieceType: 'none' | 'throw-in' | 'corner' | 'goalkick' | 'freekick' = 'none';
  private pendingSetPieceKind: 'throw-in' | 'corner' | 'goalkick' | 'freekick' = 'freekick';
  private setPieceTeam: 'home' | 'away' = 'home';
  private setPieceTaker: SimPlayer | null = null;
  private readonly setPiecePos = new THREE.Vector3();
  private setPieceWaitTimer = 0;

  public phase: MatchPhase = 'pre-kickoff';
  public half: 1 | 2 = 1;
  public addedTimeMinutes = 1;
  public matchClockSeconds = 0;
  public homeScore = 0;
  public awayScore = 0;
  public homeYellow = 0;
  public awayYellow = 0;
  public homeRed = 0;
  public awayRed = 0;
  public foulsCalled = 0;
  public correctCalls = 0;
  public totalCalls = 0;
  public distanceCoveredMeters = 0;
  public positioningScore = 92;
  public excitement = 0.25;

  public activeIncident: ActiveIncident | null = null;
  public varNotification: MatchHudSnapshot['varNotification'] = null;
  private varNotificationTimer = 0;
  public assistantSignals: AssistantSignalReport[] = [];
  public lastCallBanner: MatchHudSnapshot['lastCallBanner'] = null;

  private bannerTimer = 0;
  private phaseTimer = 0;
  private incidentCooldown = 4.0;
  private pendingStopType: 'manual' | 'foul' | 'offside' | 'out-of-play' | 'var' = 'manual';
  private pendingGoalCheck: { side: -1 | 1; valid: boolean } | null = null;
  private outOfPlayRestartPos = new THREE.Vector3();
  private outOfPlayTeam: 'home' | 'away' = 'home';

  private trainingScore = 100;
  private trainingPrompt = '';
  private drillTimer = 0;
  private offsideDetected: { team: 'home' | 'away'; x: number; z: number } | null = null;
  private currentOffsideLineX = 0;
  private currentAttackerLineX = 0;
  private currentDefenderZ = 0;
  private currentAttackerZ = 0;
  private lastForwardPassMeta: {
    time: number;
    team: 'home' | 'away';
    meta: PassMomentMeta;
  } | null = null;

  // VAR Monitor Approach & Return State
  private readonly varMonitorSpot = new THREE.Vector3(0, 0, -35.6);
  private readonly varMonitorLookAt = new THREE.Vector3(0, 1.55, -37.2);
  private readonly varReturnTarget = new THREE.Vector3(-4, 0, 14);
  private varPhaseTimer = 0;
  private varMonitorArrivalPause = 0;
  private pendingPostVarPhase: 'stopped' | 'pre-kickoff' | 'penalty-setup' = 'stopped';
  private pendingPostVarBanner: {
    text: string;
    tone: NonNullable<MatchHudSnapshot['lastCallBanner']>['tone'];
  } | null = null;

  private readonly positioningRing: THREE.Mesh;
  private readonly offsideLineMesh: THREE.Mesh;
  private readonly attackerLineMesh: THREE.Mesh;
  private readonly defenderMarkerMesh: THREE.Mesh;
  private readonly attackerMarkerMesh: THREE.Mesh;
  private readonly contactShadowTex: THREE.CanvasTexture;
  private readonly ballTex: THREE.CanvasTexture;
  private readonly sound: SoundEngine;
  private readonly config: MatchConfig;
  private onGoalNetRipple?: (side: -1 | 1) => void;

  public ambientOnly = false;

  constructor(
    config: MatchConfig,
    refCustom: RefereeCustomization,
    sound: SoundEngine,
    maxAnisotropy: number,
    ambientOnly = false,
    onGoalNetRipple?: (side: -1 | 1) => void,
  ) {
    this.config = config;
    this.sound = sound;
    this.ambientOnly = ambientOnly;
    this.onGoalNetRipple = onGoalNetRipple;

    this.contactShadowTex = createContactShadowTexture();
    this.ballTex = createFootballTexture(maxAnisotropy);

    // Football mesh
    const ballGeo = new THREE.SphereGeometry(this.ballRadius, 24, 18);
    const ballMat = new THREE.MeshStandardMaterial({
      map: this.ballTex,
      roughness: 0.38,
      metalness: 0.05,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.position.copy(this.ballPos);
    this.group.add(this.ballMesh);

    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.45),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.015;
    this.group.add(this.ballShadow);

    // Diagonal Positioning Guide Ring on turf
    this.positioningRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.35, 32),
      new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.positioningRing.rotation.x = -Math.PI / 2;
    this.positioningRing.position.y = 0.025;
    this.positioningRing.visible = !ambientOnly;
    this.group.add(this.positioningRing);

    // Virtual VAR Offside Line (2nd-last Defender Line — Red)
    this.offsideLineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, PITCH_WIDTH),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.offsideLineMesh.rotation.x = -Math.PI / 2;
    this.offsideLineMesh.position.y = 0.036;
    this.offsideLineMesh.visible = false;
    this.group.add(this.offsideLineMesh);

    // Virtual VAR Attacker Line (Farthest Attacker — Cyan/Amber)
    this.attackerLineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, PITCH_WIDTH),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.attackerLineMesh.rotation.x = -Math.PI / 2;
    this.attackerLineMesh.position.y = 0.038;
    this.attackerLineMesh.visible = false;
    this.group.add(this.attackerLineMesh);

    // Pitch Highlight Rings under the exact Defender & Attacker defining the lines
    this.defenderMarkerMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.88, 28),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.defenderMarkerMesh.rotation.x = -Math.PI / 2;
    this.defenderMarkerMesh.position.y = 0.04;
    this.defenderMarkerMesh.visible = false;
    this.group.add(this.defenderMarkerMesh);

    this.attackerMarkerMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.88, 28),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.attackerMarkerMesh.rotation.x = -Math.PI / 2;
    this.attackerMarkerMesh.position.y = 0.04;
    this.attackerMarkerMesh.visible = false;
    this.group.add(this.attackerMarkerMesh);

    // Main Referee Character
    const kit = REFEREE_KIT_COLORS[refCustom.kitColor];
    this.refereeChar = new HumanCharacter(
      {
        jerseyColor: kit.hex,
        secondaryColor: kit.accent,
        shortsColor: '#09090b',
        socksColor: '#09090b',
        skinTone: refCustom.skinTone,
        hairStyle: refCustom.hairStyle,
        hairColor: refCustom.hairColor,
        bootColor: refCustom.bootColor,
        isReferee: true,
        build: refCustom.build,
        heightScale: 1.0,
      },
      this.contactShadowTex,
      true,
    );
    this.refereeChar.root.position.copy(this.refPos);
    this.refereeChar.root.rotation.y = this.refYaw;
    this.group.add(this.refereeChar.root);

    // Spawn 2 AI Touchline Assistant Referees + 22 Players
    this.spawnAssistants(kit.hex, kit.accent);
    this.spawnTeams();
    this.resetForKickoff('home');

    if (ambientOnly) {
      this.phase = 'live';
      this.ballCarrier = this.players[9];
    } else if (config.mode === 'training') {
      this.setupTrainingMode();
    } else {
      this.showBanner('BLOW WHISTLE TO START MATCH', 'info', 4.5);
    }
  }

  private spawnAssistants(kitHex: string, accentHex: string): void {
    const arConfigs: {
      id: string;
      name: string;
      side: 'north' | 'south';
      zLine: number;
      xMin: number;
      xMax: number;
      startX: number;
      yaw: number;
    }[] = [
      {
        id: 'ar-north',
        name: 'AR1 (North)',
        side: 'north',
        zLine: -35.1,
        xMin: 0,
        xMax: PITCH_LENGTH / 2,
        startX: 28,
        yaw: 0,
      },
      {
        id: 'ar-south',
        name: 'AR2 (South)',
        side: 'south',
        zLine: 35.1,
        xMin: -PITCH_LENGTH / 2,
        xMax: 0,
        startX: -28,
        yaw: Math.PI,
      },
    ];

    arConfigs.forEach((cfg, idx) => {
      const char = new HumanCharacter(
        {
          jerseyColor: kitHex,
          secondaryColor: accentHex,
          shortsColor: '#09090b',
          socksColor: '#09090b',
          skinTone: SKIN_TONES[(idx * 2 + 1) % SKIN_TONES.length].hex,
          hairStyle: idx === 0 ? 'short' : 'buzz',
          hairColor: '#1e1b18',
          bootColor: '#111827',
          isAssistantRef: true,
          heightScale: 0.99,
        },
        this.contactShadowTex,
        true,
      );

      const ar: SimAssistantRef = {
        id: cfg.id,
        name: cfg.name,
        side: cfg.side,
        zLine: cfg.zLine,
        xMin: cfg.xMin,
        xMax: cfg.xMax,
        pos: new THREE.Vector3(cfg.startX, 0, cfg.zLine),
        vel: new THREE.Vector3(),
        yaw: cfg.yaw,
        maxSpeed: 7.4,
        signal: 'none',
        signalTimer: 0,
        animState: 'waiting',
        animTimer: 0,
        character: char,
      };
      char.root.position.copy(ar.pos);
      char.root.rotation.y = ar.yaw;
      this.group.add(char.root);
      this.assistants.push(ar);
    });
  }

  private spawnTeams(): void {
    const hairStyles: ('short' | 'buzz' | 'slick')[] = ['short', 'buzz', 'slick'];
    const hairCols = ['#141414', '#3b2416', '#6b4226', '#c7a454'];

    const createTeam = (side: 'home' | 'away') => {
      const teamCfg = side === 'home' ? this.config.homeTeam : this.config.awayTeam;
      const names = side === 'home' ? HOME_NAMES : AWAY_NAMES;
      const dir = side === 'home' ? 1 : -1;

      FORMATION_SLOTS.forEach((slot, idx) => {
        const isGk = slot.role === 'GK';
        const skin = SKIN_TONES[(idx * 3 + (side === 'away' ? 2 : 0)) % SKIN_TONES.length].hex;
        const hairStyle = hairStyles[(idx + (side === 'away' ? 1 : 0)) % hairStyles.length];
        const hairColor = hairCols[(idx * 2) % hairCols.length];

        const char = new HumanCharacter(
          {
            jerseyColor: isGk ? teamCfg.gkColor : teamCfg.primaryColor,
            secondaryColor: teamCfg.secondaryColor,
            shortsColor: teamCfg.shortsColor,
            socksColor: teamCfg.socksColor,
            skinTone: skin,
            hairStyle,
            hairColor,
            bootColor: idx % 3 === 0 ? '#f8fafc' : idx % 3 === 1 ? '#facc15' : '#0f172a',
            number: slot.num,
            heightScale: isGk ? 1.04 : 0.96 + (idx % 4) * 0.02,
          },
          this.contactShadowTex,
          idx % 2 === 0,
        );

        const baseX = slot.x * dir;
        const baseZ = slot.z * dir;
        const speedBase =
          slot.role === 'GK' ? 5.6 : slot.role === 'DEF' ? 6.8 : slot.role === 'MID' ? 7.3 : 7.8;
        const paceFactor = 0.9 + (teamCfg.pace / 100) * 0.16;

        const player: SimPlayer = {
          id: `${side}-${slot.num}`,
          name: names[idx],
          number: slot.num,
          team: side,
          role: slot.role,
          baseX,
          baseZ,
          pos: new THREE.Vector3(baseX, 0, baseZ),
          vel: new THREE.Vector3(),
          yaw: dir === 1 ? Math.PI / 2 : -Math.PI / 2,
          maxSpeed: speedBase * paceFactor,
          animState: 'waiting',
          animTimer: 0,
          yellowCards: 0,
          redCard: false,
          sentOff: false,
          tackleCooldown: 0,
          stamina: 100,
          actionLockTimer: 0,
          decisionTimer: Math.random() * 0.16,
          reactionTimer: 0,
          dribblePhase: Math.random() * Math.PI * 2,
          character: char,
        };

        char.root.position.copy(player.pos);
        char.root.rotation.y = player.yaw;
        this.group.add(char.root);
        this.players.push(player);
      });
    };

    createTeam('home');
    createTeam('away');
  }

  private setupTrainingMode(): void {
    this.phase = 'live';
    const drill = this.config.trainingDrill ?? 'positioning';
    if (drill === 'positioning') {
      this.trainingPrompt = 'Observe the AI Referee Diagonal Positioning System & call incidents.';
    } else if (drill === 'fouls') {
      this.trainingPrompt = 'Watch live tackles: blow whistle for fouls, show Yellow/Red cards, or Play On.';
      this.incidentCooldown = 2.0;
    } else {
      this.trainingPrompt = 'Watch Assistant Referee flags & use VAR Check + Virtual Offside Line to confirm!';
      this.incidentCooldown = 2.5;
    }
  }

  public resetForKickoff(kickoffTeam: 'home' | 'away', preserveRefPos = false): void {
    this.ballPos.set(0, this.ballRadius, 0);
    this.ballVel.set(0, 0, 0);
    this.ballSpin.set(0, 0, 0);
    this.ballCarrier = null;
    this.lastBallKicker = null;
    this.setPieceType = 'none';
    this.setPieceTaker = null;
    this.kickCooldown = 0.4;
    this.clearAssistantSignals();

    this.players.forEach((p) => {
      if (p.sentOff) return;
      const dir = p.team === 'home' ? 1 : -1;
      let kx = p.baseX * 0.72;
      let kz = p.baseZ * 0.85;
      if (p.role === 'FWD' && p.number === 9 && p.team === kickoffTeam) {
        kx = -0.6 * dir;
        kz = 0;
      } else if (dir === 1 && kx > -1.8) {
        kx = -3.8;
      } else if (dir === -1 && kx < 1.8) {
        kx = 3.8;
      }
      p.pos.set(kx, 0, kz);
      p.vel.set(0, 0, 0);
      p.animState = 'waiting';
      p.animTimer = 0;
      p.actionLockTimer = 0;
      p.stamina = 100;
      p.yaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      p.character.root.position.copy(p.pos);
      p.character.root.rotation.y = p.yaw;
    });

    if (!this.ambientOnly && !preserveRefPos) {
      this.refPos.set(-4, 0, 14);
      this.refVel.set(0, 0, 0);
      this.refYaw = Math.atan2(4, -14);
      this.refLookYaw = this.refYaw;
      this.refLookYawOffset = 0;
      this.refDiagZSign = 1;
      this.refSmoothDiagZ = 1;
      this.refPlayDirX = kickoffTeam === 'home' ? 1 : -1;
      this.refPatrolPhase = 0;
      this.smoothRefTarget.set(-4, 0, 14);
      this.refereeChar.root.position.copy(this.refPos);
      this.refereeChar.root.rotation.y = this.refYaw;
    }
  }

  public updateRefereeCustomization(refCustom: RefereeCustomization): void {
    const kit = REFEREE_KIT_COLORS[refCustom.kitColor];
    this.refereeChar.updateAppearance({
      jerseyColor: kit.hex,
      secondaryColor: kit.accent,
      skinTone: refCustom.skinTone,
      hairStyle: refCustom.hairStyle,
      hairColor: refCustom.hairColor,
      bootColor: refCustom.bootColor,
      build: refCustom.build,
    });
    this.assistants.forEach((ar) =>
      ar.character.updateAppearance({
        jerseyColor: kit.hex,
        secondaryColor: kit.accent,
      }),
    );
  }

  public showBanner(
    text: string,
    tone: NonNullable<MatchHudSnapshot['lastCallBanner']>['tone'],
    duration = 3.0,
  ): void {
    this.lastCallBanner = { text, tone };
    this.bannerTimer = duration;
  }

  public adjustAddedTime(delta: number): void {
    this.addedTimeMinutes = THREE.MathUtils.clamp(this.addedTimeMinutes + delta, 0, 12);
    this.showBanner(`ADDED TIME SET TO +${this.addedTimeMinutes} MIN`, 'info', 1.8);
  }

  /**
   * Natural Whistle-Controlled Match System:
   * - From pre-kickoff / halftime -> starts play
   * - From live -> gradual deceleration ('whistle-stopping' -> 'stopped')
   * - From stopped / whistle-stopping -> resumes play ONLY when whistle is blown again
   */
  public blowWhistle(): void {
    if (this.phase === 'fulltime') return;
    if (this.replay.state.active) {
      this.showBanner('COMPLETE OR CLOSE VAR/REPLAY BEFORE RESTART WHISTLE', 'info', 2.2);
      return;
    }

    this.refAnimState = 'whistle';
    this.refAnimTimer = 0.65;

    if (this.phase === 'pre-kickoff') {
      this.sound.playWhistle('kickoff');
      this.phase = 'live';
      this.clearAssistantSignals();
      this.showBanner('KICK-OFF!', 'info', 2.0);
      this.sound.setCrowdActive(true, 0.35);
      return;
    }

    if (this.phase === 'halftime') {
      this.sound.playWhistle('kickoff');
      this.half = 2;
      this.resetForKickoff('away');
      this.phase = 'live';
      this.showBanner('SECOND HALF UNDERWAY', 'info', 2.2);
      return;
    }

    // Second whistle resumes stopped match!
    if (this.phase === 'stopped' || this.phase === 'whistle-stopping') {
      this.sound.playWhistle('short');
      this.resumeFromStoppage();
      return;
    }

    if (this.phase === 'penalty-setup') {
      this.sound.playWhistle('short');
      // Penalty taker executes kick right after referee's whistle!
      const goalSide = this.ballPos.x > 0 ? 1 : -1;
      const targetZ = (Math.random() - 0.5) * 5.6;
      this.ballVel.set(goalSide * 26, 2.0 + Math.random() * 1.6, targetZ * 2.4);
      this.sound.playKick(1.0);
      this.phase = 'live';
      this.activeIncident = null;
      this.showBanner('PENALTY TAKEN!', 'info', 1.8);
      return;
    }

    // First whistle during live play -> smooth natural stop!
    this.sound.playWhistle('foul');
    this.beginWhistleStop('manual');

    if (this.activeIncident && !this.activeIncident.resolved) {
      this.resolveIncidentWithCall('foul');
    } else if (this.offsideDetected) {
      this.callOffside();
    } else if (this.assistantSignals.length > 0) {
      const topSig = this.assistantSignals[0];
      if (topSig.signal === 'offside') {
        this.callOffside();
      } else if (
        topSig.signal === 'throw-in-home' ||
        topSig.signal === 'throw-in-away' ||
        topSig.signal === 'corner-kick' ||
        topSig.signal === 'goal-kick'
      ) {
        this.showBanner(
          `${topSig.label} CONFIRMED — BLOW WHISTLE TO RESTART`,
          'good',
          2.8,
        );
      } else {
        this.showBanner('PLAY STOPPED — BLOW WHISTLE TO RESUME', 'info', 2.6);
      }
    } else {
      this.showBanner('PLAY STOPPED — BLOW WHISTLE TO RESUME', 'info', 2.6);
    }
  }

  private beginWhistleStop(
    stopType: 'manual' | 'foul' | 'offside' | 'out-of-play' | 'var',
  ): void {
    this.pendingStopType = stopType;
    this.ballCarrier = null;
    this.phase = 'whistle-stopping';
    this.phaseTimer = 1.15; // Natural deceleration duration
  }

  public showCard(type: 'yellow' | 'red'): void {
    if (this.phase === 'fulltime' || this.ambientOnly) return;

    this.sound.playCardSnap();
    this.refAnimState = type === 'yellow' ? 'card-yellow' : 'card-red';
    this.refAnimTimer = 1.5;

    let target: SimPlayer | null = null;
    if (this.activeIncident) {
      target =
        this.players.find(
          (p) =>
            p.team === this.activeIncident!.offendingTeam &&
            p.number === this.activeIncident!.offendingPlayerNumber,
        ) ?? null;
    }
    if (!target) {
      target = this.findNearestPlayerToRef(16);
    }

    if (!target) {
      this.showBanner('NO PLAYER WITHIN BOOKING RANGE', 'info', 2.0);
      return;
    }

    // Stop play naturally if still live
    if (this.phase === 'live') {
      this.sound.playWhistle('foul');
      this.beginWhistleStop('foul');
    }

    if (type === 'yellow') {
      target.yellowCards += 1;
      if (target.team === 'home') this.homeYellow += 1;
      else this.awayYellow += 1;

      if (target.yellowCards >= 2) {
        target.redCard = true;
        target.sentOff = true;
        if (target.team === 'home') this.homeRed += 1;
        else this.awayRed += 1;
        this.showBanner(
          `2ND YELLOW -> RED CARD! #${target.number} ${target.name} SENT OFF`,
          'red',
          3.4,
        );
      } else {
        this.showBanner(
          `YELLOW CARD — #${target.number} ${target.name} (${target.team.toUpperCase()})`,
          'yellow',
          3.0,
        );
      }
      this.sound.playCrowdRoar(0.6);
    } else {
      target.redCard = true;
      target.sentOff = true;
      if (target.team === 'home') this.homeRed += 1;
      else this.awayRed += 1;
      this.showBanner(
        `STRAIGHT RED CARD! #${target.number} ${target.name} SENT OFF`,
        'red',
        3.5,
      );
      this.sound.playCrowdRoar(0.85);
    }

    if (this.activeIncident && !this.activeIncident.resolved) {
      const rec = this.activeIncident.recommendedAction;
      const isGood =
        (type === 'yellow' &&
          (rec === 'yellow-card' || rec === 'foul-freekick' || rec === 'penalty')) ||
        (type === 'red' && rec === 'red-card');
      this.recordDecision(isGood);
      this.activeIncident.resolved = true;
      this.foulsCalled += 1;
    }
  }

  public callPlayOn(): void {
    this.clearAssistantSignals();
    if (this.activeIncident && !this.activeIncident.resolved) {
      const isGood = this.activeIncident.recommendedAction === 'play-on';
      this.recordDecision(isGood);
      this.activeIncident.resolved = true;
      this.showBanner(
        isGood ? 'ADVANTAGE / PLAY ON — GOOD CALL!' : 'ADVANTAGE PLAYED',
        isGood ? 'good' : 'info',
        2.3,
      );
      this.activeIncident = null;
    } else {
      this.showBanner('ADVANTAGE — PLAY ON', 'info', 1.6);
    }
  }

  public callOffside(): void {
    if (this.phase === 'fulltime') return;
    if (this.phase === 'live') {
      this.sound.playWhistle('foul');
      this.beginWhistleStop('offside');
    }

    if (this.offsideDetected) {
      this.setOffsideVisuals(
        true,
        this.offsideDetected.x,
        this.lastForwardPassMeta?.meta.attackerLineX ?? this.offsideDetected.x,
        this.lastForwardPassMeta?.meta.defenderZ ?? 0,
        this.offsideDetected.z,
        true,
      );
      this.recordDecision(true);
      this.showBanner('OFFSIDE CALLED — BLOW WHISTLE TO RESTART', 'good', 2.8);
      this.offsideDetected = null;
    } else if (this.activeIncident?.recommendedAction === 'offside') {
      this.recordDecision(true);
      this.activeIncident.resolved = true;
      this.showBanner('OFFSIDE CONFIRMED — BLOW WHISTLE TO RESTART', 'good', 2.6);
    } else {
      this.recordDecision(false);
      this.showBanner('OFFSIDE CALLED — BLOW WHISTLE TO RESTART', 'info', 2.4);
    }
  }

  public callPenalty(): void {
    if (!this.activeIncident || !this.activeIncident.inPenaltyBox) {
      this.showBanner('NO PENALTY BOX INCIDENT TO AWARD', 'info', 2.0);
      return;
    }
    this.sound.playWhistle('foul');
    this.sound.playCrowdRoar(0.9);
    const isGood = this.activeIncident.recommendedAction === 'penalty';
    this.recordDecision(isGood);
    this.activeIncident.resolved = true;
    this.foulsCalled += 1;

    const attackingTeam = this.activeIncident.offendingTeam === 'home' ? 'away' : 'home';
    const goalSide = attackingTeam === 'home' ? 1 : -1;
    const spotX = (PITCH_LENGTH / 2 - 11) * goalSide;

    this.phase = 'penalty-setup';
    this.ballPos.set(spotX, this.ballRadius, 0);
    this.ballVel.set(0, 0, 0);
    this.ballCarrier = null;
    this.showBanner(
      `PENALTY TO ${attackingTeam.toUpperCase()} — BLOW WHISTLE TO TAKE KICK`,
      'yellow',
      3.4,
    );
  }

  public callRestartSetPiece(kind: 'freekick' | 'throw-in' | 'corner' | 'goalkick'): void {
    if (this.phase === 'live') {
      this.sound.playWhistle('foul');
      this.beginWhistleStop('out-of-play');
    } else if (this.phase === 'stopped' || this.phase === 'whistle-stopping') {
      this.pendingStopType = 'out-of-play';
    }
    this.clearAssistantSignals();
    const beneficiary: 'home' | 'away' = this.activeIncident
      ? this.activeIncident.offendingTeam === 'home'
        ? 'away'
        : 'home'
      : this.lastTouchTeam === 'home'
      ? 'away'
      : 'home';
    this.pendingSetPieceKind = kind;
    this.outOfPlayTeam = beneficiary;

    if (kind === 'corner') {
      const side = Math.sign(this.ballPos.x || 1);
      const zSide = Math.sign(this.ballPos.z || 1);
      this.ballPos.set((PITCH_LENGTH / 2 - 0.5) * side, this.ballRadius, (PITCH_WIDTH / 2 - 0.5) * zSide);
      this.showBanner('CORNER KICK AWARDED — BLOW WHISTLE TO RESTART', 'info', 2.6);
    } else if (kind === 'goalkick') {
      const side = Math.sign(this.ballPos.x || 1);
      this.ballPos.set((PITCH_LENGTH / 2 - 5.5) * side, this.ballRadius, 0);
      this.outOfPlayTeam = side > 0 ? 'away' : 'home';
      this.showBanner('GOAL KICK AWARDED — BLOW WHISTLE TO RESTART', 'info', 2.6);
    } else if (kind === 'throw-in') {
      this.ballPos.set(
        THREE.MathUtils.clamp(this.ballPos.x, -PITCH_LENGTH / 2 + 0.8, PITCH_LENGTH / 2 - 0.8),
        this.ballRadius,
        Math.sign(this.ballPos.z || 1) * (PITCH_WIDTH / 2 - 0.15),
      );
      this.showBanner('THROW-IN AWARDED — BLOW WHISTLE TO RESTART', 'info', 2.6);
    } else {
      this.ballPos.set(
        THREE.MathUtils.clamp(this.ballPos.x, -PITCH_LENGTH / 2 + 1.0, PITCH_LENGTH / 2 - 1.0),
        this.ballRadius,
        THREE.MathUtils.clamp(this.ballPos.z, -PITCH_WIDTH / 2 + 1.0, PITCH_WIDTH / 2 - 1.0),
      );
      this.showBanner('FREE KICK AWARDED — BLOW WHISTLE TO RESTART', 'info', 2.6);
    }
    this.ballVel.set(0, 0, 0);
    this.ballSpin.set(0, 0, 0);
    this.ballMesh.position.copy(this.ballPos);
    this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
    this.outOfPlayRestartPos.copy(this.ballPos);
  }

  private setOffsideVisuals(
    visible: boolean,
    defLineX = this.currentOffsideLineX,
    attLineX = this.currentAttackerLineX,
    defZ = this.currentDefenderZ,
    attZ = this.currentAttackerZ,
    isOffside: boolean | null = null,
  ): void {
    this.offsideLineMesh.visible = visible;
    this.attackerLineMesh.visible = visible;
    this.defenderMarkerMesh.visible = visible;
    this.attackerMarkerMesh.visible = visible;
    if (!visible) return;

    this.offsideLineMesh.position.x = defLineX;
    this.attackerLineMesh.position.x = attLineX;
    this.defenderMarkerMesh.position.set(defLineX, 0.04, defZ);
    this.attackerMarkerMesh.position.set(attLineX, 0.04, attZ);

    const attColor = isOffside === true ? '#f59e0b' : '#22d3ee';
    (this.attackerLineMesh.material as THREE.MeshBasicMaterial).color.set(attColor);
    (this.attackerMarkerMesh.material as THREE.MeshBasicMaterial).color.set(attColor);
  }

  // Open VAR Review (with realistic referee run to pitchside monitor) OR Instant Replay
  public openReplayOrVar(isVarReview: boolean): void {
    if (
      this.phase === 'fulltime' ||
      this.ambientOnly ||
      this.phase === 'var-approach' ||
      this.phase === 'var-returning' ||
      this.replay.state.active
    ) {
      return;
    }

    this.computeCurrentOffsideLine();
    this.ballCarrier = null;
    this.ballVel.set(0, 0, 0);
    this.players.forEach((p) => p.vel.set(0, 0, 0));

    const refSpeed = Math.hypot(this.refVel.x, this.refVel.z);

    if (!isVarReview) {
      // Direct Broadcast Replay
      this.phase = 'replay-mode';
      this.replay.startPlayback(
        false,
        this.ballPos,
        this.matchClockSeconds,
        this.ballMesh.rotation.x,
        this.ballMesh.rotation.z,
        this.refPos,
        this.refYaw,
        refSpeed,
        this.refAnimState,
        this.currentOffsideLineX,
        this.currentAttackerLineX,
        this.currentDefenderZ,
        this.currentAttackerZ,
        this.players,
        this.assistants,
        this.activeIncident?.title,
        this.activeIncident?.type ?? null,
        this.activeIncident?.position,
      );
      this.syncReplayOffsideOverlay();
      return;
    }

    // VAR CHECK: Pause match immediately, save live pitch snapshot, and run Main Referee to VAR Monitor!
    this.sound.playWhistle('short');
    this.replay.saveLiveSnapshot(
      this.ballPos,
      this.matchClockSeconds,
      this.ballMesh.rotation.x,
      this.ballMesh.rotation.z,
      this.refPos,
      this.refYaw,
      refSpeed,
      this.refAnimState,
      this.currentOffsideLineX,
      this.currentAttackerLineX,
      this.currentDefenderZ,
      this.currentAttackerZ,
      this.players,
      this.assistants,
    );

    this.phase = 'var-approach';
    this.varPhaseTimer = 0;
    this.varMonitorArrivalPause = 0;
    this.refAnimState = 'move';
    this.refAnimTimer = 0;
    this.showBanner('VAR CHECK — REFEREE RUNNING TO PITCHSIDE MONITOR', 'info', 3.2);
  }

  private enterVarReviewScreen(): void {
    this.phase = 'var-review';
    const refSpeed = Math.hypot(this.refVel.x, this.refVel.z);
    this.replay.startPlayback(
      true,
      this.ballPos,
      this.matchClockSeconds,
      this.ballMesh.rotation.x,
      this.ballMesh.rotation.z,
      this.refPos,
      this.refYaw,
      refSpeed,
      this.refAnimState,
      this.currentOffsideLineX,
      this.currentAttackerLineX,
      this.currentDefenderZ,
      this.currentAttackerZ,
      this.players,
      this.assistants,
      this.activeIncident?.title,
      this.activeIncident?.type ?? null,
      this.activeIncident?.position,
      true,
    );
    this.syncReplayOffsideOverlay();
    this.showBanner('VAR ON-FIELD REVIEW IN PROGRESS', 'info', 2.8);
  }

  private syncReplayOffsideOverlay(): void {
    if (!this.replay.state.showOffsideLine) {
      this.setOffsideVisuals(false);
      return;
    }
    const passFrame = this.replay.getPassFrame();
    if (passFrame && (this.replay.state.frozenAtPass || this.replay.state.currentFrame === this.replay.state.passFrame)) {
      this.setOffsideVisuals(
        true,
        passFrame.offsideLineX,
        passFrame.attackerLineX,
        passFrame.defenderZ,
        passFrame.attackerZ,
        passFrame.passMeta?.isOffsidePass ?? this.replay.state.isOffsidePass,
      );
    } else if (passFrame && this.replay.state.passFrame !== null) {
      this.setOffsideVisuals(
        true,
        passFrame.offsideLineX,
        passFrame.attackerLineX,
        passFrame.defenderZ,
        passFrame.attackerZ,
        passFrame.passMeta?.isOffsidePass ?? this.replay.state.isOffsidePass,
      );
    } else {
      const f = this.replay.clipFrames[this.replay.state.currentFrame];
      if (f) {
        this.setOffsideVisuals(true, f.offsideLineX, f.attackerLineX, f.defenderZ, f.attackerZ, null);
      }
    }
  }

  public jumpToVarPassFrame(): void {
    this.replay.jumpToPassFrame();
    const passFrame = this.replay.getPassFrame();
    const frame =
      passFrame ??
      this.replay.clipFrames[this.replay.state.currentFrame];
    if (frame) {
      this.applyRecordedFrameToScene(frame, 0.016, false);
    }
    this.syncReplayOffsideOverlay();
  }

  public closeReplayOrVar(): void {
    if (!this.replay.state.active) return;
    const wasVarReview = this.replay.state.isVarReview;
    const restored = this.replay.stopPlayback();
    this.setOffsideVisuals(false);

    if (restored) {
      this.applyRecordedFrameToScene(restored, 0.016, true, wasVarReview);
    }

    if (wasVarReview) {
      this.beginVarReturnToPitch(
        'stopped',
        { text: 'VAR REVIEW COMPLETE — BLOW WHISTLE TO RESUME MATCH', tone: 'info' },
      );
    } else {
      // Match stays paused ('stopped') until restart whistle
      this.phase = 'stopped';
      this.showBanner('REPLAY COMPLETE — BLOW WHISTLE TO RESUME MATCH', 'info', 3.2);
    }
  }

  private beginVarReturnToPitch(
    postPhase: 'stopped' | 'pre-kickoff' | 'penalty-setup',
    banner: { text: string; tone: NonNullable<MatchHudSnapshot['lastCallBanner']>['tone'] },
    customReturnTarget?: { x: number; z: number },
  ): void {
    this.pendingPostVarPhase = postPhase;
    this.pendingPostVarBanner = banner;

    if (customReturnTarget) {
      this.varReturnTarget.set(customReturnTarget.x, 0, customReturnTarget.z);
    } else {
      this.varReturnTarget.set(
        THREE.MathUtils.clamp(this.ballPos.x * 0.65, -36, 36),
        0,
        THREE.MathUtils.clamp(this.ballPos.z * 0.45 - 6, -24, 24),
      );
    }

    this.phase = 'var-returning';
    this.varPhaseTimer = 0;
    this.refAnimState = 'var-signal';
    this.refAnimTimer = 1.05;
    this.refVel.set(0, 0, 0);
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
    const inc = this.activeIncident;
    const isPassOffside = this.replay.state.isOffsidePass;
    const restored = this.replay.stopPlayback();
    this.setOffsideVisuals(false);
    if (restored) {
      this.applyRecordedFrameToScene(restored, 0.016, true, true);
    }

    this.varNotification = null;

    if (choice === 'confirm-goal') {
      if (this.pendingGoalCheck) {
        if (this.pendingGoalCheck.side === 1) this.homeScore += 1;
        else this.awayScore += 1;
        this.pendingGoalCheck = null;
      }
      this.recordDecision(isPassOffside !== true);
      this.resetForKickoff(this.lastTouchTeam === 'home' ? 'away' : 'home', true);
      this.sound.playCrowdRoar(1.0);
      this.showBanner('VAR DECISION: GOAL AWARDED!', 'goal', 2.4);
      this.beginVarReturnToPitch(
        'pre-kickoff',
        { text: 'VAR: GOAL AWARDED! BLOW WHISTLE FOR KICK-OFF', tone: 'goal' },
        { x: -4.5, z: 12.5 },
      );
      return;
    }

    if (choice === 'disallow-goal') {
      if (this.pendingGoalCheck) {
        if (this.pendingGoalCheck.side === 1 && this.homeScore > 0) this.homeScore -= 1;
        else if (this.pendingGoalCheck.side === -1 && this.awayScore > 0) this.awayScore -= 1;
        this.pendingGoalCheck = null;
      }
      this.recordDecision(isPassOffside === true || inc?.recommendedAction === 'goal-disallowed');
      if (inc) inc.resolved = true;
      this.activeIncident = null;
      this.offsideDetected = null;
      this.clearAssistantSignals();
      this.showBanner('VAR DECISION: GOAL DISALLOWED!', 'red', 2.4);
      this.beginVarReturnToPitch(
        'stopped',
        { text: 'VAR: GOAL DISALLOWED! BLOW WHISTLE TO RESTART', tone: 'red' },
      );
      return;
    }

    if (choice === 'overturn-clean') {
      const good =
        inc?.recommendedAction === 'play-on' ||
        (inc?.type === 'offside-call' && isPassOffside === false);
      this.recordDecision(good);
      if (inc) inc.resolved = true;
      this.activeIncident = null;
      this.offsideDetected = null;
      this.clearAssistantSignals();
      this.showBanner('VAR DECISION: ONSIDE / PLAY ON', 'good', 2.4);
      this.beginVarReturnToPitch(
        'stopped',
        { text: 'VAR: NO INFRINGEMENT — BLOW WHISTLE TO RESUME', tone: 'good' },
      );
      return;
    }

    if (choice === 'confirm-penalty') {
      const isGood = inc?.recommendedAction === 'penalty' || Boolean(inc?.inPenaltyBox);
      this.recordDecision(isGood);
      if (inc) inc.resolved = true;
      this.foulsCalled += 1;
      const attackingTeam = inc
        ? inc.offendingTeam === 'home'
          ? 'away'
          : 'home'
        : this.lastTouchTeam;
      const goalSide = attackingTeam === 'home' ? 1 : -1;
      const spotX = (PITCH_LENGTH / 2 - 11) * goalSide;
      this.ballPos.set(spotX, this.ballRadius, 0);
      this.ballVel.set(0, 0, 0);
      this.ballCarrier = null;
      this.ballMesh.position.copy(this.ballPos);
      this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
      this.sound.playCrowdRoar(0.85);
      this.showBanner(`VAR DECISION: PENALTY TO ${attackingTeam.toUpperCase()}!`, 'yellow', 2.4);
      this.beginVarReturnToPitch(
        'penalty-setup',
        { text: `PENALTY TO ${attackingTeam.toUpperCase()} — BLOW WHISTLE TO TAKE KICK`, tone: 'yellow' },
        { x: goalSide * 34.5, z: 11.2 },
      );
      return;
    }

    if (choice === 'confirm-red') {
      this.applyCardBooking('red', true);
      this.showBanner('VAR DECISION: DIRECT RED CARD!', 'red', 2.4);
      this.beginVarReturnToPitch(
        'stopped',
        { text: 'VAR: DIRECT RED CARD ISSUED — BLOW WHISTLE TO RESUME', tone: 'red' },
      );
      return;
    }

    if (choice === 'confirm-offside') {
      const good = inc?.recommendedAction === 'offside' || isPassOffside === true;
      this.recordDecision(good);
      if (inc) inc.resolved = true;
      this.offsideDetected = null;
      this.pendingStopType = 'offside';
      this.showBanner('VAR DECISION: OFFSIDE CONFIRMED', 'yellow', 2.4);
      this.beginVarReturnToPitch(
        'stopped',
        { text: 'VAR: OFFSIDE CONFIRMED — BLOW WHISTLE TO RESTART', tone: 'yellow' },
      );
      return;
    }

    // confirm-foul or confirm-original
    if (inc) {
      this.recordDecision(inc.recommendedAction !== 'play-on');
      inc.resolved = true;
      this.foulsCalled += 1;
    }
    this.showBanner('VAR DECISION CONFIRMED', 'good', 2.4);
    this.beginVarReturnToPitch(
      'stopped',
      { text: 'VAR: DECISION CONFIRMED — BLOW WHISTLE TO RESUME', tone: 'good' },
    );
  }

  private applyCardBooking(type: 'yellow' | 'red', skipWhistleStop = false): void {
    this.sound.playCardSnap();
    this.refAnimState = type === 'yellow' ? 'card-yellow' : 'card-red';
    this.refAnimTimer = 1.5;

    let target: SimPlayer | null = null;
    if (this.activeIncident) {
      target =
        this.players.find(
          (p) =>
            p.team === this.activeIncident!.offendingTeam &&
            p.number === this.activeIncident!.offendingPlayerNumber,
        ) ?? null;
    }
    if (!target) {
      target = this.findNearestPlayerToRef(16);
    }
    if (!target) return;

    if (!skipWhistleStop && this.phase === 'live') {
      this.sound.playWhistle('foul');
      this.beginWhistleStop('foul');
    }

    if (type === 'yellow') {
      target.yellowCards += 1;
      if (target.team === 'home') this.homeYellow += 1;
      else this.awayYellow += 1;
      if (target.yellowCards >= 2) {
        target.redCard = true;
        target.sentOff = true;
        if (target.team === 'home') this.homeRed += 1;
        else this.awayRed += 1;
      }
      this.sound.playCrowdRoar(0.6);
    } else {
      target.redCard = true;
      target.sentOff = true;
      if (target.team === 'home') this.homeRed += 1;
      else this.awayRed += 1;
      this.sound.playCrowdRoar(0.85);
    }

    if (this.activeIncident && !this.activeIncident.resolved) {
      const rec = this.activeIncident.recommendedAction;
      const isGood =
        (type === 'yellow' &&
          (rec === 'yellow-card' || rec === 'foul-freekick' || rec === 'penalty')) ||
        (type === 'red' && rec === 'red-card');
      this.recordDecision(isGood);
      this.activeIncident.resolved = true;
      this.foulsCalled += 1;
    }
  }

  public setReplayCamera(cam: BroadcastCameraId): void {
    this.replay.setCamera(cam);
    this.syncReplayOffsideOverlay();
  }

  public toggleReplayMultiScreen(): void {
    this.replay.state.multiScreen = !this.replay.state.multiScreen;
  }

  public toggleReplayOffsideLine(): void {
    this.replay.state.showOffsideLine = !this.replay.state.showOffsideLine;
    this.syncReplayOffsideOverlay();
  }

  private resolveIncidentWithCall(action: 'foul'): void {
    if (!this.activeIncident) return;
    if (action === 'foul') {
      const rec = this.activeIncident.recommendedAction;
      const good = rec !== 'play-on';
      this.recordDecision(good);
      this.foulsCalled += 1;
      this.activeIncident.resolved = true;

      if (this.activeIncident.inPenaltyBox && rec === 'penalty') {
        this.callPenalty();
        return;
      }

      this.showBanner(
        good
          ? `FOUL: #${this.activeIncident.offendingPlayerNumber} ${this.activeIncident.offendingPlayerName} — WHISTLE TO RESUME`
          : 'SOFT FOUL CALLED — WHISTLE TO RESUME',
        good ? 'good' : 'info',
        2.8,
      );
    }
  }

  private recordDecision(correct: boolean): void {
    this.totalCalls += 1;
    if (correct) {
      this.correctCalls += 1;
      this.trainingScore = Math.min(100, this.trainingScore + 6);
    } else {
      this.trainingScore = Math.max(0, this.trainingScore - 8);
    }
  }

  private resumeFromStoppage(): void {
    this.setOffsideVisuals(false);
    this.activeIncident = null;
    this.varNotification = null;
    this.clearAssistantSignals();

    if (this.pendingStopType === 'out-of-play') {
      this.ballPos.copy(this.outOfPlayRestartPos);
      this.ballVel.set(0, 0, 0);
      this.ballSpin.set(0, 0, 0);
      this.ballCarrier = null;
      const kind = this.pendingSetPieceKind;
      const taker =
        kind === 'goalkick'
          ? this.players.find(
              (pl) => pl.team === this.outOfPlayTeam && pl.role === 'GK' && !pl.sentOff,
            ) ?? this.findNearestPlayerToPoint(this.ballPos.x, this.ballPos.z, this.outOfPlayTeam)
          : this.findNearestPlayerToPoint(this.ballPos.x, this.ballPos.z, this.outOfPlayTeam);
      if (taker) {
        this.setPieceType = kind;
        this.setPieceTeam = this.outOfPlayTeam;
        this.setPiecePos.copy(this.ballPos);
        this.setPieceTaker = taker;
        this.setPieceWaitTimer = 1.0;
      }
      this.pendingStopType = 'manual';
    } else if (!this.ballCarrier && this.setPieceType === 'none') {
      // Allow nearest player to smoothly collect the ball naturally instead of snapping
      this.kickCooldown = 0.25;
    }

    this.phase = 'live';
    this.showBanner('MATCH RESUMED', 'info', 1.6);
  }

  private clearAssistantSignals(): void {
    this.assistantSignals = [];
    this.assistants.forEach((ar) => {
      ar.signal = 'none';
      ar.signalTimer = 0;
    });
  }

  private emitAssistantSignal(
    ar: SimAssistantRef,
    signal: AssistantFlagSignal,
    label: string,
    teamBenefiting: 'home' | 'away' | null,
    pos: { x: number; z: number },
  ): void {
    ar.signal = signal;
    ar.signalTimer = 6.0;
    const report: AssistantSignalReport = {
      id: `${ar.id}-${Date.now()}`,
      assistantName: ar.name,
      side: ar.side,
      signal,
      label,
      teamBenefiting,
      position: pos,
      timeRemaining: 6.0,
    };
    this.assistantSignals = [
      report,
      ...this.assistantSignals.filter((s) => s.side !== ar.side),
    ];
  }

  private applyRecordedFrameToScene(
    frame: RecordedMatchFrame,
    dt: number,
    asWaiting = false,
    keepCurrentRefPos = false,
  ): void {
    this.ballPos.set(frame.ballX, frame.ballY, frame.ballZ);
    this.ballMesh.position.copy(this.ballPos);
    this.ballMesh.rotation.x = frame.ballRotX;
    this.ballMesh.rotation.z = frame.ballRotZ;
    this.ballShadow.position.set(frame.ballX, 0.015, frame.ballZ);
    this.ballShadow.scale.setScalar(Math.max(0.4, 1 - frame.ballY * 0.14));

    if (!keepCurrentRefPos) {
      this.refPos.set(frame.refX, 0, frame.refZ);
      this.refYaw = frame.refYaw;
      this.refereeChar.root.position.copy(this.refPos);
      this.refereeChar.root.rotation.y = this.refYaw;
      this.refereeChar.updatePose(
        dt,
        asWaiting ? 0 : frame.refSpeed,
        8.8,
        asWaiting ? 'waiting' : frame.refAnimState,
        0,
      );
    }

    if (this.replay.state.active && this.replay.state.showOffsideLine) {
      this.syncReplayOffsideOverlay();
    }

    for (let i = 0; i < this.players.length && i < frame.players.length; i++) {
      const p = this.players[i];
      const f = frame.players[i];
      p.pos.set(f.x, 0, f.z);
      p.yaw = f.yaw;
      p.character.root.position.copy(p.pos);
      p.character.root.rotation.y = f.yaw;
      p.character.root.visible = f.visible;
      p.character.updatePose(
        dt,
        asWaiting ? 0 : f.speed,
        p.maxSpeed,
        asWaiting ? 'waiting' : f.animState,
        f.animTimer,
      );
    }

    for (let i = 0; i < this.assistants.length && i < frame.assistants.length; i++) {
      const a = this.assistants[i];
      const f = frame.assistants[i];
      a.pos.set(f.x, 0, f.z);
      a.yaw = f.yaw;
      a.character.root.position.copy(a.pos);
      a.character.root.rotation.y = f.yaw;
      a.character.updatePose(
        dt,
        asWaiting ? 0 : f.speed,
        a.maxSpeed,
        asWaiting ? 'waiting' : f.animState,
        f.animTimer,
      );
    }
  }

  public update(
    dt: number,
    input: InputState,
    showPositioningGuide: boolean,
  ): void {
    // Update look offset from touch/mouse drag
    this.refLookYawOffset -= input.lookDeltaX;
    this.refPitch = THREE.MathUtils.clamp(this.refPitch - input.lookDeltaY, -0.75, 0.65);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.lastCallBanner = null;
    }
    if (this.varNotificationTimer > 0) {
      this.varNotificationTimer -= dt;
      if (this.varNotificationTimer <= 0) this.varNotification = null;
    }

    // Update Assistant signal timers
    if (this.assistantSignals.length > 0) {
      this.assistantSignals = this.assistantSignals
        .map((s) => ({ ...s, timeRemaining: s.timeRemaining - dt }))
        .filter((s) => s.timeRemaining > 0);
    }

    this.excitement = Math.max(0.2, this.excitement - dt * 0.08);
    this.sound.setCrowdActive(!this.ambientOnly, this.excitement);

    // Handle active Replay / VAR Playback Mode
    if (this.replay.state.active) {
      const frame = this.replay.advancePlayback(dt);
      if (frame) {
        this.applyRecordedFrameToScene(frame, dt, false);
      }
      return;
    }

    // Realistic Main Referee Run to Pitchside VAR Monitor
    if (this.phase === 'var-approach') {
      this.positioningRing.visible = false;
      this.updateWaitingPlayers(dt);
      this.updateAssistantReferees(dt, true);
      this.updateVarApproach(dt);
      return;
    }

    // Realistic Main Referee VAR Signal & Return onto Pitch
    if (this.phase === 'var-returning') {
      this.positioningRing.visible = false;
      this.updateWaitingPlayers(dt);
      this.updateAssistantReferees(dt, true);
      this.updateVarReturn(dt);
      return;
    }

    // Update Automatic Main Referee AI Positioning
    if (!this.ambientOnly) {
      this.updateAutomaticReferee(dt, showPositioningGuide);
    } else {
      this.positioningRing.visible = false;
    }

    // Natural Whistle Deceleration Phase
    if (this.phase === 'whistle-stopping') {
      this.phaseTimer -= dt;
      this.updateDeceleratingStop(dt);
      this.updateAssistantReferees(dt, true);
      if (this.phaseTimer <= 0) {
        this.phase = 'stopped';
        this.ballVel.set(0, 0, 0);
        this.players.forEach((p) => p.vel.set(0, 0, 0));
      }
      return;
    }

    // Paused / Stopped / Pre-kickoff / Halftime / Penalty-Setup: Players naturally stand, wait & look around!
    if (
      this.phase === 'stopped' ||
      this.phase === 'pre-kickoff' ||
      this.phase === 'halftime' ||
      this.phase === 'fulltime' ||
      this.phase === 'penalty-setup'
    ) {
      this.updateWaitingPlayers(dt);
      this.updateAssistantReferees(dt, true);
      return;
    }

    // Goal celebration (then waits in pre-kickoff for Referee's restart whistle!)
    if (this.phase === 'goal-celebration') {
      this.phaseTimer -= dt;
      this.updatePlayersCelebration(dt);
      this.updateAssistantReferees(dt, true);
      if (this.phaseTimer <= 0) {
        this.resetForKickoff(this.lastTouchTeam === 'home' ? 'away' : 'home');
        this.phase = 'pre-kickoff';
        this.showBanner('BLOW WHISTLE TO RESTART MATCH', 'info', 4.0);
      }
      return;
    }

    // Advance Match Clock during live play
    if (!this.ambientOnly && this.config.mode !== 'training') {
      const realHalfSec = this.config.halfDurationMinutes * 60;
      const scale = (45 * 60) / realHalfSec;
      this.matchClockSeconds += dt * scale;

      if (this.half === 1 && this.matchClockSeconds >= 45 * 60) {
        this.matchClockSeconds = 45 * 60;
        this.phase = 'halftime';
        this.sound.playWhistle('fulltime');
        this.showBanner('HALF-TIME — BLOW WHISTLE FOR 2ND HALF', 'info', 5.0);
        return;
      }
      if (this.half === 2 && this.matchClockSeconds >= 90 * 60) {
        this.matchClockSeconds = 90 * 60;
        this.phase = 'fulltime';
        this.sound.playWhistle('fulltime');
        this.sound.playCrowdRoar(0.95);
        this.showBanner('FULL-TIME!', 'goal', 6.0);
        return;
      }
    }

    if (this.activeIncident && !this.activeIncident.resolved) {
      this.activeIncident.timeRemaining -= dt;
      if (this.activeIncident.timeRemaining <= 0) {
        if (this.activeIncident.recommendedAction !== 'play-on') {
          this.recordDecision(false);
        }
        this.activeIncident = null;
      }
    }

    if (this.config.mode === 'training' && !this.ambientOnly) {
      this.updateTrainingDrills(dt);
    }

    // Live simulation
    this.kickCooldown = Math.max(0, this.kickCooldown - dt);
    this.incidentCooldown = Math.max(0, this.incidentCooldown - dt);
    this.updateBallPhysics(dt);
    this.updatePlayersAI(dt);
    this.updateAssistantReferees(dt, false);
    this.updateSentOffPlayers(dt);

    // Record live 3D frame for VAR & Replay
    if (!this.ambientOnly) {
      this.computeCurrentOffsideLine();
      const refSpd = Math.hypot(this.refVel.x, this.refVel.z);
      this.replay.recordStep(
        dt,
        this.matchClockSeconds,
        this.ballPos,
        this.ballMesh.rotation.x,
        this.ballMesh.rotation.z,
        this.refPos,
        this.refYaw,
        refSpd,
        this.refAnimState,
        this.currentOffsideLineX,
        this.currentAttackerLineX,
        this.currentDefenderZ,
        this.currentAttackerZ,
        this.players,
        this.assistants,
      );
    }
  }

  private updateVarApproach(dt: number): void {
    this.varPhaseTimer += dt;
    const dx = this.varMonitorSpot.x - this.refPos.x;
    const dz = this.varMonitorSpot.z - this.refPos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.5 && this.varPhaseTimer < 6.0) {
      const dirX = dx / dist;
      const dirZ = dz / dist;

      // Avoid colliding with stationary players on the way to the touchline monitor
      _avoid.set(0, 0, 0);
      for (const p of this.players) {
        if (p.sentOff) continue;
        const pdx = this.refPos.x - p.pos.x;
        const pdz = this.refPos.z - p.pos.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd > 0.001 && pd < 1.8) {
          const push = (1.8 - pd) / 1.8;
          _avoid.x += (pdx / pd) * push * 5.0;
          _avoid.z += (pdz / pd) * push * 5.0;
        }
      }

      const runSpeed = THREE.MathUtils.clamp(dist * 1.45, 7.2, 13.0);
      const desiredVx = dirX * runSpeed + _avoid.x;
      const desiredVz = dirZ * runSpeed + _avoid.z;
      this.refVel.x = THREE.MathUtils.damp(this.refVel.x, desiredVx, 8.5, dt);
      this.refVel.z = THREE.MathUtils.damp(this.refVel.z, desiredVz, 8.5, dt);
      this.refPos.x = THREE.MathUtils.clamp(this.refPos.x + this.refVel.x * dt, -54.5, 54.5);
      this.refPos.z = THREE.MathUtils.clamp(this.refPos.z + this.refVel.z * dt, -36.2, 36.0);

      const spd = Math.hypot(this.refVel.x, this.refVel.z);
      this.distanceCoveredMeters += spd * dt;
      this.refSpeedLabel = spd > 6.6 ? 'SPRINT' : 'JOG';

      if (spd > 0.4) {
        const moveYaw = Math.atan2(this.refVel.x, this.refVel.z);
        let diff = moveYaw - this.refYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.refYaw += diff * Math.min(1, dt * 10);
        this.refLookYaw = this.refYaw;
      }

      this.refereeChar.root.position.copy(this.refPos);
      this.refereeChar.root.rotation.y = this.refYaw;
      this.refAnimState = 'move';
      this.refereeChar.updatePose(dt, spd, 9.2, 'move', 0);
      return;
    }

    // Arrived at pitchside VAR Monitor: stop smoothly, face screen & open VAR Review!
    this.refVel.x = THREE.MathUtils.damp(this.refVel.x, 0, 12, dt);
    this.refVel.z = THREE.MathUtils.damp(this.refVel.z, 0, 12, dt);
    this.refSpeedLabel = 'IDLE';

    const monitorYaw = Math.atan2(
      this.varMonitorLookAt.x - this.refPos.x,
      this.varMonitorLookAt.z - this.refPos.z,
    );
    let diff = monitorYaw - this.refYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.refYaw += diff * Math.min(1, dt * 12);
    this.refLookYaw = this.refYaw;

    this.refereeChar.root.position.copy(this.refPos);
    this.refereeChar.root.rotation.y = this.refYaw;
    this.refAnimState = 'var-signal';
    this.refereeChar.updatePose(dt, 0, 9.2, 'var-signal', 0.5);

    this.varMonitorArrivalPause += dt;
    if (this.varMonitorArrivalPause >= 0.45) {
      this.enterVarReviewScreen();
    }
  }

  private updateVarReturn(dt: number): void {
    this.varPhaseTimer += dt;
    this.refAnimTimer = Math.max(0, this.refAnimTimer - dt);

    // Phase 1 (0..0.95s): Face the pitch at the touchline & perform VAR TV signal + decision point
    if (this.varPhaseTimer < 0.95) {
      this.refVel.set(0, 0, 0);
      this.refSpeedLabel = 'IDLE';
      const pitchYaw = Math.atan2(
        this.varReturnTarget.x - this.refPos.x,
        this.varReturnTarget.z - this.refPos.z,
      );
      let diff = pitchYaw - this.refYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.refYaw += diff * Math.min(1, dt * 10);
      this.refLookYaw = this.refYaw;
      this.refereeChar.root.position.copy(this.refPos);
      this.refereeChar.root.rotation.y = this.refYaw;
      this.refAnimState = 'var-signal';
      this.refereeChar.updatePose(dt, 0, 9.2, 'var-signal', Math.max(0, 1.0 - this.varPhaseTimer));
      return;
    }

    // Phase 2: Jog smoothly back onto the pitch, then hold paused for restart whistle
    const dx = this.varReturnTarget.x - this.refPos.x;
    const dz = this.varReturnTarget.z - this.refPos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.75 && this.varPhaseTimer < 4.8) {
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const jogSpd = THREE.MathUtils.clamp(dist * 1.4, 5.8, 10.2);
      this.refVel.x = THREE.MathUtils.damp(this.refVel.x, dirX * jogSpd, 8, dt);
      this.refVel.z = THREE.MathUtils.damp(this.refVel.z, dirZ * jogSpd, 8, dt);
      this.refPos.x = THREE.MathUtils.clamp(this.refPos.x + this.refVel.x * dt, -54.5, 54.5);
      this.refPos.z = THREE.MathUtils.clamp(this.refPos.z + this.refVel.z * dt, -36.2, 36.0);

      const spd = Math.hypot(this.refVel.x, this.refVel.z);
      this.distanceCoveredMeters += spd * dt;
      this.refSpeedLabel = spd > 6.6 ? 'SPRINT' : 'JOG';

      if (spd > 0.4) {
        const moveYaw = Math.atan2(this.refVel.x, this.refVel.z);
        let diff = moveYaw - this.refYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.refYaw += diff * Math.min(1, dt * 9);
        this.refLookYaw = this.refYaw;
      }

      this.refereeChar.root.position.copy(this.refPos);
      this.refereeChar.root.rotation.y = this.refYaw;
      this.refAnimState = 'move';
      this.refereeChar.updatePose(dt, spd, 9.2, 'move', 0);
      return;
    }

    // Reached pitch position -> keep match paused until manual whistle!
    this.refVel.set(0, 0, 0);
    this.refSpeedLabel = 'IDLE';
    this.refAnimState = 'waiting';
    this.phase = this.pendingPostVarPhase;
    if (this.pendingPostVarBanner) {
      this.showBanner(this.pendingPostVarBanner.text, this.pendingPostVarBanner.tone, 3.6);
      this.pendingPostVarBanner = null;
    }
  }

  private computeCurrentOffsideLine(): void {
    const attackingDir = this.lastTouchTeam === 'home' ? 1 : -1;
    const defTeam = this.lastTouchTeam === 'home' ? 'away' : 'home';

    let bestDef1: SimPlayer | null = null;
    let bestDef2: SimPlayer | null = null;
    let d1 = -Infinity;
    let d2 = -Infinity;

    let bestAtt: SimPlayer | null = null;
    let attMax = -Infinity;

    for (const p of this.players) {
      if (p.sentOff) continue;
      if (p.team === defTeam) {
        const proj = p.pos.x * attackingDir;
        if (proj > d1) {
          d2 = d1;
          bestDef2 = bestDef1;
          d1 = proj;
          bestDef1 = p;
        } else if (proj > d2) {
          d2 = proj;
          bestDef2 = p;
        }
      } else {
        const proj = p.pos.x * attackingDir;
        if (proj > attMax) {
          attMax = proj;
          bestAtt = p;
        }
      }
    }

    const defLineProj = Math.max(d2 > -Infinity ? d2 : 48, this.ballPos.x * attackingDir);
    this.currentOffsideLineX = defLineProj * attackingDir;
    this.currentDefenderZ = bestDef2?.pos.z ?? 0;
    this.currentAttackerLineX = bestAtt ? bestAtt.pos.x : this.ballPos.x;
    this.currentAttackerZ = bestAtt?.pos.z ?? this.ballPos.z;
  }

  /**
   * Intelligent FIFA Diagonal Positioning System for Main Referee:
   * - Continuously tracks ball position, velocity & predicts next play / pass target
   * - Evaluates player positions, active duels, defensive lines & penalty areas
   * - Uses smooth lateral hysteresis (never snaps across Z=0) & dynamic viewing distances
   * - Steers tangentially around players & ball lanes to avoid collisions or getting trapped
   * - Keeps active micro-positioning motion during live play without standing frozen
   */
  private updateAutomaticReferee(dt: number, showPositioningGuide: boolean): void {
    const halfL = PITCH_LENGTH / 2;
    const halfW = PITCH_WIDTH / 2;
    const ballSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);

    // 1. Predict where the ball and active gameplay will move next
    if (this.ballCarrier) {
      const c = this.ballCarrier;
      const carrierAttackDir = c.team === 'home' ? 1 : -1;
      _predBall.set(
        THREE.MathUtils.clamp(c.pos.x + c.vel.x * 0.55 + carrierAttackDir * 1.4, -halfL + 1.5, halfL - 1.5),
        0,
        THREE.MathUtils.clamp(c.pos.z + c.vel.z * 0.55, -halfW + 1.5, halfW - 1.5),
      );
    } else {
      const lookAhead = THREE.MathUtils.clamp(0.42 + ballSpeed * 0.05, 0.42, 1.35);
      const decay = 0.72;
      let predX = this.ballPos.x + this.ballVel.x * lookAhead * decay;
      let predZ = this.ballPos.z + this.ballVel.z * lookAhead * decay;

      // Check for likely pass/clearance receiver along ball travel direction
      if (ballSpeed > 4.2) {
        const dirX = this.ballVel.x / ballSpeed;
        const dirZ = this.ballVel.z / ballSpeed;
        let bestReceiver: SimPlayer | null = null;
        let bestScore = -Infinity;
        for (const p of this.players) {
          if (p.sentOff) continue;
          const rx = p.pos.x - this.ballPos.x;
          const rz = p.pos.z - this.ballPos.z;
          const d = Math.hypot(rx, rz);
          if (d < 2.5 || d > 36) continue;
          const align = (rx / d) * dirX + (rz / d) * dirZ;
          if (align > 0.78) {
            const score = align * 20 - d * 0.35 + (p.team === this.lastTouchTeam ? 4 : 0);
            if (score > bestScore) {
              bestScore = score;
              bestReceiver = p;
            }
          }
        }
        if (bestReceiver) {
          predX = predX * 0.72 + bestReceiver.pos.x * 0.28;
          predZ = predZ * 0.72 + bestReceiver.pos.z * 0.28;
        }
      }

      _predBall.set(
        THREE.MathUtils.clamp(predX, -halfL + 1.5, halfL - 1.5),
        0,
        THREE.MathUtils.clamp(predZ, -halfW + 1.5, halfW - 1.5),
      );
    }

    // 2. Analyze active attack direction, defensive line & closest duel/tackle zone
    const attackTeam: 'home' | 'away' =
      this.ballCarrier?.team ??
      (Math.abs(this.ballVel.x) > 3.2
        ? this.ballVel.x > 0
          ? 'home'
          : 'away'
        : this.lastTouchTeam);
    const attackDir = attackTeam === 'home' ? 1 : -1;
    const defTeam: 'home' | 'away' = attackTeam === 'home' ? 'away' : 'home';

    let nearestDefender: SimPlayer | null = null;
    let nearestDefDist = Infinity;
    let deepestDef1 = -Infinity;
    let deepestDef2 = -Infinity;

    for (const p of this.players) {
      if (p.sentOff || p.team !== defTeam) continue;
      // Track second-last defender along attackDir (defensive/offside line)
      const projX = p.pos.x * attackDir;
      if (projX > deepestDef1) {
        deepestDef2 = deepestDef1;
        deepestDef1 = projX;
      } else if (projX > deepestDef2) {
        deepestDef2 = projX;
      }

      if (p.role === 'GK') continue;
      const d = Math.hypot(p.pos.x - _predBall.x, p.pos.z - _predBall.z);
      if (d < nearestDefDist) {
        nearestDefDist = d;
        nearestDefender = p;
      }
    }
    const secondLastDefX = (deepestDef2 > -Infinity ? deepestDef2 : 35) * attackDir;

    _playFocus.copy(_predBall);
    if (nearestDefender && nearestDefDist < 5.0) {
      // Weight focus toward the tackle/challenge contact zone
      _playFocus.x = _predBall.x * 0.72 + nearestDefender.pos.x * 0.28;
      _playFocus.z = _predBall.z * 0.72 + nearestDefender.pos.z * 0.28;
    }

    // 3. Determine phase-specific optimal viewing target
    const isStoppedOrSetPiece =
      this.phase === 'stopped' ||
      this.phase === 'whistle-stopping' ||
      this.phase === 'halftime' ||
      this.phase === 'fulltime' ||
      this.phase === 'goal-celebration';

    if (this.phase === 'stopped' && this.activeIncident && !this.activeIncident.resolved) {
      // Step in to authoritative viewing distance (~4.5m) from unresolved incident
      const ix = this.activeIncident.position.x;
      const iz = this.activeIncident.position.z;
      const toRefX = this.refPos.x - ix;
      const toRefZ = this.refPos.z - iz;
      const d = Math.hypot(toRefX, toRefZ) || 1;
      _refTarget.set(
        THREE.MathUtils.clamp(ix + (toRefX / d) * 4.5, -50, 50),
        0,
        THREE.MathUtils.clamp(iz + (toRefZ / d) * 4.5, -32, 32),
      );
      this.smoothRefTarget.x = THREE.MathUtils.damp(this.smoothRefTarget.x, _refTarget.x, 7.0, dt);
      this.smoothRefTarget.z = THREE.MathUtils.damp(this.smoothRefTarget.z, _refTarget.z, 7.0, dt);
    } else if (this.phase === 'pre-kickoff') {
      _refTarget.set(-4.5, 0, 12.5);
      this.smoothRefTarget.x = THREE.MathUtils.damp(this.smoothRefTarget.x, _refTarget.x, 6.0, dt);
      this.smoothRefTarget.z = THREE.MathUtils.damp(this.smoothRefTarget.z, _refTarget.z, 6.0, dt);
    } else if (this.phase === 'penalty-setup') {
      const goalSide = this.ballPos.x >= 0 ? 1 : -1;
      _refTarget.set(goalSide * 34.5, 0, 11.2);
      this.smoothRefTarget.x = THREE.MathUtils.damp(this.smoothRefTarget.x, _refTarget.x, 6.5, dt);
      this.smoothRefTarget.z = THREE.MathUtils.damp(this.smoothRefTarget.z, _refTarget.z, 6.5, dt);
    } else if (isStoppedOrSetPiece) {
      // Calmly come to a halt while keeping eyes on play
      _refTarget.copy(this.refPos);
      this.smoothRefTarget.copy(this.refPos);
    } else {
      // LIVE MATCH: Intelligent FIFA Diagonal Control Positioning
      const rawDirX = Math.abs(this.ballVel.x) > 2.2 ? Math.sign(this.ballVel.x) : attackDir;
      this.refPlayDirX = THREE.MathUtils.damp(this.refPlayDirX, rawDirX, 2.8, dt);

      // Lateral diagonal hysteresis so referee never snaps abruptly when ball crosses z=0
      if (_playFocus.z > 6.5) {
        this.refDiagZSign = -1;
      } else if (_playFocus.z < -6.5) {
        this.refDiagZSign = 1;
      }
      this.refSmoothDiagZ = THREE.MathUtils.damp(this.refSmoothDiagZ, this.refDiagZSign, 2.2, dt);

      const tightDuel = nearestDefDist < 4.5;
      const inFinalThird = Math.abs(_playFocus.x) > 32.5;

      let targetX: number;
      let targetZ: number;

      if (inFinalThird) {
        // Penalty Area / Final Third: stay in commanding infield diagonal corridor around the box
        const boxSign = Math.sign(_playFocus.x);
        const depthRatio = THREE.MathUtils.clamp((Math.abs(_playFocus.x) - 32.5) / 19.0, 0, 1);
        const boxBackOffset = THREE.MathUtils.lerp(tightDuel ? 8.8 : 10.2, 7.8, depthRatio);
        targetX = THREE.MathUtils.clamp(_playFocus.x - boxSign * boxBackOffset, -43.0, 43.0);

        const latOffset = tightDuel ? 8.2 : 9.8;
        targetZ = THREE.MathUtils.clamp(
          _playFocus.z + this.refSmoothDiagZ * latOffset,
          -26.5,
          26.5,
        );
      } else {
        // Midfield / Wing Play: maintain 10-14m diagonal viewing corridor with defensive-line awareness
        const leadDist = tightDuel ? 7.4 : 8.6;
        const latOffset = tightDuel ? 7.4 : 8.8;
        targetX = _playFocus.x - this.refPlayDirX * leadDist;

        // Blend slight defensive-line alignment when play advances past halfway
        if (_playFocus.x * attackDir > -5) {
          const lineAnchorX = THREE.MathUtils.clamp(secondLastDefX - attackDir * 7.5, -42, 42);
          targetX = targetX * 0.82 + lineAnchorX * 0.18;
        }

        targetX = THREE.MathUtils.clamp(targetX, -45.0, 45.0);
        targetZ = THREE.MathUtils.clamp(
          _playFocus.z + this.refSmoothDiagZ * latOffset,
          -29.5,
          29.5,
        );
      }

      // 4. Optimize viewing angle relative to 1v1 tackle vector & avoid player sightline occlusion
      if (nearestDefender && tightDuel) {
        const duelDx = nearestDefender.pos.x - _predBall.x;
        const duelDz = nearestDefender.pos.z - _predBall.z;
        const duelLen = Math.hypot(duelDx, duelDz);
        if (duelLen > 0.2) {
          const rdx = targetX - _playFocus.x;
          const rdz = targetZ - _playFocus.z;
          const rLen = Math.hypot(rdx, rdz) || 1;
          const align = Math.abs((duelDx / duelLen) * (rdx / rLen) + (duelDz / duelLen) * (rdz / rLen));
          if (align > 0.85) {
            // Shift sideways to observe tackle side-on instead of behind one player's back
            targetX = THREE.MathUtils.clamp(targetX + (-duelDz / duelLen) * 2.6, -45, 45);
            targetZ = THREE.MathUtils.clamp(targetZ + (duelDx / duelLen) * 2.6, -29.5, 29.5);
          }
        }
      }

      // Sightline occlusion check between candidate target and ball
      const losX = this.ballPos.x - targetX;
      const losZ = this.ballPos.z - targetZ;
      const losLenSq = losX * losX + losZ * losZ;
      if (losLenSq > 4) {
        const losLen = Math.sqrt(losLenSq);
        for (const p of this.players) {
          if (p.sentOff || p === this.ballCarrier || p === nearestDefender) continue;
          const px = p.pos.x - targetX;
          const pz = p.pos.z - targetZ;
          const t = (px * losX + pz * losZ) / losLenSq;
          if (t > 0.12 && t < 0.88) {
            const perpX = px - t * losX;
            const perpZ = pz - t * losZ;
            const perpDist = Math.hypot(perpX, perpZ);
            if (perpDist < 1.25) {
              const sideX = -losZ / losLen;
              const sideZ = losX / losLen;
              const sideSign = px * sideX + pz * sideZ >= 0 ? -1 : 1;
              targetX = THREE.MathUtils.clamp(targetX + sideX * sideSign * 2.4, -45, 45);
              targetZ = THREE.MathUtils.clamp(targetZ + sideZ * sideSign * 2.4, -29.5, 29.5);
              break;
            }
          }
        }
      }

      // Continuous subtle active positioning motion so referee never stands still during live play
      this.refPatrolPhase += dt * 0.95;
      targetX = THREE.MathUtils.clamp(targetX + Math.sin(this.refPatrolPhase) * 1.35, -45.5, 45.5);
      targetZ = THREE.MathUtils.clamp(targetZ + Math.cos(this.refPatrolPhase * 0.72) * 1.15, -30.5, 30.5);

      _refTarget.set(targetX, 0, targetZ);
      this.smoothRefTarget.x = THREE.MathUtils.damp(this.smoothRefTarget.x, _refTarget.x, 7.5, dt);
      this.smoothRefTarget.z = THREE.MathUtils.damp(this.smoothRefTarget.z, _refTarget.z, 7.5, dt);
    }

    // 5. Compute travel vector & predictive tangential collision avoidance
    _v2.subVectors(this.smoothRefTarget, this.refPos);
    _v2.y = 0;
    const distToSpot = _v2.length();
    const dirToSpotX = distToSpot > 0.05 ? _v2.x / distToSpot : 0;
    const dirToSpotZ = distToSpot > 0.05 ? _v2.z / distToSpot : 0;

    _avoid.set(0, 0, 0);
    for (const p of this.players) {
      if (p.sentOff) continue;
      // Current + slightly predicted player position
      const px = p.pos.x + p.vel.x * 0.25;
      const pz = p.pos.z + p.vel.z * 0.25;
      const dx = this.refPos.x - px;
      const dz = this.refPos.z - pz;
      const d = Math.hypot(dx, dz);

      if (d > 0.001 && d < 2.55) {
        const push = (2.55 - d) / 2.55;
        const closeBoost = d < 1.7 ? 1.65 : 1.0;
        const nx = dx / d;
        const nz = dz / d;
        // Radial repulsion + tangential sidestep to steer smoothly around players (anti-trap)
        const tx1 = -nz;
        const tz1 = nx;
        const tangSign = tx1 * dirToSpotX + tz1 * dirToSpotZ >= 0 ? 1 : -1;
        _avoid.x += (nx * 7.2 * closeBoost + tx1 * tangSign * 5.2) * push;
        _avoid.z += (nz * 7.2 * closeBoost + tz1 * tangSign * 5.2) * push;
      } else if (distToSpot > 1.4 && d < 4.5) {
        // Forward path corridor check
        const toPx = px - this.refPos.x;
        const toPz = pz - this.refPos.z;
        const fwdProj = toPx * dirToSpotX + toPz * dirToSpotZ;
        if (fwdProj > 0 && fwdProj < 4.2) {
          const latX = toPx - fwdProj * dirToSpotX;
          const latZ = toPz - fwdProj * dirToSpotZ;
          const latD = Math.hypot(latX, latZ);
          if (latD < 1.65) {
            const steerWeight = (1.65 - latD) / 1.65;
            const sideX = -dirToSpotZ;
            const sideZ = dirToSpotX;
            const sideSign = toPx * sideX + toPz * sideZ >= 0 ? -1 : 1;
            _avoid.x += sideX * sideSign * steerWeight * 5.5;
            _avoid.z += sideZ * sideSign * steerWeight * 5.5;
          }
        }
      }
    }

    // Ball & passing-lane avoidance
    const bdx = this.refPos.x - this.ballPos.x;
    const bdz = this.refPos.z - this.ballPos.z;
    const bd = Math.hypot(bdx, bdz);
    const ballMovingTowardRef =
      ballSpeed > 5.0 && (this.ballVel.x * bdx + this.ballVel.z * bdz) > 0;
    const ballBubble = ballMovingTowardRef ? 3.1 : 2.35;
    if (bd > 0.001 && bd < ballBubble) {
      const push = (ballBubble - bd) / ballBubble;
      const nx = bdx / bd;
      const nz = bdz / bd;
      const tx = -nz;
      const tz = nx;
      const tangSign = tx * dirToSpotX + tz * dirToSpotZ >= 0 ? 1 : -1;
      _avoid.x += (nx * 6.5 + tx * tangSign * 4.5) * push;
      _avoid.z += (nz * 6.5 + tz * tangSign * 4.5) * push;
    }

    // 6. Adaptive speed (Walk / Jog / Sprint) based on play velocity & distance gap
    const distToBall = Math.hypot(this.refPos.x - this.ballPos.x, this.refPos.z - this.ballPos.z);
    const ballMovingAway =
      ballSpeed > 7.5 && (this.ballVel.x * (this.ballPos.x - this.refPos.x) + this.ballVel.z * (this.ballPos.z - this.refPos.z)) > 0;
    const ballUrgency = ballMovingAway ? THREE.MathUtils.clamp((ballSpeed - 7.0) * 0.55, 0, 5.5) : 0;
    const effectiveGap = distToSpot + Math.max(0, distToBall - 16.5) * 0.55 + ballUrgency;

    let desiredSpeed = 0;
    if (isStoppedOrSetPiece) {
      desiredSpeed = 0;
    } else if (effectiveGap > 13.5) {
      desiredSpeed = 9.2;
    } else if (effectiveGap > 7.0) {
      desiredSpeed = THREE.MathUtils.lerp(5.8, 9.0, (effectiveGap - 7.0) / 6.5);
    } else if (effectiveGap > 2.2) {
      desiredSpeed = THREE.MathUtils.lerp(3.0, 5.8, (effectiveGap - 2.2) / 4.8);
    } else if (this.phase === 'live') {
      desiredSpeed = 2.05; // Stay actively moving in live play
    } else if (distToSpot > 0.8) {
      desiredSpeed = 2.6;
    }

    // Stamina pacing
    const wantsSprint = desiredSpeed > 6.8 && this.refStamina > 5;
    if (wantsSprint) {
      this.refStamina = Math.max(0, this.refStamina - dt * 7.5);
    } else {
      this.refStamina = Math.min(100, this.refStamina + dt * (desiredSpeed < 1 ? 18 : 8.5));
    }
    this.refIsSprinting = wantsSprint;
    if (!wantsSprint && desiredSpeed > 6.5) desiredSpeed = 6.5;

    let desiredVx = dirToSpotX * desiredSpeed + _avoid.x;
    let desiredVz = dirToSpotZ * desiredSpeed + _avoid.z;
    if (this.phase === 'live' && distToSpot < 1.2 && distToBall > 0.5) {
      const arcWeight = 1.0 - distToSpot / 1.2;
      const arcDir = Math.cos(this.refPatrolPhase * 0.35) >= 0 ? 1 : -1;
      const invBall = 1 / distToBall;
      const tangX = -(this.refPos.z - this.ballPos.z) * invBall * arcDir;
      const tangZ = (this.refPos.x - this.ballPos.x) * invBall * arcDir;
      desiredVx += tangX * 1.9 * arcWeight;
      desiredVz += tangZ * 1.9 * arcWeight;
    }
    const desiredMag = Math.hypot(desiredVx, desiredVz);
    if (desiredMag > 9.5) {
      desiredVx = (desiredVx / desiredMag) * 9.5;
      desiredVz = (desiredVz / desiredMag) * 9.5;
    }

    const dampRate = isStoppedOrSetPiece ? 4.8 : 6.8;
    this.refVel.x = THREE.MathUtils.damp(this.refVel.x, desiredVx, dampRate, dt);
    this.refVel.z = THREE.MathUtils.damp(this.refVel.z, desiredVz, dampRate, dt);

    this.refPos.x = THREE.MathUtils.clamp(this.refPos.x + this.refVel.x * dt, -54.5, 54.5);
    this.refPos.z = THREE.MathUtils.clamp(this.refPos.z + this.refVel.z * dt, -36.0, 36.0);

    // Prevent any player from running directly through the referee body
    const minRefSep = 0.92;
    for (const p of this.players) {
      if (p.sentOff) continue;
      const dx = this.refPos.x - p.pos.x;
      const dz = this.refPos.z - p.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 0.0001 && dSq < minRefSep * minRefSep) {
        const d = Math.sqrt(dSq);
        const push = minRefSep - d;
        this.refPos.x = THREE.MathUtils.clamp(this.refPos.x + (dx / d) * push, -54.5, 54.5);
        this.refPos.z = THREE.MathUtils.clamp(this.refPos.z + (dz / d) * push, -36.0, 36.0);
      }
    }

    const groundSpeed = Math.hypot(this.refVel.x, this.refVel.z);
    this.distanceCoveredMeters += groundSpeed * dt;

    if (groundSpeed < 0.45) this.refSpeedLabel = 'IDLE';
    else if (groundSpeed < 3.9) this.refSpeedLabel = 'WALK';
    else if (groundSpeed < 6.6) this.refSpeedLabel = 'JOG';
    else this.refSpeedLabel = 'SPRINT';

    // 7. Smooth gaze tracking (camera/head) & realistic body facing (backpedal/sidestep vs sprint)
    const focusX = this.activeIncident
      ? this.activeIncident.position.x
      : this.phase === 'live'
      ? _playFocus.x
      : this.ballPos.x;
    const focusZ = this.activeIncident
      ? this.activeIncident.position.z
      : this.phase === 'live'
      ? _playFocus.z
      : this.ballPos.z;
    const lookBallYaw = Math.atan2(focusX - this.refPos.x, focusZ - this.refPos.z);

    let lookDiff = lookBallYaw - this.refLookYaw;
    while (lookDiff > Math.PI) lookDiff -= Math.PI * 2;
    while (lookDiff < -Math.PI) lookDiff += Math.PI * 2;
    this.refLookYaw += lookDiff * Math.min(1, dt * 5.5);

    const moveYaw = groundSpeed > 1.2 ? Math.atan2(this.refVel.x, this.refVel.z) : lookBallYaw;
    let moveToLookDiff = moveYaw - lookBallYaw;
    while (moveToLookDiff > Math.PI) moveToLookDiff -= Math.PI * 2;
    while (moveToLookDiff < -Math.PI) moveToLookDiff += Math.PI * 2;

    // Face sprint direction when running fast or running forward; otherwise keep body angled toward play
    const targetBodyYaw =
      this.refAnimTimer > 0
        ? lookBallYaw
        : groundSpeed > 4.6 || (groundSpeed > 1.8 && Math.abs(moveToLookDiff) < 1.15)
        ? moveYaw
        : lookBallYaw;

    let bodyDiff = targetBodyYaw - this.refYaw;
    while (bodyDiff > Math.PI) bodyDiff -= Math.PI * 2;
    while (bodyDiff < -Math.PI) bodyDiff += Math.PI * 2;
    this.refYaw += bodyDiff * Math.min(1, dt * 7.5);

    this.refereeChar.root.position.copy(this.refPos);
    this.refereeChar.root.rotation.y = this.refYaw;

    if (this.refAnimTimer > 0) {
      this.refAnimTimer -= dt;
      if (this.refAnimTimer <= 0) this.refAnimState = 'idle';
    }
    const effectiveAnim: HumanAnimState =
      this.refAnimTimer > 0
        ? this.refAnimState
        : groundSpeed > 0.35
        ? 'move'
        : this.phase === 'stopped'
        ? 'waiting'
        : 'idle';
    this.refereeChar.updatePose(dt, groundSpeed, 9.2, effectiveAnim, this.refAnimTimer);

    // Positioning quality readout
    const idealDist = distToBall >= 7.5 && distToBall <= 18.5;
    const targetScore = idealDist ? 97 : Math.max(55, 96 - Math.abs(distToBall - 12.5) * 2.0);
    this.positioningScore = THREE.MathUtils.damp(this.positioningScore, targetScore, 1.2, dt);

    this.positioningRing.visible = showPositioningGuide && this.phase === 'live';
    if (this.positioningRing.visible) {
      this.positioningRing.position.set(this.smoothRefTarget.x, 0.025, this.smoothRefTarget.z);
    }
  }

  private updateAssistantReferees(dt: number, stopped: boolean): void {
    for (const ar of this.assistants) {
      if (ar.signalTimer > 0) {
        ar.signalTimer -= dt;
        if (ar.signalTimer <= 0) ar.signal = 'none';
      }

      if (stopped) {
        ar.vel.x = THREE.MathUtils.damp(ar.vel.x, 0, 4.2, dt);
      } else {
        // Track second-last defender line in their half!
        const defTeam = ar.side === 'north' ? 'away' : 'home';
        const dir = defTeam === 'away' ? 1 : -1;
        const xs = this.players
          .filter((p) => p.team === defTeam && !p.sentOff)
          .map((p) => p.pos.x * dir)
          .sort((a, b) => b - a);
        const lineX = (xs[1] ?? 32) * dir;
        const targetX = THREE.MathUtils.clamp(
          Math.abs(this.ballPos.x) > Math.abs(lineX) ? this.ballPos.x : lineX,
          ar.xMin,
          ar.xMax,
        );

        const dx = targetX - ar.pos.x;
        const desiredVx = Math.abs(dx) > 0.35 ? Math.sign(dx) * Math.min(ar.maxSpeed, Math.abs(dx) * 3.0) : 0;
        ar.vel.x = THREE.MathUtils.damp(ar.vel.x, desiredVx, 8, dt);
        ar.pos.x = THREE.MathUtils.clamp(ar.pos.x + ar.vel.x * dt, ar.xMin, ar.xMax);
      }

      const spd = Math.abs(ar.vel.x);
      // Face pitch
      ar.yaw = ar.side === 'north' ? 0 : Math.PI;
      ar.character.root.position.copy(ar.pos);
      ar.character.root.rotation.y = ar.yaw;

      let pose: HumanAnimState = spd > 0.35 ? 'move' : 'waiting';
      if (ar.signal === 'offside') pose = 'flag-offside';
      else if (ar.signal === 'throw-in-home') pose = 'flag-throw-home';
      else if (ar.signal === 'throw-in-away') pose = 'flag-throw-away';
      else if (ar.signal === 'corner-kick') pose = 'flag-corner';
      else if (ar.signal === 'goal-kick') pose = 'flag-goalkick';
      else if (ar.signal === 'foul-alert') pose = 'flag-foul';

      ar.animState = pose;
      ar.character.updatePose(dt, spd, ar.maxSpeed, pose, 0);
    }
  }

  private updateDeceleratingStop(dt: number): void {
    // Players decelerate smoothly instead of freezing!
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.vel.x = THREE.MathUtils.damp(p.vel.x, 0, 3.8, dt);
      p.vel.z = THREE.MathUtils.damp(p.vel.z, 0, 3.8, dt);
      p.pos.x += p.vel.x * dt;
      p.pos.z += p.vel.z * dt;
    }
    this.resolvePlayerCollisions();
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.character.root.position.copy(p.pos);
      const spd = Math.hypot(p.vel.x, p.vel.z);
      const pose: HumanAnimState = spd > 0.35 ? 'move' : 'waiting';
      p.animState = pose;
      p.character.updatePose(dt, spd, p.maxSpeed, pose, 0);
    }

    // Ball slows down naturally via grass friction & gravity
    this.ballVel.y -= 9.81 * dt;
    this.ballPos.addScaledVector(this.ballVel, dt);
    if (this.ballPos.y <= this.ballRadius) {
      this.ballPos.y = this.ballRadius;
      this.ballVel.y = Math.abs(this.ballVel.y) > 0.85 ? -this.ballVel.y * 0.48 : 0;
      const damp = Math.exp(-3.2 * dt);
      this.ballVel.x *= damp;
      this.ballVel.z *= damp;
    }
    this.ballMesh.rotation.x += (this.ballVel.z * dt) / this.ballRadius;
    this.ballMesh.rotation.z -= (this.ballVel.x * dt) / this.ballRadius;
    this.ballMesh.position.copy(this.ballPos);
    this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
  }

  private updateWaitingPlayers(dt: number): void {
    for (const p of this.players) {
      if (p.sentOff) continue;
      // Gently turn toward the Main Referee or ball while waiting
      const lookYaw = Math.atan2(this.refPos.x - p.pos.x, this.refPos.z - p.pos.z);
      let diff = lookYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 2.5);
      p.character.root.rotation.y = p.yaw;
      p.animState = 'waiting';
      p.character.updatePose(dt, 0, p.maxSpeed, 'waiting', 0);
    }
  }

  private updateTrainingDrills(dt: number): void {
    this.drillTimer += dt;
    const drill = this.config.trainingDrill ?? 'positioning';
    if (drill === 'positioning') {
      const dist = Math.hypot(this.refPos.x - this.ballPos.x, this.refPos.z - this.ballPos.z);
      this.trainingPrompt = `AI Diagonal Distance: ${dist.toFixed(1)}m (Optimal: 10–18m) • Score: ${Math.round(this.trainingScore)}%`;
    } else if (drill === 'fouls' && this.drillTimer > 7.0 && !this.activeIncident) {
      this.drillTimer = 0;
      this.incidentCooldown = 0;
    } else if (drill === 'offside' && this.drillTimer > 8.5 && !this.offsideDetected) {
      this.drillTimer = 0;
      this.computeCurrentOffsideLine();
      const side = this.lastTouchTeam;
      const lineX = this.currentOffsideLineX;
      const attX = this.currentAttackerLineX;
      const dir = side === 'home' ? 1 : -1;
      const gap = Number(((attX - lineX) * dir).toFixed(2));
      this.offsideDetected = { team: side, x: lineX, z: this.currentAttackerZ };
      this.emitAssistantSignal(
        lineX >= 0 ? this.assistants[0] : this.assistants[1],
        'offside',
        'OFFSIDE FLAG',
        side === 'home' ? 'away' : 'home',
        { x: attX, z: this.currentAttackerZ },
      );
      this.replay.captureIncidentClip(
        { x: attX, z: this.currentAttackerZ },
        'OFFSIDE TRAINING CHECK',
        'offside-call',
        {
          offsideLineX: lineX,
          attackerLineX: attX,
          defenderZ: this.currentDefenderZ,
          attackerZ: this.currentAttackerZ,
          offsideGapMeters: gap,
          isOffsidePass: gap > 0.12,
          attackerLabel: 'Attacker',
          defenderLabel: '2nd-Last Defender',
        },
      );
      this.trainingPrompt = 'AR FLAG UP! Check Offside or press VAR CHECK to review the Virtual Offside Line!';
    }
  }

  private launchBall(
    kicker: SimPlayer,
    vx: number,
    vy: number,
    vz: number,
    spinY: number,
    anim: HumanAnimState,
    animDur: number,
    lockDur: number,
    cooldown: number,
    soundGain: number,
  ): void {
    this.ballVel.set(vx, vy, vz);
    this.ballSpin.set(0, spinY, 0);
    this.ballCarrier = null;
    this.lastBallKicker = kicker;
    this.lastTouchTeam = kicker.team;
    this.kickCooldown = cooldown;
    kicker.animState = anim;
    kicker.animTimer = animDur;
    kicker.actionLockTimer = lockDur;

    // Face kick direction naturally
    if (Math.hypot(vx, vz) > 0.5) {
      kicker.yaw = Math.atan2(vx, vz);
      kicker.character.root.rotation.y = kicker.yaw;
    }

    // Apply realistic human reaction delay to goalkeepers when ball is struck cleanly
    const strikeSpeed = Math.hypot(vx, vz);
    if (strikeSpeed > 10) {
      const gkDelay =
        this.config.difficulty === 'amateur'
          ? 0.22
          : this.config.difficulty === 'professional'
          ? 0.15
          : 0.1;
      for (const p of this.players) {
        if (p.role === 'GK' && p !== kicker && !p.sentOff) {
          p.reactionTimer = gkDelay;
        }
      }
    }

    if (!this.ambientOnly) {
      this.sound.playKick(soundGain);
    }
  }

  private updateBallPhysics(dt: number): void {
    // 1. Dribble control at the ball-carrier's foot
    if (this.ballCarrier && this.setPieceType === 'none') {
      const c = this.ballCarrier;
      const carrierSpd = Math.hypot(c.vel.x, c.vel.z);
      c.dribblePhase += dt * (3.6 + carrierSpd * 0.95);
      const footLead = 0.54 + Math.max(0, Math.sin(c.dribblePhase)) * (0.12 + carrierSpd * 0.025);
      const fwdX = Math.sin(c.yaw);
      const fwdZ = Math.cos(c.yaw);

      this.ballPos.set(c.pos.x + fwdX * footLead, this.ballRadius, c.pos.z + fwdZ * footLead);
      this.ballVel.copy(c.vel);
      this.ballSpin.set(0, 0, 0);

      const crossedLine =
        Math.abs(this.ballPos.x) > PITCH_LENGTH / 2 + this.ballRadius ||
        Math.abs(this.ballPos.z) > PITCH_WIDTH / 2 + 0.28;
      if (crossedLine) {
        this.ballCarrier = null;
      } else {
        this.ballMesh.rotation.x += (c.vel.z * dt) / this.ballRadius;
        this.ballMesh.rotation.z -= (c.vel.x * dt) / this.ballRadius;
        this.ballMesh.position.copy(this.ballPos);
        this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
        this.ballShadow.scale.setScalar(1);
        return;
      }
    }

    // Wait quietly on turf during set-piece approach
    if (this.setPieceType !== 'none') {
      this.ballPos.copy(this.setPiecePos);
      this.ballPos.y = this.ballRadius;
      this.ballVel.set(0, 0, 0);
      this.ballMesh.position.copy(this.ballPos);
      this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
      this.ballShadow.scale.setScalar(1);
      return;
    }

    // 2. Sub-stepped Free-flight, Turf Friction & Goalpost/Crossbar Collisions (prevents tunneling)
    const halfL = PITCH_LENGTH / 2;
    const halfW = PITCH_WIDTH / 2;
    const hitPostR = 0.065 + this.ballRadius;
    const totalStepDist = this.ballVel.length() * dt;
    const subSteps = Math.min(6, Math.max(1, Math.ceil(totalStepDist / 0.12)));
    const subDt = dt / subSteps;

    for (let step = 0; step < subSteps; step++) {
      this.ballVel.y -= 9.81 * subDt;

      // Magnus curve from sidespin while airborne
      if (this.ballPos.y > this.ballRadius + 0.03 && Math.abs(this.ballSpin.y) > 0.05) {
        const latAx = -this.ballVel.z * this.ballSpin.y * 0.032;
        const latAz = this.ballVel.x * this.ballSpin.y * 0.032;
        this.ballVel.x += latAx * subDt;
        this.ballVel.z += latAz * subDt;
        this.ballSpin.multiplyScalar(Math.exp(-0.42 * subDt));
      }

      this.ballPos.addScaledVector(this.ballVel, subDt);

      if (this.ballPos.y <= this.ballRadius) {
        this.ballPos.y = this.ballRadius;
        if (this.ballVel.y < -0.95) {
          this.ballVel.y = -this.ballVel.y * 0.56;
          this.ballVel.x *= 0.93;
          this.ballVel.z *= 0.93;
        } else {
          this.ballVel.y = 0;
        }
        const horizSpd = Math.hypot(this.ballVel.x, this.ballVel.z);
        if (horizSpd > 0.01) {
          const grassDamp = Math.exp(-1.28 * subDt);
          this.ballVel.x *= grassDamp;
          this.ballVel.z *= grassDamp;
          if (horizSpd < 0.16) {
            this.ballVel.x = 0;
            this.ballVel.z = 0;
          }
        }
        this.ballSpin.multiplyScalar(Math.exp(-2.0 * subDt));
      } else {
        const airDamp = Math.exp(-0.24 * subDt);
        this.ballVel.x *= airDamp;
        this.ballVel.z *= airDamp;
      }

      // 3. Cylindrical Goalpost & Crossbar Collisions
      for (const side of [-1, 1] as const) {
        const postX = side * halfL;
        if (Math.abs(this.ballPos.x - postX) < 0.6 && this.ballPos.y < 2.65) {
          for (const zSign of [-1, 1] as const) {
            const postZ = zSign * 3.66;
            const dx = this.ballPos.x - postX;
            const dz = this.ballPos.z - postZ;
            const d = Math.hypot(dx, dz);
            if (d > 0.0001 && d < hitPostR && this.ballPos.y <= 2.46) {
              const nx = dx / d;
              const nz = dz / d;
              this.ballPos.x = postX + nx * hitPostR;
              this.ballPos.z = postZ + nz * hitPostR;
              const vn = this.ballVel.x * nx + this.ballVel.z * nz;
              if (vn < 0) {
                this.ballVel.x -= 1.72 * vn * nx;
                this.ballVel.z -= 1.72 * vn * nz;
                this.sound.playPostClang();
              }
            }
          }
          if (Math.abs(this.ballPos.z) <= 3.7) {
            const dx = this.ballPos.x - postX;
            const dy = this.ballPos.y - 2.44;
            const d = Math.hypot(dx, dy);
            if (d > 0.0001 && d < hitPostR) {
              const nx = dx / d;
              const ny = dy / d;
              this.ballPos.x = postX + nx * hitPostR;
              this.ballPos.y = 2.44 + ny * hitPostR;
              const vn = this.ballVel.x * nx + this.ballVel.y * ny;
              if (vn < 0) {
                this.ballVel.x -= 1.72 * vn * nx;
                this.ballVel.y -= 1.72 * vn * ny;
                this.sound.playPostClang();
              }
            }
          }
        }
      }
    }

    this.ballMesh.rotation.x += (this.ballVel.z * dt) / this.ballRadius;
    this.ballMesh.rotation.z -= (this.ballVel.x * dt) / this.ballRadius;

    // 4. Goal Detection & Goal-Net Containment
    const inGoalMouthZ = Math.abs(this.ballPos.z) < 3.58;
    const underCrossbar = this.ballPos.y < 2.42;

    if (Math.abs(this.ballPos.x) > halfL + this.ballRadius && inGoalMouthZ && underCrossbar) {
      const side: -1 | 1 = this.ballPos.x > 0 ? 1 : -1;
      this.onGoalNetRipple?.(side);
      // Damp inside goal net so ball settles inside net mesh
      this.ballPos.x = THREE.MathUtils.clamp(this.ballPos.x, -(halfL + 2.0), halfL + 2.0);
      this.ballPos.z = THREE.MathUtils.clamp(this.ballPos.z, -3.5, 3.5);
      this.ballVel.multiplyScalar(0.22);

      if (this.ambientOnly) {
        this.resetForKickoff('home');
        return;
      }

      const scoringTeam = side === 1 ? 'home' : 'away';
      const ar = side === 1 ? this.assistants[0] : this.assistants[1];
      const recentPassMeta =
        this.lastForwardPassMeta &&
        this.lastForwardPassMeta.team === scoringTeam &&
        this.matchClockSeconds - this.lastForwardPassMeta.time < 6.0
          ? this.lastForwardPassMeta.meta
          : null;
      this.replay.captureIncidentClip(
        { x: this.ballPos.x, z: this.ballPos.z },
        `GOAL CHECK — ${(side === 1 ? this.config.homeTeam : this.config.awayTeam).name}`,
        'goal-check',
        recentPassMeta,
      );
      this.varNotification = {
        title: 'VAR GOAL CHECK AVAILABLE',
        subtitle: `Inspect Goal-Line & Possible Offside (${scoringTeam.toUpperCase()})`,
        type: 'goal-check',
      };
      this.varNotificationTimer = 8.0;
      this.pendingGoalCheck = { side, valid: true };
      this.activeIncident = {
        id: `goal-${Date.now()}`,
        type: 'goal-check',
        title: 'GOAL CHECK',
        subtitle: `${scoringTeam.toUpperCase()} ball crossed the goal line`,
        offendingTeam: scoringTeam,
        offendingPlayerName: ar.name,
        offendingPlayerNumber: 9,
        position: { x: halfL * side, z: this.ballPos.z },
        inPenaltyBox: true,
        recommendedAction: 'goal-valid',
        timeRemaining: 7.0,
        resolved: false,
        varEligible: true,
        originalDecision: 'Goal Awarded',
      };

      if (side === 1) {
        this.homeScore += 1;
        this.showBanner(`GOAL! ${this.config.homeTeam.name.toUpperCase()}`, 'goal', 3.5);
      } else {
        this.awayScore += 1;
        this.showBanner(`GOAL! ${this.config.awayTeam.name.toUpperCase()}`, 'goal', 3.5);
      }
      this.excitement = 1.0;
      this.sound.playWhistle('short');
      this.sound.playCrowdRoar(1.0);
      this.phase = 'goal-celebration';
      this.phaseTimer = 3.2;
      return;
    }

    // Exterior side/back goal-net deflection
    if (
      Math.abs(this.ballPos.x) > halfL + 0.05 &&
      Math.abs(this.ballPos.x) < halfL + 2.35 &&
      Math.abs(this.ballPos.z) >= 3.58 &&
      Math.abs(this.ballPos.z) < 3.92 &&
      this.ballPos.y < 2.48
    ) {
      this.ballVel.z *= -0.35;
      this.ballVel.x *= 0.45;
      this.ballPos.z = Math.sign(this.ballPos.z) * 3.94;
    }

    // 5. Mid-flight Outfield Player Blocks, Headers, Volleys & First-Touch Control
    const ballSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);
    for (const p of this.players) {
      if (p.sentOff || p.role === 'GK') continue;
      if (p === this.lastBallKicker && this.kickCooldown > 0.14) continue;
      if (p.actionLockTimer > 0) continue;

      const d = Math.hypot(this.ballPos.x - p.pos.x, this.ballPos.z - p.pos.z);

      // Aerial Header (high cross / lofted pass)
      if (this.ballPos.y >= 1.32 && this.ballPos.y <= 2.35 && d < 1.1 && this.kickCooldown <= 0.16) {
        const dir = p.team === 'home' ? 1 : -1;
        const nearOppBox = p.pos.x * dir > 32;
        if (nearOppBox && p.team === this.lastTouchTeam) {
          // Attacking header on goal!
          const aimZ = (Math.random() - 0.5) * 5.6;
          _v1.set(dir * halfL - p.pos.x, 0, aimZ - p.pos.z).normalize();
          const hPower = 15 + Math.random() * 5.5;
          this.launchBall(p, _v1.x * hPower, 1.4 + Math.random() * 1.4, _v1.z * hPower, 0, 'header', 0.44, 0.28, 0.35, 0.7);
          this.excitement = Math.min(1, this.excitement + 0.3);
        } else {
          // Defensive clearance / midfield flick-on header
          const clearDirX = dir * (0.75 + Math.random() * 0.25);
          const clearDirZ = Math.sign(p.pos.z || (Math.random() - 0.5)) * 0.5;
          _v1.set(clearDirX, 0, clearDirZ).normalize();
          const hPower = 11 + Math.random() * 5;
          this.launchBall(p, _v1.x * hPower, 3.2 + Math.random() * 1.6, _v1.z * hPower, 0, 'header', 0.42, 0.26, 0.35, 0.55);
        }
        break;
      }

      // First-time Volley on waist-high cross inside attacking third
      if (
        this.ballPos.y >= 0.55 &&
        this.ballPos.y < 1.32 &&
        d < 1.0 &&
        ballSpeed > 4.5 &&
        this.kickCooldown <= 0.16 &&
        p.team === this.lastTouchTeam &&
        p.pos.x * (p.team === 'home' ? 1 : -1) > 30
      ) {
        const dir = p.team === 'home' ? 1 : -1;
        const aimZ = (Math.random() - 0.5) * 5.8;
        _v1.set(dir * halfL - p.pos.x, 0, aimZ - p.pos.z).normalize();
        const vPower = 20 + Math.random() * 7;
        this.launchBall(p, _v1.x * vPower, 1.5 + Math.random() * 2.0, _v1.z * vPower, (Math.random() - 0.5) * 2.0, 'volley', 0.46, 0.32, 0.45, 0.95);
        this.excitement = Math.min(1, this.excitement + 0.42);
        break;
      }

      // Hard Shot / Clearance Body Block by opposing player
      if (d < 0.72 && this.ballPos.y < 1.78 && ballSpeed > 14.5 && p.team !== this.lastTouchTeam) {
        const nx = (this.ballPos.x - p.pos.x) / (d || 1);
        const nz = (this.ballPos.z - p.pos.z) / (d || 1);
        const deflectSpd = ballSpeed * 0.42;
        this.ballPos.x = p.pos.x + nx * 0.74;
        this.ballPos.z = p.pos.z + nz * 0.74;
        this.ballVel.set(
          nx * deflectSpd + (Math.random() - 0.5) * 3.0,
          1.2 + Math.random() * 1.5,
          nz * deflectSpd + (Math.random() - 0.5) * 3.0,
        );
        this.lastTouchTeam = p.team;
        this.lastBallKicker = p;
        this.kickCooldown = 0.22;
        p.animState = 'pass';
        p.animTimer = 0.26;
        p.actionLockTimer = 0.18;
        if (!this.ambientOnly) this.sound.playKick(0.55);
        break;
      }

      // Controlled First-Touch Trap
      if (
        d < 0.88 &&
        this.ballPos.y < 0.95 &&
        this.kickCooldown <= 0 &&
        p.tackleCooldown <= 0
      ) {
        this.ballCarrier = p;
        this.lastTouchTeam = p.team;
        this.kickCooldown = 0.24;
        p.dribblePhase = 0;
        p.decisionTimer = 0.12;
        break;
      }
    }

    // 6. Out-of-play Detection -> Smooth Set-Piece Setup (no player teleportation!)
    if (Math.abs(this.ballPos.x) > halfL + 0.28 || Math.abs(this.ballPos.z) > halfW + 0.28) {
      const overTouchline = Math.abs(this.ballPos.z) > halfW + 0.28;
      const ar = this.ballPos.z < 0 ? this.assistants[0] : this.assistants[1];
      const restartTeam = this.lastTouchTeam === 'home' ? 'away' : 'home';

      if (overTouchline) {
        this.ballPos.x = THREE.MathUtils.clamp(this.ballPos.x, -halfL + 0.8, halfL - 0.8);
        this.ballPos.z = Math.sign(this.ballPos.z) * (halfW - 0.15);
      } else {
        const defSide = this.ballPos.x > 0 ? 'away' : 'home';
        const isCorner = this.lastTouchTeam === defSide;
        if (isCorner) {
          this.ballPos.x = Math.sign(this.ballPos.x) * (halfL - 0.45);
          this.ballPos.z = Math.sign(this.ballPos.z || 1) * (halfW - 0.45);
        } else {
          this.ballPos.x = Math.sign(this.ballPos.x) * (halfL - 5.5);
          this.ballPos.z = Math.sign(this.ballPos.z) * 3.5;
        }
      }
      this.ballPos.y = this.ballRadius;
      this.ballVel.set(0, 0, 0);
      this.ballSpin.set(0, 0, 0);

      if (this.ambientOnly) {
        const nearest = this.findNearestPlayerToPoint(this.ballPos.x, this.ballPos.z, restartTeam);
        if (nearest) {
          this.setPieceType = overTouchline ? 'throw-in' : 'goalkick';
          this.setPieceTeam = restartTeam;
          this.setPiecePos.copy(this.ballPos);
          this.setPieceTaker = nearest;
          this.setPieceWaitTimer = 0.8;
        }
        return;
      }

      this.outOfPlayRestartPos.copy(this.ballPos);
      this.outOfPlayTeam = restartTeam;

      if (overTouchline) {
        const sig: AssistantFlagSignal =
          restartTeam === 'home' ? 'throw-in-home' : 'throw-in-away';
        this.emitAssistantSignal(
          ar,
          sig,
          `THROW-IN (${restartTeam.toUpperCase()})`,
          restartTeam,
          { x: this.ballPos.x, z: this.ballPos.z },
        );
        this.setPieceType = 'throw-in';
      } else {
        const defSide = this.ballPos.x > 0 ? 'away' : 'home';
        const isCorner = this.lastTouchTeam === defSide;
        this.emitAssistantSignal(
          ar,
          isCorner ? 'corner-kick' : 'goal-kick',
          isCorner ? `CORNER KICK (${restartTeam.toUpperCase()})` : `GOAL KICK (${defSide.toUpperCase()})`,
          restartTeam,
          { x: this.ballPos.x, z: this.ballPos.z },
        );
        this.setPieceType = isCorner ? 'corner' : 'goalkick';
      }
      this.pendingSetPieceKind = this.setPieceType;

      const taker =
        this.setPieceType === 'goalkick'
          ? this.players.find((pl) => pl.team === restartTeam && pl.role === 'GK' && !pl.sentOff) ??
            this.findNearestPlayerToPoint(this.ballPos.x, this.ballPos.z, restartTeam)
          : this.findNearestPlayerToPoint(this.ballPos.x, this.ballPos.z, restartTeam);

      if (taker) {
        this.setPieceTeam = restartTeam;
        this.setPiecePos.copy(this.ballPos);
        this.setPieceTaker = taker;
        this.setPieceWaitTimer = 1.4;
      }
    }

    this.ballMesh.position.copy(this.ballPos);
    this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
    this.ballShadow.scale.setScalar(Math.max(0.4, 1 - this.ballPos.y * 0.14));
  }

  private updateSetPieceExecution(dt: number): void {
    const taker = this.setPieceTaker;
    if (!taker || taker.sentOff) {
      this.setPieceType = 'none';
      this.setPieceTaker = null;
      return;
    }

    this.setPieceWaitTimer -= dt;
    const dir = taker.team === 'home' ? 1 : -1;

    for (const p of this.players) {
      if (p.sentOff) continue;
      if (p === taker) {
        const d = Math.hypot(this.setPiecePos.x - p.pos.x, this.setPiecePos.z - p.pos.z);
        const readyToKick =
          d <= 0.85 ||
          (this.setPieceWaitTimer <= 0 && d <= 2.4) ||
          this.setPieceWaitTimer <= -2.2;
        if (!readyToKick) {
          this.movePlayerToward(p, this.setPiecePos, p.maxSpeed * 0.85, dt);
        } else {
          // Execute throw-in / corner / goal-kick / free-kick once in position!
          this.executeSetPieceRestart(taker, dir);
        }
      } else {
        const pDir = p.team === 'home' ? 1 : -1;
        if (p.role === 'GK') {
          const gkX = pDir === 1 ? -51.0 : 51.0;
          _target.set(gkX, 0, THREE.MathUtils.clamp(this.setPiecePos.z * 0.35, -2.8, 2.8));
          this.movePlayerToward(p, _target, p.maxSpeed * 0.7, dt);
        } else if (this.setPieceType === 'corner' && Math.abs(p.baseX) < 35) {
          // Attackers & defenders crowd the penalty area realistically for corners
          const boxX = Math.sign(this.setPiecePos.x) * (PITCH_LENGTH / 2 - 11.5 + (p.number % 3) * 2.5);
          const boxZ = ((p.number % 5) - 2) * 3.0;
          _target.set(boxX, 0, boxZ);
          this.movePlayerToward(p, _target, p.maxSpeed * 0.75, dt);
        } else {
          const anchorX = THREE.MathUtils.clamp(p.baseX + this.setPiecePos.x * 0.32, -45, 45);
          const anchorZ = THREE.MathUtils.clamp(p.baseZ + this.setPiecePos.z * 0.25, -30, 30);
          _target.set(anchorX, 0, anchorZ);
          this.movePlayerToward(p, _target, p.maxSpeed * 0.6, dt);
        }
      }
    }

    this.resolvePlayerCollisions();
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.character.root.position.copy(p.pos);
    }
  }

  private executeSetPieceRestart(taker: SimPlayer, dir: number): void {
    const kind = this.setPieceType;
    this.setPieceType = 'none';
    this.setPieceTaker = null;

    let targetMate: SimPlayer | null = null;
    let bestScore = -Infinity;

    for (const mate of this.players) {
      if (mate === taker || mate.team !== taker.team || mate.sentOff) continue;
      const d = Math.hypot(mate.pos.x - taker.pos.x, mate.pos.z - taker.pos.z);
      if (kind === 'throw-in' && (d < 4 || d > 22)) continue;
      if (kind === 'goalkick' && (d < 14 || d > 44)) continue;
      if (kind === 'corner' && (mate.pos.x * dir < 34 || Math.abs(mate.pos.z) > 13)) continue;

      const prog = (mate.pos.x - taker.pos.x) * dir;
      const score = prog * 1.1 - d * 0.15 + Math.random() * 5;
      if (score > bestScore) {
        bestScore = score;
        targetMate = mate;
      }
    }

    if (kind === 'throw-in') {
      const tx = targetMate ? targetMate.pos.x : taker.pos.x + dir * 9;
      const tz = targetMate ? targetMate.pos.z : taker.pos.z * 0.65;
      _v1.set(tx - taker.pos.x, 0, tz - taker.pos.z).normalize();
      const spd = 10.5 + Math.random() * 3.0;
      this.ballPos.y = 1.65;
      this.launchBall(taker, _v1.x * spd, 2.2, _v1.z * spd, 0, 'throw', 0.48, 0.32, 0.35, 0.45);
    } else if (kind === 'corner') {
      const aimX = dir * (PITCH_LENGTH / 2 - 9.5) + (targetMate ? (targetMate.pos.x - dir * 43) * 0.35 : 0);
      const aimZ = targetMate ? targetMate.pos.z : (Math.random() - 0.5) * 6;
      _v1.set(aimX - taker.pos.x, 0, aimZ - taker.pos.z);
      const dist = _v1.length() || 1;
      _v1.divideScalar(dist);
      const spd = THREE.MathUtils.clamp(dist * 0.72 + 7.5, 14, 21);
      const spin = -Math.sign(taker.pos.z || 1) * dir * 2.4;
      this.launchBall(taker, _v1.x * spd, 5.2 + Math.random() * 1.1, _v1.z * spd, spin, 'kick', 0.42, 0.3, 0.4, 0.85);
    } else {
      // Goal kick or free kick
      const tx = targetMate ? targetMate.pos.x : taker.pos.x + dir * 26;
      const tz = targetMate ? targetMate.pos.z : (Math.random() - 0.5) * 18;
      _v1.set(tx - taker.pos.x, 0, tz - taker.pos.z);
      const dist = _v1.length() || 1;
      _v1.divideScalar(dist);
      const spd = THREE.MathUtils.clamp(dist * 0.75 + 7, 14, 24);
      const vy = kind === 'goalkick' ? 5.6 : 1.4;
      this.launchBall(taker, _v1.x * spd, vy, _v1.z * spd, 0, 'kick', 0.4, 0.28, 0.38, 0.82);
    }
  }

  private updatePlayersAI(dt: number): void {
    if (this.transitionTimer > 0) {
      this.transitionTimer = Math.max(0, this.transitionTimer - dt);
    }

    if (this.setPieceType !== 'none') {
      this.updateSetPieceExecution(dt);
      return;
    }

    // Detect possession transitions for counterattack bursts
    const possTeam: 'home' | 'away' = this.ballCarrier?.team ?? this.lastTouchTeam;
    if (possTeam !== this.prevPossessionTeam) {
      this.prevPossessionTeam = possTeam;
      this.transitionTimer = 3.2;
    }

    // Pre-pass team tactical analysis (zero GC allocations)
    const predBallX = THREE.MathUtils.clamp(this.ballPos.x + this.ballVel.x * 0.32, -52, 52);
    const predBallZ = THREE.MathUtils.clamp(this.ballPos.z + this.ballVel.z * 0.32, -33, 33);

    let closestHome1: SimPlayer | null = null;
    let closestHome2: SimPlayer | null = null;
    let minHome1 = Infinity;
    let minHome2 = Infinity;

    let closestAway1: SimPlayer | null = null;
    let closestAway2: SimPlayer | null = null;
    let minAway1 = Infinity;
    let minAway2 = Infinity;

    let homeDeep1 = -Infinity;
    let homeDeep2 = -Infinity;
    let awayDeep1 = -Infinity;
    let awayDeep2 = -Infinity;

    for (const p of this.players) {
      if (p.sentOff) continue;
      p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
      p.actionLockTimer = Math.max(0, p.actionLockTimer - dt);
      p.decisionTimer = Math.max(0, p.decisionTimer - dt);
      p.reactionTimer = Math.max(0, p.reactionTimer - dt);
      p.animTimer = Math.max(0, p.animTimer - dt);
      if (
        p.animTimer <= 0 &&
        p.animState !== 'idle' &&
        p.animState !== 'move' &&
        p.animState !== 'waiting'
      ) {
        p.animState = 'idle';
      }

      // Defensive offside line for each team (second-last defender in defending direction)
      if (p.team === 'home') {
        const proj = p.pos.x * -1; // home defends -X
        if (proj > homeDeep1) {
          homeDeep2 = homeDeep1;
          homeDeep1 = proj;
        } else if (proj > homeDeep2) {
          homeDeep2 = proj;
        }
      } else {
        const proj = p.pos.x; // away defends +X
        if (proj > awayDeep1) {
          awayDeep2 = awayDeep1;
          awayDeep1 = proj;
        } else if (proj > awayDeep2) {
          awayDeep2 = proj;
        }
      }

      if (p.role === 'GK') continue;
      const d = Math.hypot(p.pos.x - predBallX, p.pos.z - predBallZ);
      if (p.team === 'home') {
        if (d < minHome1) {
          minHome2 = minHome1;
          closestHome2 = closestHome1;
          minHome1 = d;
          closestHome1 = p;
        } else if (d < minHome2) {
          minHome2 = d;
          closestHome2 = p;
        }
      } else {
        if (d < minAway1) {
          minAway2 = minAway1;
          closestAway2 = closestAway1;
          minAway1 = d;
          closestAway1 = p;
        } else if (d < minAway2) {
          minAway2 = d;
          closestAway2 = p;
        }
      }
    }

    const homeDefLineX = -(homeDeep2 > -Infinity ? homeDeep2 : 34);
    const awayDefLineX = awayDeep2 > -Infinity ? awayDeep2 : 34;

    // Update each player according to their tactical role and match situation
    for (const p of this.players) {
      if (p.sentOff) continue;
      const dir = p.team === 'home' ? 1 : -1;

      if (p === this.ballCarrier) {
        this.updateBallCarrierAI(p, dir, p.team === 'home' ? awayDefLineX : homeDefLineX, dt);
        continue;
      }

      if (p.role === 'GK') {
        this.updateGoalkeeperAI(p, dir, dt);
        continue;
      }

      const isFirst = p === closestHome1 || p === closestAway1;
      const isSecond = p === closestHome2 || p === closestAway2;
      const teamHasBall = this.ballCarrier ? this.ballCarrier.team === p.team : this.lastTouchTeam === p.team;

      if (!teamHasBall) {
        // DEFENDING OR PRESSING OPPONENT POSSESSION
        if (isFirst) {
          // 1st Defender: press goal-side of ball/carrier
          const pressX = this.ballCarrier
            ? this.ballCarrier.pos.x - dir * 0.55
            : predBallX;
          const pressZ = this.ballCarrier ? this.ballCarrier.pos.z : predBallZ;
          _target.set(pressX, 0, pressZ);
          this.movePlayerToward(p, _target, p.maxSpeed, dt);

          if (
            this.ballCarrier &&
            this.ballCarrier.team !== p.team &&
            this.kickCooldown <= 0.14 &&
            p.tackleCooldown <= 0 &&
            p.actionLockTimer <= 0 &&
            Math.hypot(p.pos.x - this.ballCarrier.pos.x, p.pos.z - this.ballCarrier.pos.z) < 1.12
          ) {
            this.attemptTackle(p, this.ballCarrier);
          }
          continue;
        }

        if (isSecond && this.ballCarrier) {
          // 2nd Defender: drop goal-side to cover passing/dribble lane
          const ownGoalX = -dir * (PITCH_LENGTH / 2);
          const coverX = THREE.MathUtils.lerp(this.ballPos.x, ownGoalX, 0.24);
          const coverZ = this.ballPos.z * 0.72;
          _target.set(
            THREE.MathUtils.clamp(coverX, -46, 46),
            0,
            THREE.MathUtils.clamp(coverZ, -29, 29),
          );
          this.movePlayerToward(p, _target, p.maxSpeed * 0.9, dt);
          continue;
        }

        // Compact Zonal Block shifted smoothly with the ball across the whole pitch + Man-Marking
        const blockCenterX = this.ballPos.x * 0.56 + dir * 10.0;
        let anchorX = THREE.MathUtils.clamp(p.baseX + blockCenterX, -45, 42 * dir > 0 ? 42 : -42);
        if (dir === 1) anchorX = THREE.MathUtils.clamp(p.baseX + blockCenterX, -45, 34);
        else anchorX = THREE.MathUtils.clamp(p.baseX + blockCenterX, -34, 45);
        let anchorZ = THREE.MathUtils.clamp(p.baseZ * 0.82 + this.ballPos.z * 0.34, -30, 30);

        if (p.role === 'DEF' || p.role === 'MID') {
          let dangerOpp: SimPlayer | null = null;
          let dangerDist = 10.0;
          for (const opp of this.players) {
            if (opp.sentOff || opp.team === p.team || opp.role === 'GK') continue;
            const d = Math.hypot(opp.pos.x - anchorX, opp.pos.z - anchorZ);
            if (d < dangerDist && opp.pos.x * dir < 20) {
              dangerDist = d;
              dangerOpp = opp;
            }
          }
          if (dangerOpp) {
            // Stay goal-side between attacker and own goal
            anchorX = THREE.MathUtils.clamp(dangerOpp.pos.x - dir * 2.2, -45, 45);
            anchorZ = THREE.MathUtils.clamp(dangerOpp.pos.z * 0.9, -30, 30);
          }
        }

        _target.set(anchorX, 0, anchorZ);
        const distAnchor = Math.hypot(_target.x - p.pos.x, _target.z - p.pos.z);
        const spd = distAnchor > 7 ? p.maxSpeed * 0.88 : p.maxSpeed * 0.62;
        this.movePlayerToward(p, _target, spd, dt);
      } else {
        // ATTACKING (both during dribble & while pass is in flight): receive passes, create width & runs behind defense!
        if (!this.ballCarrier && isFirst) {
          // Closest teammate sprints directly onto the loose/passed ball
          _target.set(predBallX, 0, predBallZ);
          this.movePlayerToward(p, _target, p.maxSpeed, dt);
          continue;
        }

        const focusX = this.ballCarrier ? this.ballCarrier.pos.x : predBallX;
        const focusZ = this.ballCarrier ? this.ballCarrier.pos.z : predBallZ;
        const oppDefLineX = p.team === 'home' ? awayDefLineX : homeDefLineX;
        const counterBoost = this.transitionTimer > 0 ? 1.08 : 1.0;

        let anchorX = p.baseX + focusX * 0.45 + dir * 18.0;
        let anchorZ = p.baseZ + focusZ * 0.25;

        if (isFirst || isSecond) {
          // Support triangle options around carrier/pass target
          const sideSign = isFirst ? (p.baseZ >= 0 ? 1 : -1) : (p.baseZ >= 0 ? -1 : 1);
          const forwardBias = p.role === 'DEF' ? -4 : p.role === 'MID' ? 8 : 13;
          anchorX = focusX + dir * forwardBias;
          anchorZ = focusZ + sideSign * (isFirst ? 10.5 : 15.0);
        } else if (p.role === 'FWD') {
          if (Math.abs(p.baseZ) > 10) {
            // Wingers push high down flanks & cut inside near box
            const pushForward = Math.max(focusX * dir + 13, 20);
            anchorX = dir * Math.min(45, pushForward);
            anchorZ = Math.sign(p.baseZ) * (Math.abs(anchorX) > 36 ? 12 : 24);
          } else {
            // Striker stretches opponent's offside line
            const wave = Math.sin(this.matchClockSeconds * 0.04 + p.number) * 2.5;
            const targetLine = oppDefLineX * dir - 0.8 + (this.transitionTimer > 0 ? 1.4 : 0);
            anchorX = dir * THREE.MathUtils.clamp(Math.max(focusX * dir + 12, targetLine), 2, 46);
            anchorZ = THREE.MathUtils.clamp(-focusZ * 0.35 + wave, -12, 12);
          }
        } else if (p.role === 'MID') {
          anchorX = focusX + dir * (p.number === 6 ? -4 : 9);
          anchorZ = p.baseZ * 0.9 + focusZ * 0.22;
        } else if (p.role === 'DEF') {
          // Fullbacks overlap on ball side; center-backs squeeze up to halfway
          const isWide = Math.abs(p.baseZ) > 12;
          if (isWide && focusX * dir > 2 && Math.sign(focusZ) === Math.sign(p.baseZ)) {
            anchorX = focusX + dir * 6;
            anchorZ = Math.sign(p.baseZ) * 26;
          } else {
            anchorX = THREE.MathUtils.clamp(focusX * dir - 15, -26, 16) * dir;
            anchorZ = p.baseZ * 0.85;
          }
        }

        // Keep attackers mostly onside unless mistiming a tight sprint
        if (anchorX * dir > oppDefLineX * dir - 0.6 && anchorX * dir > 2) {
          anchorX = oppDefLineX - dir * 0.8;
        }

        _target.set(
          THREE.MathUtils.clamp(anchorX, -47, 47),
          0,
          THREE.MathUtils.clamp(anchorZ, -30.5, 30.5),
        );
        const distAnchor = Math.hypot(_target.x - p.pos.x, _target.z - p.pos.z);
        const spd = (distAnchor > 6.5 ? p.maxSpeed * 0.9 : p.maxSpeed * 0.62) * counterBoost;
        this.movePlayerToward(p, _target, Math.min(p.maxSpeed, spd), dt);
      }
    }

    // Resolve solid player-to-player collisions after all movement updates
    this.resolvePlayerCollisions();
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.character.root.position.copy(p.pos);
    }
  }

  private updateGoalkeeperAI(gk: SimPlayer, dir: number, dt: number): void {
    const ownGoalX = dir === 1 ? -52.5 : 52.5;
    const inward = dir;

    if (gk === this.ballCarrier) {
      // GK holds ball briefly, steps toward 6-yard line, then distributes cleanly
      _target.set(ownGoalX + inward * 4.5, 0, THREE.MathUtils.clamp(gk.pos.z, -2.5, 2.5));
      this.movePlayerToward(gk, _target, gk.maxSpeed * 0.55, dt);

      if (this.kickCooldown <= 0 && gk.decisionTimer <= 0) {
        gk.decisionTimer = 0.25;
        let outlet: SimPlayer | null = null;
        let bestScore = -Infinity;
        for (const mate of this.players) {
          if (mate === gk || mate.team !== gk.team || mate.sentOff) continue;
          const d = Math.hypot(mate.pos.x - gk.pos.x, mate.pos.z - gk.pos.z);
          if (d < 10 || d > 44) continue;
          const oppDist = this.getNearestOpponentDist(mate);
          const score = oppDist * 2.2 + (mate.pos.x - gk.pos.x) * dir * 0.6;
          if (score > bestScore) {
            bestScore = score;
            outlet = mate;
          }
        }
        if (outlet) {
          _v1.set(outlet.pos.x - gk.pos.x, 0, outlet.pos.z - gk.pos.z);
          const dist = _v1.length() || 1;
          _v1.divideScalar(dist);
          const isLong = dist > 23;
          const passSpd = THREE.MathUtils.clamp(dist * 0.72 + 7, 12, 23);
          this.launchBall(
            gk,
            _v1.x * passSpd,
            isLong ? 4.8 : 0.4,
            _v1.z * passSpd,
            0,
            isLong ? 'kick' : 'pass',
            0.38,
            0.25,
            0.45,
            0.78,
          );
        }
      }
      return;
    }

    // Angle-bisecting goal-line positioning
    const distBallGoal = Math.hypot(this.ballPos.x - ownGoalX, this.ballPos.z);
    const wideCrossFactor = Math.abs(this.ballPos.z) > 15 ? 0.65 : 1.0;
    const stepOut = THREE.MathUtils.clamp(
      (1.1 + (46 - distBallGoal) * 0.085) * wideCrossFactor,
      0.9,
      4.8,
    );
    let targetX = ownGoalX + inward * stepOut;
    let targetZ = THREE.MathUtils.clamp(this.ballPos.z * 0.34, -2.95, 2.95);

    // Check incoming free-flight shot or cross trajectory
    const bSpd = Math.hypot(this.ballVel.x, this.ballVel.z);
    const headingTowardGoal = this.ballVel.x * (-inward) > 4.2;

    if (!this.ballCarrier && headingTowardGoal) {
      const tHit = (gk.pos.x - this.ballPos.x) / this.ballVel.x;
      if (tHit > 0 && tHit < 1.35) {
        const predZ = this.ballPos.z + this.ballVel.z * tHit;
        const predY = Math.max(
          this.ballRadius,
          this.ballPos.y + this.ballVel.y * tHit - 0.5 * 9.81 * tHit * tHit,
        );
        if (Math.abs(predZ) < 4.5 && predY < 3.1 && gk.reactionTimer <= 0) {
          targetZ = THREE.MathUtils.clamp(predZ, -3.55, 3.55);
          targetX = gk.pos.x;

          const latOffset = predZ - gk.pos.z;
          if (Math.abs(latOffset) > 1.05 && tHit < 0.42 && gk.actionLockTimer <= 0) {
            // Directional diving stretch toward left or right corner!
            const gkFwdX = Math.sin(gk.yaw);
            const gkFwdZ = Math.cos(gk.yaw);
            const cross = gkFwdX * (latOffset) - gkFwdZ * 0;
            gk.animState = cross >= 0 ? 'dive-right' : 'dive-left';
            gk.animTimer = 0.55;
            gk.actionLockTimer = 0.38;
          }
        }
      }
    }

    // Realistic Save / Punch / Parry Evaluation (no impossible auto-saves!)
    const distBall = Math.hypot(this.ballPos.x - gk.pos.x, this.ballPos.z - gk.pos.z);
    if (
      !this.ballCarrier &&
      this.kickCooldown <= 0 &&
      gk.reactionTimer <= 0 &&
      gk !== this.lastBallKicker
    ) {
      if (this.ballPos.y >= 1.68 && this.ballPos.y <= 2.65 && distBall < 1.55) {
        // Punch high cross clear of penalty area
        const clearZ = Math.sign(this.ballPos.z || (Math.random() - 0.5)) * (8 + Math.random() * 6);
        this.launchBall(gk, inward * 14.5, 4.2, clearZ, 0, 'gk-punch', 0.48, 0.34, 0.45, 0.8);
        this.excitement = Math.min(1, this.excitement + 0.3);
      } else if (distBall < 1.72 && this.ballPos.y < 2.42) {
        if (bSpd > 17.5 || distBall > 1.15) {
          // Diving parry / deflection wide of goal or for a rebound
          const pushZ =
            Math.abs(this.ballPos.z) > 0.6
              ? Math.sign(this.ballPos.z) * (7.5 + Math.random() * 5.0)
              : (Math.random() > 0.5 ? 1 : -1) * 9.0;
          const pushX = inward * (5.5 + Math.random() * 4.5);
          const diveAnim: HumanAnimState = pushZ * inward >= 0 ? 'dive-right' : 'dive-left';
          this.launchBall(gk, pushX, 2.2 + Math.random() * 1.4, pushZ, 0, diveAnim, 0.56, 0.42, 0.42, 0.85);
          this.excitement = Math.min(1, this.excitement + 0.38);
        } else if (distBall < 1.18 && this.ballPos.y < 2.1) {
          // Clean catch
          this.ballCarrier = gk;
          this.lastTouchTeam = gk.team;
          this.kickCooldown = 0.65;
          gk.decisionTimer = 0.45;
          this.excitement = Math.min(1, this.excitement + 0.25);
        }
      }
    }

    _target.set(targetX, 0, targetZ);
    const urgencySpd = headingTowardGoal && bSpd > 12 ? gk.maxSpeed * 1.05 : gk.maxSpeed * 0.86;
    this.movePlayerToward(gk, _target, urgencySpd, dt, true);
  }

  private getNearestOpponentDist(targetPlayer: SimPlayer): number {
    let minD = Infinity;
    for (const o of this.players) {
      if (o.sentOff || o.team === targetPlayer.team || o.role === 'GK') continue;
      const d = Math.hypot(o.pos.x - targetPlayer.pos.x, o.pos.z - targetPlayer.pos.z);
      if (d < minD) minD = d;
    }
    return minD;
  }

  private isPassLaneBlocked(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    attackerTeam: 'home' | 'away',
  ): boolean {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1) return false;
    for (const opp of this.players) {
      if (opp.sentOff || opp.team === attackerTeam || opp.role === 'GK') continue;
      const apx = opp.pos.x - ax;
      const apz = opp.pos.z - az;
      const t = (apx * abx + apz * abz) / lenSq;
      if (t > 0.12 && t < 0.88) {
        const px = apx - t * abx;
        const pz = apz - t * abz;
        if (px * px + pz * pz < 2.25) return true;
      }
    }
    return false;
  }

  private updateBallCarrierAI(
    p: SimPlayer,
    dir: number,
    oppDefLineX: number,
    dt: number,
  ): void {
    const goalX = dir * (PITCH_LENGTH / 2);
    const distToGoal = Math.hypot(goalX - p.pos.x, 0 - p.pos.z);

    // Inspect defensive pressure & obstacle avoidance while dribbling
    let nearestOppDist = Infinity;
    let dodgeX = 0;
    let dodgeZ = 0;
    for (const opp of this.players) {
      if (opp.sentOff || opp.team === p.team || opp.role === 'GK') continue;
      const dx = opp.pos.x - p.pos.x;
      const dz = opp.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < nearestOppDist) nearestOppDist = d;
      if (d < 5.5 && dx * dir > -0.5) {
        const w = (5.5 - d) / 5.5;
        const sideSign = dz >= 0 ? -1 : 1;
        dodgeX -= dir * w * 1.6;
        dodgeZ += sideSign * w * 4.2;
      }
    }

    const aimZGoal = THREE.MathUtils.clamp(p.pos.z * 0.45 + dodgeZ, -22, 22);
    _target.set(
      THREE.MathUtils.clamp(goalX + dodgeX, -50, 50),
      0,
      aimZGoal,
    );
    this.movePlayerToward(p, _target, p.maxSpeed * 0.94, dt);

    if (this.kickCooldown > 0 || p.actionLockTimer > 0) return;
    if (p.decisionTimer > 0 && nearestOppDist > 2.6) return;
    p.decisionTimer = 0.2 + Math.random() * 0.16;

    // 1. Evaluate Shooting Opportunity
    const inShootingRange = distToGoal < (p.role === 'FWD' ? 29 : 25) && Math.abs(p.pos.z) < 20;
    if (inShootingRange) {
      const oppGk = this.players.find((g) => g.team !== p.team && g.role === 'GK' && !g.sentOff);
      const gkZ = oppGk ? oppGk.pos.z : 0;
      const gkStepOut = oppGk ? Math.abs(oppGk.pos.x - goalX) : 2;
      const openCornerZ = gkZ >= 0 ? -(2.1 + Math.random() * 1.45) : (2.1 + Math.random() * 1.45);
      const pressureScatter = nearestOppDist < 3.0 ? (Math.random() - 0.5) * 2.6 : (Math.random() - 0.5) * 1.1;
      const aimZ = openCornerZ + pressureScatter;

      const shotChance =
        distToGoal < 16 ? 0.86 : distToGoal < 22 ? 0.62 : 0.36;

      if (Math.random() < shotChance) {
        _v1.set(goalX - p.pos.x, 0, aimZ - p.pos.z).normalize();
        const isChip = gkStepOut > 4.2 && distToGoal < 22 && Math.random() < 0.35;
        const power = isChip ? 17.5 + Math.random() * 3 : 23 + Math.random() * 7.5;
        const vy = isChip ? 4.5 + Math.random() * 1.1 : 0.7 + Math.random() * 2.2;
        const spinY = !isChip ? Math.sign(aimZ) * dir * (1.3 + Math.random() * 1.5) : 0;
        this.launchBall(p, _v1.x * power, vy, _v1.z * power, spinY, 'kick', 0.38, 0.28, 0.52, 0.95);
        this.excitement = Math.min(1, this.excitement + 0.42);
        return;
      }
    }

    // 2. Evaluate Cross from Wide Final Third
    const inWideCrossZone = p.pos.x * dir > 30 && Math.abs(p.pos.z) > 13.5;
    if (inWideCrossZone && Math.random() < 0.72) {
      let boxTarget: SimPlayer | null = null;
      let bestBoxScore = -Infinity;
      for (const mate of this.players) {
        if (mate === p || mate.team !== p.team || mate.sentOff || mate.role === 'GK') continue;
        if (mate.pos.x * dir > 31 && Math.abs(mate.pos.z) < 13) {
          const score = mate.pos.x * dir - Math.abs(mate.pos.z) * 0.5;
          if (score > bestBoxScore) {
            bestBoxScore = score;
            boxTarget = mate;
          }
        }
      }
      if (boxTarget) {
        const leadX = boxTarget.pos.x + boxTarget.vel.x * 0.45;
        const leadZ = boxTarget.pos.z + boxTarget.vel.z * 0.45;
        _v1.set(leadX - p.pos.x, 0, leadZ - p.pos.z);
        const dist = _v1.length() || 1;
        _v1.divideScalar(dist);
        const crossSpd = THREE.MathUtils.clamp(dist * 0.68 + 6.5, 13, 21);
        const spin = -Math.sign(p.pos.z) * dir * 2.4;
        this.launchBall(p, _v1.x * crossSpd, 4.9 + Math.random() * 1.2, _v1.z * crossSpd, spin, 'kick', 0.38, 0.26, 0.45, 0.85);
        return;
      }
    }

    // 3. Evaluate Passing (Short, Through Ball, Long Switch, or Under-Pressure Clearance)
    const underHeavyPressure = nearestOppDist < 3.4;
    const freeSpaceAhead = nearestOppDist > 4.2 && p.pos.x * dir < 26;
    const passUrgency = underHeavyPressure
      ? 0.82
      : freeSpaceAhead
      ? 0.22
      : p.role === 'DEF'
      ? 0.56
      : p.role === 'MID'
      ? 0.44
      : 0.28;

    if (Math.random() < passUrgency) {
      let bestMate: SimPlayer | null = null;
      let bestScore = -Infinity;

      for (const mate of this.players) {
        if (mate === p || mate.team !== p.team || mate.sentOff || mate.role === 'GK') continue;
        const d = Math.hypot(mate.pos.x - p.pos.x, mate.pos.z - p.pos.z);
        if (d < 6.0 || d > 40) continue;

        const progress = (mate.pos.x - p.pos.x) * dir;
        const space = Math.min(8, this.getNearestOpponentDist(mate));
        const laneBlocked = this.isPassLaneBlocked(p.pos.x, p.pos.z, mate.pos.x, mate.pos.z, p.team);
        const offsideMargin = (mate.pos.x - oppDefLineX) * dir;
        const offsidePenalty = offsideMargin > 1.2 ? -35 : offsideMargin > 0.2 ? -6 : 0;
        const backPassPenalty = !underHeavyPressure && progress < -3 ? -10 : 0;

        const score =
          progress * 1.8 +
          space * 2.4 -
          d * 0.16 -
          (laneBlocked ? 15 : 0) +
          offsidePenalty +
          backPassPenalty +
          Math.random() * 4;

        if (score > bestScore) {
          bestScore = score;
          bestMate = mate;
        }
      }

      const minPassThreshold = underHeavyPressure ? -4 : 5.5;
      if (bestMate && bestScore > minPassThreshold) {
        const dist = Math.hypot(bestMate.pos.x - p.pos.x, bestMate.pos.z - p.pos.z);
        const isLong = dist > 22;
        const isThroughBall =
          !isLong &&
          (bestMate.pos.x - p.pos.x) * dir > 7 &&
          Math.hypot(bestMate.vel.x, bestMate.vel.z) > 3.0;

        const passSpeed = THREE.MathUtils.clamp(dist * 0.78 + 6.5, 11, isLong ? 23.5 : 19.5);
        const leadTime = THREE.MathUtils.clamp(dist / passSpeed, 0.15, 0.72);
        const aimX = THREE.MathUtils.clamp(
          bestMate.pos.x + bestMate.vel.x * leadTime + (isThroughBall ? dir * 2.5 : 0),
          -50,
          50,
        );
        const aimZ = THREE.MathUtils.clamp(bestMate.pos.z + bestMate.vel.z * leadTime, -31.5, 31.5);

        _v1.set(aimX - p.pos.x, 0, aimZ - p.pos.z).normalize();
        const vy = isLong ? 3.8 + Math.random() * 1.2 : 0.25;
        this.launchBall(
          p,
          _v1.x * passSpeed,
          vy,
          _v1.z * passSpeed,
          0,
          isLong ? 'kick' : 'pass',
          isLong ? 0.36 : 0.28,
          isLong ? 0.26 : 0.18,
          0.38,
          isLong ? 0.78 : 0.56,
        );

        if (!this.ambientOnly && p.role !== 'GK') {
          this.checkPassOffside(p, bestMate, dir);
        }
        return;
      }

      // Emergency clearance if trapped in own defensive box
      if (underHeavyPressure && p.pos.x * dir < -34) {
        _v1.set(dir * 0.85, 0, Math.sign(p.pos.z || 1) * 0.45).normalize();
        this.launchBall(p, _v1.x * 22, 4.5, _v1.z * 22, 0, 'kick', 0.36, 0.26, 0.42, 0.88);
      }
    }
  }

  private checkPassOffside(passer: SimPlayer, receiver: SimPlayer, dir: number): void {
    // Evaluate all defending players along attacking direction to find 2nd-last opponent
    let def1: SimPlayer | null = null;
    let def2: SimPlayer | null = null;
    let d1 = -Infinity;
    let d2 = -Infinity;
    for (const o of this.players) {
      if (o.team === passer.team || o.sentOff) continue;
      const proj = o.pos.x * dir;
      if (proj > d1) {
        d2 = d1;
        def2 = def1;
        d1 = proj;
        def1 = o;
      } else if (proj > d2) {
        d2 = proj;
        def2 = o;
      }
    }

    const secondLastOppX = d2 > -Infinity ? d2 : 48;
    const ballProjX = this.ballPos.x * dir;
    const offsideBoundaryProj = Math.max(secondLastOppX, ballProjX);

    // Check intended receiver AND any farther-forward active attacker in opponent half
    let checkedAttacker = receiver;
    let maxFwdProj = receiver.pos.x * dir;
    for (const mate of this.players) {
      if (mate === passer || mate.team !== passer.team || mate.sentOff || mate.role === 'GK') continue;
      const proj = mate.pos.x * dir;
      const zClose = Math.abs(mate.pos.z - receiver.pos.z) < 10.5;
      if (proj > maxFwdProj && zClose) {
        maxFwdProj = proj;
        checkedAttacker = mate;
      }
    }

    if (maxFwdProj <= 0) return; // Own half -> cannot be offside

    const gapMeters = maxFwdProj - offsideBoundaryProj;
    const isOffside = gapMeters > 0.12;
    const lineX = offsideBoundaryProj * dir;

    const passMeta: PassMomentMeta = {
      offsideLineX: lineX,
      attackerLineX: checkedAttacker.pos.x,
      defenderZ: def2?.pos.z ?? 0,
      attackerZ: checkedAttacker.pos.z,
      offsideGapMeters: Number(gapMeters.toFixed(2)),
      isOffsidePass: isOffside,
      attackerLabel: `#${checkedAttacker.number} ${checkedAttacker.name}`,
      defenderLabel: def2 ? `#${def2.number} ${def2.name}` : '2nd-Last Defender',
    };

    // Force-record exact moment of the pass so VAR freezes on this exact frame!
    if (gapMeters > -3.2) {
      this.currentOffsideLineX = lineX;
      this.currentAttackerLineX = checkedAttacker.pos.x;
      this.currentDefenderZ = passMeta.defenderZ;
      this.currentAttackerZ = passMeta.attackerZ;
      this.lastForwardPassMeta = {
        time: this.matchClockSeconds,
        team: passer.team,
        meta: passMeta,
      };
      this.replay.recordStep(
        0,
        this.matchClockSeconds,
        this.ballPos,
        this.ballMesh.rotation.x,
        this.ballMesh.rotation.z,
        this.refPos,
        this.refYaw,
        Math.hypot(this.refVel.x, this.refVel.z),
        this.refAnimState,
        passMeta.offsideLineX,
        passMeta.attackerLineX,
        passMeta.defenderZ,
        passMeta.attackerZ,
        this.players,
        this.assistants,
        true,
        passMeta,
      );
    }

    if (isOffside) {
      this.offsideDetected = {
        team: passer.team,
        x: lineX,
        z: checkedAttacker.pos.z,
      };
      const ar = lineX >= 0 ? this.assistants[0] : this.assistants[1];
      this.emitAssistantSignal(
        ar,
        'offside',
        `OFFSIDE FLAG — #${checkedAttacker.number} ${checkedAttacker.name}`,
        passer.team === 'home' ? 'away' : 'home',
        { x: checkedAttacker.pos.x, z: checkedAttacker.pos.z },
      );

      this.activeIncident = {
        id: `off-${Date.now()}`,
        type: 'offside-call',
        title: 'POSSIBLE OFFSIDE',
        subtitle: `${ar.name} flagged #${checkedAttacker.number} ${checkedAttacker.name} (+${gapMeters.toFixed(2)}m)`,
        offendingTeam: passer.team,
        offendingPlayerName: checkedAttacker.name,
        offendingPlayerNumber: checkedAttacker.number,
        position: { x: checkedAttacker.pos.x, z: checkedAttacker.pos.z },
        inPenaltyBox: false,
        recommendedAction: 'offside',
        timeRemaining: 7.0,
        resolved: false,
        varEligible: true,
        originalDecision: 'Offside Flag Raised',
      };

      this.replay.captureIncidentClip(
        { x: checkedAttacker.pos.x, z: checkedAttacker.pos.z },
        `OFFSIDE CHECK — #${checkedAttacker.number} ${checkedAttacker.name}`,
        'offside-call',
        passMeta,
      );
      this.varNotification = {
        title: 'VAR OFFSIDE CHECK',
        subtitle: `${passMeta.attackerLabel} vs ${passMeta.defenderLabel} (+${gapMeters.toFixed(2)}m)`,
        type: 'offside-call',
      };
      this.varNotificationTimer = 8.0;
    } else if (gapMeters > -0.75 && maxFwdProj > 18 && !this.activeIncident) {
      // Tight onside call near attacking box: capture incident clip so VAR CHECK can verify onside!
      this.replay.captureIncidentClip(
        { x: checkedAttacker.pos.x, z: checkedAttacker.pos.z },
        `TIGHT ONSIDE / LINE CHECK — #${checkedAttacker.number} ${checkedAttacker.name}`,
        'offside-call',
        passMeta,
      );
    }
  }

  private attemptTackle(tackler: SimPlayer, victim: SimPlayer): void {
    tackler.animState = 'tackle';
    tackler.animTimer = 0.5;
    tackler.actionLockTimer = 0.42;
    tackler.tackleCooldown = 2.2;

    const roll = Math.random();
    if (this.ambientOnly || this.incidentCooldown > 0 || this.activeIncident) {
      if (roll < 0.55) {
        this.ballCarrier = tackler;
        this.lastTouchTeam = tackler.team;
        this.kickCooldown = 0.32;
        victim.tackleCooldown = 0.72;
        victim.actionLockTimer = 0.22;
      } else if (roll < 0.76) {
        // Knock ball loose in the challenge rather than instant clean steal
        const angle = Math.random() * Math.PI * 2;
        this.ballCarrier = null;
        this.ballVel.set(Math.cos(angle) * 7.5, 0.8, Math.sin(angle) * 7.5);
        this.kickCooldown = 0.22;
        victim.actionLockTimer = 0.22;
      }
      return;
    }
    const inBox =
      Math.abs(victim.pos.x) > PITCH_LENGTH / 2 - 16.5 &&
      Math.abs(victim.pos.z) < 20.16 &&
      Math.sign(victim.pos.x) !== (victim.team === 'home' ? -1 : 1);

    if (roll < 0.48) {
      this.ballCarrier = tackler;
      this.lastTouchTeam = tackler.team;
      this.kickCooldown = 0.45;
      victim.tackleCooldown = 0.72;
      victim.actionLockTimer = 0.22;

      if (this.config.mode === 'training' && this.config.trainingDrill === 'fouls') {
        this.activeIncident = {
          id: `inc-${Date.now()}`,
          type: 'clean-tackle',
          title: 'CHALLENGE IN PLAY',
          subtitle: `#${tackler.number} ${tackler.name} won the ball cleanly`,
          offendingTeam: tackler.team,
          offendingPlayerName: tackler.name,
          offendingPlayerNumber: tackler.number,
          position: { x: victim.pos.x, z: victim.pos.z },
          inPenaltyBox: inBox,
          recommendedAction: 'play-on',
          timeRemaining: 5.5,
          resolved: false,
          varEligible: true,
          originalDecision: 'Play On',
        };
        this.replay.captureIncidentClip(
          { x: victim.pos.x, z: victim.pos.z },
          `TACKLE REVIEW — #${tackler.number} ${tackler.name}`,
          'clean-tackle',
        );
      }
      return;
    }

    this.incidentCooldown = 9.0;
    this.excitement = Math.min(1, this.excitement + 0.55);

    let type: ActiveIncident['type'] = 'foul-minor';
    let rec: ActiveIncident['recommendedAction'] = 'foul-freekick';
    let title = 'CARELESS FOUL!';

    if (inBox) {
      type = 'penalty-foul';
      rec = 'penalty';
      title = 'PENALTY BOX INCIDENT!';
    } else if (roll > 0.85) {
      type = 'foul-serious';
      rec = 'red-card';
      title = 'SERIOUS FOUL PLAY (RED CARD CHECK)!';
    } else if (roll > 0.68) {
      type = 'foul-reckless';
      rec = 'yellow-card';
      title = 'RECKLESS CHALLENGE!';
    }

    const ar = victim.pos.x >= 0 ? this.assistants[0] : this.assistants[1];
    if (inBox || roll > 0.72) {
      this.emitAssistantSignal(
        ar,
        'foul-alert',
        inBox
          ? `AR ALERT: PENALTY AREA FOUL`
          : `AR ALERT: SERIOUS FOUL (#${tackler.number})`,
        victim.team,
        { x: victim.pos.x, z: victim.pos.z },
      );
    }

    this.activeIncident = {
      id: `inc-${Date.now()}`,
      type,
      title,
      subtitle: `#${tackler.number} ${tackler.name} challenged #${victim.number} ${victim.name}`,
      offendingTeam: tackler.team,
      offendingPlayerName: tackler.name,
      offendingPlayerNumber: tackler.number,
      position: { x: victim.pos.x, z: victim.pos.z },
      inPenaltyBox: inBox,
      recommendedAction: rec,
      timeRemaining: 7.5,
      resolved: false,
      varEligible: true,
      originalDecision: inBox ? 'Penalty Area Review' : 'Foul Under Review',
    };

    this.replay.captureIncidentClip(
      { x: victim.pos.x, z: victim.pos.z },
      `${title} — #${tackler.number} ${tackler.name}`,
      type,
    );

    if (type === 'penalty-foul' || type === 'foul-serious') {
      this.varNotification = {
        title: type === 'penalty-foul' ? 'VAR PENALTY CHECK' : 'VAR DIRECT RED CARD CHECK',
        subtitle: `#${tackler.number} ${tackler.name} on #${victim.number} ${victim.name}`,
        type,
      };
      this.varNotificationTimer = 8.0;
    }

    this.ballCarrier = null;
    this.ballVel.set((Math.random() - 0.5) * 6, 1.4, (Math.random() - 0.5) * 6);
  }

  private movePlayerToward(
    p: SimPlayer,
    target: THREE.Vector3,
    maxSpd: number,
    dt: number,
    alwaysFaceBall = false,
  ): void {
    if (p.actionLockTimer > 0) {
      // Natural momentum follow-through without sideways sliding during kicks/tackles/dives
      const slideDamp = p.animState === 'tackle' || p.animState.startsWith('dive') ? 4.2 : 7.5;
      p.vel.x = THREE.MathUtils.damp(p.vel.x, 0, slideDamp, dt);
      p.vel.z = THREE.MathUtils.damp(p.vel.z, 0, slideDamp, dt);
      p.pos.x += p.vel.x * dt;
      p.pos.z += p.vel.z * dt;
      const spd = Math.hypot(p.vel.x, p.vel.z);
      const pose: HumanAnimState = p.animTimer > 0 ? p.animState : 'idle';
      p.animState = pose;
      p.character.updatePose(dt, spd, p.maxSpeed, pose, p.animTimer);
      return;
    }

    _v2.subVectors(target, p.pos);
    _v2.y = 0;
    const dist = _v2.length();
    const curSpd = Math.hypot(p.vel.x, p.vel.z);

    let desiredVx = 0;
    let desiredVz = 0;

    if (dist > 0.25) {
      const dirX = _v2.x / dist;
      const dirZ = _v2.z / dist;
      // Turning momentum penalty so players slow slightly to plant & turn instead of sliding
      let turnScale = 1.0;
      if (curSpd > 2.0) {
        const dot = (p.vel.x * dirX + p.vel.z * dirZ) / curSpd;
        turnScale = THREE.MathUtils.clamp(0.45 + 0.55 * Math.max(0, dot), 0.44, 1.0);
      }

      const staminaScale = 0.88 + 0.12 * (p.stamina / 100);
      const targetSpd = Math.min(maxSpd * staminaScale * turnScale, dist * 3.1);
      desiredVx = dirX * targetSpd;
      desiredVz = dirZ * targetSpd;

      if (targetSpd > p.maxSpeed * 0.85) {
        p.stamina = Math.max(0, p.stamina - dt * 6.5);
      } else {
        p.stamina = Math.min(100, p.stamina + dt * 5.0);
      }
    } else {
      p.stamina = Math.min(100, p.stamina + dt * 9.0);
    }

    const desiredMag = Math.hypot(desiredVx, desiredVz);
    const rate = desiredMag >= curSpd ? 5.6 : 8.4; // Decelerate crisply, accelerate naturally
    p.vel.x = THREE.MathUtils.damp(p.vel.x, desiredVx, rate, dt);
    p.vel.z = THREE.MathUtils.damp(p.vel.z, desiredVz, rate, dt);
    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;

    const spd = Math.hypot(p.vel.x, p.vel.z);
    if (!alwaysFaceBall && spd > 0.45) {
      const targetYaw = Math.atan2(p.vel.x, p.vel.z);
      let diff = targetYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 8.5);
    } else {
      const lookYaw = Math.atan2(this.ballPos.x - p.pos.x, this.ballPos.z - p.pos.z);
      let diff = lookYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 6.0);
    }

    p.character.root.rotation.y = p.yaw;

    const pose: HumanAnimState =
      p.animTimer > 0 ? p.animState : spd > 0.25 ? 'move' : 'idle';
    p.animState = pose;
    p.character.updatePose(dt, spd, p.maxSpeed, pose, p.animTimer);
  }

  private resolvePlayerCollisions(): void {
    const minSep = 0.88;
    const minSepSq = minSep * minSep;
    const count = this.players.length;

    for (let i = 0; i < count; i++) {
      const a = this.players[i];
      if (a.sentOff) continue;
      for (let j = i + 1; j < count; j++) {
        const b = this.players[j];
        if (b.sentOff) continue;

        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < minSepSq) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          const overlap = (minSep - d) * 0.5;
          a.pos.x -= nx * overlap;
          a.pos.z -= nz * overlap;
          b.pos.x += nx * overlap;
          b.pos.z += nz * overlap;

          // Cancel inward relative velocity along collision normal
          const relVx = b.vel.x - a.vel.x;
          const relVz = b.vel.z - a.vel.z;
          const relDotN = relVx * nx + relVz * nz;
          if (relDotN < 0) {
            const impulse = relDotN * 0.55;
            a.vel.x += nx * impulse;
            a.vel.z += nz * impulse;
            b.vel.x -= nx * impulse;
            b.vel.z -= nz * impulse;
          }
        }
      }

      a.pos.x = THREE.MathUtils.clamp(a.pos.x, -54.5, 54.5);
      a.pos.z = THREE.MathUtils.clamp(a.pos.z, -36.5, 36.5);
    }
  }

  private updatePlayersCelebration(dt: number): void {
    const scoringTeam = this.lastTouchTeam;
    for (const p of this.players) {
      if (p.sentOff) continue;
      if (p.team === scoringTeam) {
        p.vel.x = THREE.MathUtils.damp(p.vel.x, 0, 3.0, dt);
        p.vel.z = THREE.MathUtils.damp(p.vel.z, 0, 3.0, dt);
        p.pos.x += p.vel.x * dt;
        p.pos.z += p.vel.z * dt;
        p.character.root.position.copy(p.pos);
        p.animState = 'celebrate';
        p.character.updatePose(dt, 0, p.maxSpeed, 'celebrate', 0);
      } else {
        p.vel.x = THREE.MathUtils.damp(p.vel.x, 0, 4.0, dt);
        p.vel.z = THREE.MathUtils.damp(p.vel.z, 0, 4.0, dt);
        p.animState = 'waiting';
        p.character.updatePose(dt, 0, p.maxSpeed, 'waiting', 0);
      }
    }
  }

  private updateSentOffPlayers(dt: number): void {
    for (const p of this.players) {
      if (!p.sentOff) continue;
      _target.set(0, 0, -40.5);
      if (Math.hypot(p.pos.x - _target.x, p.pos.z - _target.z) > 1.5) {
        this.movePlayerToward(p, _target, 3.2, dt);
      } else {
        p.character.root.visible = false;
      }
    }
  }

  private findNearestPlayerToRef(maxDist: number): SimPlayer | null {
    let best: SimPlayer | null = null;
    let bestD = maxDist;
    for (const p of this.players) {
      if (p.sentOff) continue;
      const d = Math.hypot(p.pos.x - this.refPos.x, p.pos.z - this.refPos.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  private findNearestPlayerToPoint(
    x: number,
    z: number,
    teamFilter?: 'home' | 'away',
  ): SimPlayer | null {
    let best: SimPlayer | null = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.sentOff) continue;
      if (teamFilter && p.team !== teamFilter) continue;
      const d = Math.hypot(p.pos.x - x, p.pos.z - z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  public getHudSnapshot(cameraMode: CameraMode): MatchHudSnapshot {
    const nearest = this.findNearestPlayerToRef(16);
    const nearestInfo: NearestPlayerInfo | null = nearest
      ? {
          id: nearest.id,
          name: nearest.name,
          number: nearest.number,
          team: nearest.team,
          distance: Math.hypot(nearest.pos.x - this.refPos.x, nearest.pos.z - this.refPos.z),
          yellowCards: nearest.yellowCards,
          redCard: nearest.redCard,
        }
      : null;

    const minimap: MinimapEntity[] = [];
    for (const p of this.players) {
      if (p.sentOff) continue;
      minimap.push({
        x: p.pos.x / (PITCH_LENGTH / 2),
        z: p.pos.z / (PITCH_WIDTH / 2),
        kind: p.team,
        hasYellow: p.yellowCards > 0,
      });
    }
    for (const ar of this.assistants) {
      minimap.push({
        x: ar.pos.x / (PITCH_LENGTH / 2),
        z: ar.pos.z / (PITCH_WIDTH / 2),
        kind: 'assistant',
      });
    }
    minimap.push({
      x: this.refPos.x / (PITCH_LENGTH / 2),
      z: this.refPos.z / (PITCH_WIDTH / 2),
      kind: 'referee',
    });
    minimap.push({
      x: this.ballPos.x / (PITCH_LENGTH / 2),
      z: this.ballPos.z / (PITCH_WIDTH / 2),
      kind: 'ball',
    });

    const accuracy =
      this.totalCalls > 0 ? Math.round((this.correctCalls / this.totalCalls) * 100) : 100;

    return {
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      matchClockSeconds: this.matchClockSeconds,
      half: this.half,
      addedTimeMinutes: this.addedTimeMinutes,
      phase: this.phase,
      stamina: Math.round(this.refStamina),
      isSprinting: this.refIsSprinting,
      refSpeedLabel: this.refSpeedLabel,
      distanceCoveredMeters: Math.round(this.distanceCoveredMeters),
      positioningScore: Math.round(this.positioningScore),
      decisionAccuracy: accuracy,
      cameraMode,
      homeYellowCards: this.homeYellow,
      awayYellowCards: this.awayYellow,
      homeRedCards: this.homeRed,
      awayRedCards: this.awayRed,
      foulsCalled: this.foulsCalled,
      correctCalls: this.correctCalls,
      totalCalls: this.totalCalls,
      activeIncident: this.activeIncident,
      varNotification: this.varNotification,
      assistantSignals: this.assistantSignals,
      lastCallBanner: this.lastCallBanner,
      nearestPlayer: nearestInfo,
      varReviewOpen: this.replay.state.active && this.replay.state.isVarReview,
      replayState: { ...this.replay.state },
      varPromptReady:
        Boolean(this.activeIncident?.varEligible) || Boolean(this.varNotification),
      trainingScore: Math.round(this.trainingScore),
      trainingPrompt: this.trainingPrompt,
      minimap,
      refYaw: this.refYaw,
    };
  }

  public dispose(): void {
    this.refereeChar.dispose();
    this.assistants.forEach((a) => a.character.dispose());
    this.players.forEach((p) => p.character.dispose());
    this.contactShadowTex.dispose();
    this.ballTex.dispose();
    this.ballMesh.geometry.dispose();
    (this.ballMesh.material as THREE.Material).dispose();
    this.offsideLineMesh.geometry.dispose();
    (this.offsideLineMesh.material as THREE.Material).dispose();
    this.attackerLineMesh.geometry.dispose();
    (this.attackerLineMesh.material as THREE.Material).dispose();
    this.defenderMarkerMesh.geometry.dispose();
    (this.defenderMarkerMesh.material as THREE.Material).dispose();
    this.attackerMarkerMesh.geometry.dispose();
    (this.attackerMarkerMesh.material as THREE.Material).dispose();
  }
}
