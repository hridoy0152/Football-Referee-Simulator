import * as THREE from 'three';
import { BroadcastCameraId, IncidentType, ReplayPlaybackState } from '../types/game';
import { HumanAnimState } from './HumanCharacter';

export interface RecordedActorFrame {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  animState: HumanAnimState;
  animTimer: number;
  visible: boolean;
}

export interface PassMomentMeta {
  offsideLineX: number;
  attackerLineX: number;
  defenderZ: number;
  attackerZ: number;
  offsideGapMeters: number;
  isOffsidePass: boolean;
  attackerLabel: string;
  defenderLabel: string;
}

export interface RecordedMatchFrame {
  time: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballRotX: number;
  ballRotZ: number;
  refX: number;
  refZ: number;
  refYaw: number;
  refSpeed: number;
  refAnimState: HumanAnimState;
  offsideLineX: number;
  attackerLineX: number;
  defenderZ: number;
  attackerZ: number;
  isPassMoment: boolean;
  passMeta: PassMomentMeta | null;
  players: RecordedActorFrame[];
  assistants: RecordedActorFrame[];
}

export interface ReplayPlayerSource {
  pos: THREE.Vector3;
  yaw: number;
  vel: THREE.Vector3;
  animState: HumanAnimState;
  animTimer: number;
  sentOff: boolean;
  character: { root: THREE.Object3D };
}

export interface ReplayAssistantSource {
  pos: THREE.Vector3;
  yaw: number;
  vel: THREE.Vector3;
  animState: HumanAnimState;
  animTimer: number;
}

const MAX_BUFFER_FRAMES = 420; // ~14s at 30fps

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class ReplaySystem {
  private ring: RecordedMatchFrame[] = [];
  private recordAccum = 0;

  // Captured clip for active replay / VAR review
  public clipFrames: RecordedMatchFrame[] = [];
  public incidentPos = new THREE.Vector3(0, 0, 0);
  public incidentFrameIndex = 0;
  public passFrameIndex: number | null = null;
  private clipCaptureTime = -1;

  // Snapshot of live match state before VAR approach / replay starts
  private savedLiveFrame: RecordedMatchFrame | null = null;
  private interpFrame: RecordedMatchFrame | null = null;

  public state: ReplayPlaybackState = {
    active: false,
    isVarReview: false,
    playing: true,
    speed: 0.5,
    currentFrame: 0,
    totalFrames: 0,
    incidentFrame: 0,
    passFrame: null,
    frozenAtPass: false,
    offsideLineX: 0,
    attackerLineX: 0,
    offsideGapMeters: null,
    isOffsidePass: null,
    attackerLabel: '',
    defenderLabel: '',
    cameraId: 'main-broadcast',
    multiScreen: false,
    zoom: 1.0,
    showOffsideLine: false,
    incidentTitle: '',
    incidentType: null,
  };

  private playbackFloatFrame = 0;

  private createEmptyFrame(playerCount: number, assistantCount: number): RecordedMatchFrame {
    const players: RecordedActorFrame[] = [];
    for (let i = 0; i < playerCount; i++) {
      players.push({
        x: 0,
        z: 0,
        yaw: 0,
        speed: 0,
        animState: 'idle',
        animTimer: 0,
        visible: true,
      });
    }
    const assistants: RecordedActorFrame[] = [];
    for (let i = 0; i < assistantCount; i++) {
      assistants.push({
        x: 0,
        z: 0,
        yaw: 0,
        speed: 0,
        animState: 'idle',
        animTimer: 0,
        visible: true,
      });
    }
    return {
      time: 0,
      ballX: 0,
      ballY: 0.115,
      ballZ: 0,
      ballRotX: 0,
      ballRotZ: 0,
      refX: 0,
      refZ: 0,
      refYaw: 0,
      refSpeed: 0,
      refAnimState: 'idle',
      offsideLineX: 0,
      attackerLineX: 0,
      defenderZ: 0,
      attackerZ: 0,
      isPassMoment: false,
      passMeta: null,
      players,
      assistants,
    };
  }

  public recordStep(
    dt: number,
    matchTime: number,
    ballPos: THREE.Vector3,
    ballRotX: number,
    ballRotZ: number,
    refPos: THREE.Vector3,
    refYaw: number,
    refSpeed: number,
    refAnimState: HumanAnimState,
    offsideLineX: number,
    attackerLineX: number,
    defenderZ: number,
    attackerZ: number,
    players: ReplayPlayerSource[],
    assistants: ReplayAssistantSource[],
    forceRecord = false,
    passMeta: PassMomentMeta | null = null,
  ): void {
    this.recordAccum += dt;
    if (!forceRecord && this.recordAccum < 1 / 30) return;
    if (!forceRecord) {
      this.recordAccum = 0;
    }

    const frame = this.createEmptyFrame(players.length, assistants.length);
    this.writeIntoFrame(
      frame,
      matchTime,
      ballPos,
      ballRotX,
      ballRotZ,
      refPos,
      refYaw,
      refSpeed,
      refAnimState,
      offsideLineX,
      attackerLineX,
      defenderZ,
      attackerZ,
      players,
      assistants,
      Boolean(passMeta),
      passMeta,
    );

    this.ring.push(frame);
    if (this.ring.length > MAX_BUFFER_FRAMES) {
      this.ring.shift();
      if (this.passFrameIndex !== null) {
        // Keep clip state unaffected; ring shifts are separate from captured clipFrames
      }
    }
  }

  private writeIntoFrame(
    frame: RecordedMatchFrame,
    matchTime: number,
    ballPos: THREE.Vector3,
    ballRotX: number,
    ballRotZ: number,
    refPos: THREE.Vector3,
    refYaw: number,
    refSpeed: number,
    refAnimState: HumanAnimState,
    offsideLineX: number,
    attackerLineX: number,
    defenderZ: number,
    attackerZ: number,
    players: ReplayPlayerSource[],
    assistants: ReplayAssistantSource[],
    isPassMoment = false,
    passMeta: PassMomentMeta | null = null,
  ): void {
    frame.time = matchTime;
    frame.ballX = ballPos.x;
    frame.ballY = ballPos.y;
    frame.ballZ = ballPos.z;
    frame.ballRotX = ballRotX;
    frame.ballRotZ = ballRotZ;
    frame.refX = refPos.x;
    frame.refZ = refPos.z;
    frame.refYaw = refYaw;
    frame.refSpeed = refSpeed;
    frame.refAnimState = refAnimState;
    frame.offsideLineX = passMeta ? passMeta.offsideLineX : offsideLineX;
    frame.attackerLineX = passMeta ? passMeta.attackerLineX : attackerLineX;
    frame.defenderZ = passMeta ? passMeta.defenderZ : defenderZ;
    frame.attackerZ = passMeta ? passMeta.attackerZ : attackerZ;
    frame.isPassMoment = isPassMoment;
    frame.passMeta = passMeta;

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const dst = frame.players[i];
      dst.x = p.pos.x;
      dst.z = p.pos.z;
      dst.yaw = p.yaw;
      dst.speed = Math.hypot(p.vel.x, p.vel.z);
      dst.animState = p.animState;
      dst.animTimer = p.animTimer;
      dst.visible = p.character.root.visible;
    }

    for (let i = 0; i < assistants.length; i++) {
      const a = assistants[i];
      const dst = frame.assistants[i];
      dst.x = a.pos.x;
      dst.z = a.pos.z;
      dst.yaw = a.yaw;
      dst.speed = Math.hypot(a.vel.x, a.vel.z);
      dst.animState = a.animState;
      dst.animTimer = a.animTimer;
      dst.visible = true;
    }
  }

  public captureIncidentClip(
    incidentPos: { x: number; z: number },
    title: string,
    type: IncidentType | null,
    explicitPassMeta: PassMomentMeta | null = null,
  ): void {
    if (this.ring.length === 0) return;

    // Capture full build-up (~9s = up to 270 frames) leading into the incident
    const sliceCount = Math.min(this.ring.length, 270);
    this.clipFrames = this.ring.slice(this.ring.length - sliceCount);
    this.incidentPos.set(incidentPos.x, 0, incidentPos.z);
    this.incidentFrameIndex = Math.max(0, this.clipFrames.length - 1);
    this.clipCaptureTime = this.clipFrames[this.clipFrames.length - 1].time;

    // Locate the most recent pass moment in the captured clip
    let foundPassIdx: number | null = null;
    for (let i = this.clipFrames.length - 1; i >= 0; i--) {
      if (this.clipFrames[i].isPassMoment) {
        foundPassIdx = i;
        break;
      }
    }

    // If caller supplied explicit passMeta and no pass marker was tagged yet, tag near incident
    if (foundPassIdx === null && explicitPassMeta) {
      foundPassIdx = Math.max(0, this.clipFrames.length - 1);
      this.clipFrames[foundPassIdx].isPassMoment = true;
      this.clipFrames[foundPassIdx].passMeta = explicitPassMeta;
      this.clipFrames[foundPassIdx].offsideLineX = explicitPassMeta.offsideLineX;
      this.clipFrames[foundPassIdx].attackerLineX = explicitPassMeta.attackerLineX;
      this.clipFrames[foundPassIdx].defenderZ = explicitPassMeta.defenderZ;
      this.clipFrames[foundPassIdx].attackerZ = explicitPassMeta.attackerZ;
    }

    this.passFrameIndex = foundPassIdx;

    const passFrameObj = foundPassIdx !== null ? this.clipFrames[foundPassIdx] : null;
    const meta = passFrameObj?.passMeta ?? explicitPassMeta;

    this.state.incidentTitle = title;
    this.state.incidentType = type;
    this.state.incidentFrame = this.incidentFrameIndex;
    this.state.passFrame = this.passFrameIndex;
    this.state.totalFrames = this.clipFrames.length;
    if (meta) {
      this.state.offsideLineX = meta.offsideLineX;
      this.state.attackerLineX = meta.attackerLineX;
      this.state.offsideGapMeters = meta.offsideGapMeters;
      this.state.isOffsidePass = meta.isOffsidePass;
      this.state.attackerLabel = meta.attackerLabel;
      this.state.defenderLabel = meta.defenderLabel;
    } else {
      const refFrame = this.clipFrames[this.incidentFrameIndex];
      this.state.offsideLineX = refFrame.offsideLineX;
      this.state.attackerLineX = refFrame.attackerLineX;
      this.state.offsideGapMeters = null;
      this.state.isOffsidePass = null;
      this.state.attackerLabel = '';
      this.state.defenderLabel = '';
    }
  }

  /**
   * Snapshot live pitch positions right when VAR CHECK or REPLAY is requested
   * (before the Main Referee runs to the pitchside VAR monitor).
   */
  public saveLiveSnapshot(
    fallbackBallPos: THREE.Vector3,
    matchTime: number,
    ballRotX: number,
    ballRotZ: number,
    refPos: THREE.Vector3,
    refYaw: number,
    refSpeed: number,
    refAnimState: HumanAnimState,
    offsideLineX: number,
    attackerLineX: number,
    defenderZ: number,
    attackerZ: number,
    players: ReplayPlayerSource[],
    assistants: ReplayAssistantSource[],
  ): void {
    this.savedLiveFrame = this.createEmptyFrame(players.length, assistants.length);
    this.writeIntoFrame(
      this.savedLiveFrame,
      matchTime,
      fallbackBallPos,
      ballRotX,
      ballRotZ,
      refPos,
      refYaw,
      refSpeed,
      refAnimState,
      offsideLineX,
      attackerLineX,
      defenderZ,
      attackerZ,
      players,
      assistants,
    );

    // Extend captured incident clip with any follow-through frames recorded before whistle/VAR
    if (this.clipFrames.length > 0 && this.clipCaptureTime >= 0) {
      const followUpFrames = this.ring.filter(
        (f) => f.time > this.clipCaptureTime && this.clipFrames.length < 340,
      );
      if (followUpFrames.length > 0) {
        const combined = [...this.clipFrames, ...followUpFrames];
        const maxLen = 340;
        const drop = Math.max(0, combined.length - maxLen);
        this.clipFrames = drop > 0 ? combined.slice(drop) : combined;
        if (drop > 0) {
          this.incidentFrameIndex = Math.max(0, this.incidentFrameIndex - drop);
          if (this.passFrameIndex !== null) {
            this.passFrameIndex = Math.max(0, this.passFrameIndex - drop);
          }
        }
        this.state.totalFrames = this.clipFrames.length;
      }
    }
  }

  public startPlayback(
    isVarReview: boolean,
    fallbackBallPos: THREE.Vector3,
    matchTime: number,
    ballRotX: number,
    ballRotZ: number,
    refPos: THREE.Vector3,
    refYaw: number,
    refSpeed: number,
    refAnimState: HumanAnimState,
    offsideLineX: number,
    attackerLineX: number,
    defenderZ: number,
    attackerZ: number,
    players: ReplayPlayerSource[],
    assistants: ReplayAssistantSource[],
    incidentTitle?: string,
    incidentType?: IncidentType | null,
    incidentPos?: { x: number; z: number },
    skipSnapshotIfSaved = false,
  ): void {
    if (!skipSnapshotIfSaved || !this.savedLiveFrame) {
      this.saveLiveSnapshot(
        fallbackBallPos,
        matchTime,
        ballRotX,
        ballRotZ,
        refPos,
        refYaw,
        refSpeed,
        refAnimState,
        offsideLineX,
        attackerLineX,
        defenderZ,
        attackerZ,
        players,
        assistants,
      );
    }

    // If no incident clip captured yet (e.g., manual instant replay / VAR check), grab full recent buffer
    if (this.clipFrames.length < 10) {
      if (this.ring.length > 0) {
        const sliceCount = Math.min(this.ring.length, 270);
        this.clipFrames = this.ring.slice(this.ring.length - sliceCount);
      } else if (this.savedLiveFrame) {
        this.clipFrames = [this.savedLiveFrame];
      }
      this.incidentPos.set(
        incidentPos ? incidentPos.x : fallbackBallPos.x,
        0,
        incidentPos ? incidentPos.z : fallbackBallPos.z,
      );
      this.incidentFrameIndex = Math.max(0, this.clipFrames.length - 12);

      // Check ring for any recent pass frame
      let foundPassIdx: number | null = null;
      for (let i = this.clipFrames.length - 1; i >= 0; i--) {
        if (this.clipFrames[i].isPassMoment) {
          foundPassIdx = i;
          break;
        }
      }
      this.passFrameIndex = foundPassIdx;
    }

    const effType = incidentType ?? this.state.incidentType;
    const isOffsideCheck = effType === 'offside-call';
    const passFrameObj =
      this.passFrameIndex !== null ? this.clipFrames[this.passFrameIndex] : null;
    const passMeta = passFrameObj?.passMeta ?? null;

    // Start from frame 0 so VAR CHECK always plays the COMPLETE incident from beginning to end
    this.playbackFloatFrame = 0;

    this.state = {
      active: true,
      isVarReview,
      playing: true,
      speed: isVarReview ? 0.5 : 1,
      currentFrame: 0,
      totalFrames: this.clipFrames.length,
      incidentFrame: Math.min(this.incidentFrameIndex, Math.max(0, this.clipFrames.length - 1)),
      passFrame: this.passFrameIndex,
      frozenAtPass: false,
      offsideLineX: passMeta?.offsideLineX ?? this.state.offsideLineX ?? offsideLineX,
      attackerLineX: passMeta?.attackerLineX ?? this.state.attackerLineX ?? attackerLineX,
      offsideGapMeters: passMeta?.offsideGapMeters ?? this.state.offsideGapMeters,
      isOffsidePass: passMeta?.isOffsidePass ?? this.state.isOffsidePass,
      attackerLabel: passMeta?.attackerLabel ?? this.state.attackerLabel,
      defenderLabel: passMeta?.defenderLabel ?? this.state.defenderLabel,
      cameraId: 'main-broadcast',
      multiScreen: false,
      zoom: 1.0,
      showOffsideLine: isOffsideCheck || (effType === 'goal-check' && this.passFrameIndex !== null),
      incidentTitle: incidentTitle ?? (this.state.incidentTitle || 'Match Incident Replay'),
      incidentType: effType,
    };
  }

  public getPassFrame(): RecordedMatchFrame | null {
    if (this.passFrameIndex === null) return null;
    return this.clipFrames[this.passFrameIndex] ?? null;
  }

  public getCurrentFocusPos(out: THREE.Vector3): THREE.Vector3 {
    const idx = THREE.MathUtils.clamp(this.state.currentFrame, 0, Math.max(0, this.clipFrames.length - 1));
    const frame = this.clipFrames[idx];
    if (frame) {
      out.set(frame.ballX, frame.ballY, frame.ballZ);
    } else {
      out.copy(this.incidentPos);
    }
    return out;
  }

  public stopPlayback(): RecordedMatchFrame | null {
    this.state.active = false;
    this.state.isVarReview = false;
    this.state.multiScreen = false;
    this.state.frozenAtPass = false;
    const saved = this.savedLiveFrame;
    this.savedLiveFrame = null;
    return saved;
  }

  public setCamera(cameraId: BroadcastCameraId): void {
    this.state.cameraId = cameraId;
    if (cameraId === 'super-slo-mo') {
      this.state.speed = 0.2;
    } else if (cameraId === 'side-on-offside') {
      this.state.showOffsideLine = true;
    }
  }

  public jumpToPassFrame(): void {
    const targetIdx = this.state.passFrame ?? this.state.incidentFrame;
    this.state.playing = false;
    this.state.frozenAtPass = true;
    this.state.showOffsideLine = true;
    this.state.currentFrame = THREE.MathUtils.clamp(
      targetIdx,
      0,
      Math.max(0, this.clipFrames.length - 1),
    );
    this.playbackFloatFrame = this.state.currentFrame;
  }

  public stepFrame(delta: number): void {
    this.state.playing = false;
    this.state.frozenAtPass = false;
    this.state.currentFrame = THREE.MathUtils.clamp(
      this.state.currentFrame + delta,
      0,
      Math.max(0, this.clipFrames.length - 1),
    );
    this.playbackFloatFrame = this.state.currentFrame;
  }

  public seekFrame(frameIdx: number): void {
    this.state.frozenAtPass = false;
    this.state.currentFrame = THREE.MathUtils.clamp(
      Math.round(frameIdx),
      0,
      Math.max(0, this.clipFrames.length - 1),
    );
    this.playbackFloatFrame = this.state.currentFrame;
  }

  public advancePlayback(dt: number): RecordedMatchFrame | null {
    if (!this.state.active || this.clipFrames.length === 0) return null;

    if (this.state.playing) {
      this.state.frozenAtPass = false;
      this.playbackFloatFrame += dt * 30 * this.state.speed;
      if (this.playbackFloatFrame >= this.clipFrames.length) {
        this.playbackFloatFrame = 0; // Seamless loop from start to end
      }
      this.state.currentFrame = THREE.MathUtils.clamp(
        Math.floor(this.playbackFloatFrame),
        0,
        this.clipFrames.length - 1,
      );
    } else {
      this.playbackFloatFrame = this.state.currentFrame;
    }

    const idx = THREE.MathUtils.clamp(this.state.currentFrame, 0, this.clipFrames.length - 1);
    const frameA = this.clipFrames[idx];
    const nextIdx = idx + 1;

    // Smooth sub-frame interpolation for silky-smooth slow motion (0.5x / 0.2x)
    if (this.state.playing && nextIdx < this.clipFrames.length) {
      const alpha = THREE.MathUtils.clamp(this.playbackFloatFrame - idx, 0, 1);
      if (alpha > 0.001) {
        return this.interpolateFrames(frameA, this.clipFrames[nextIdx], alpha);
      }
    }

    return frameA;
  }

  private interpolateFrames(
    a: RecordedMatchFrame,
    b: RecordedMatchFrame,
    t: number,
  ): RecordedMatchFrame {
    if (
      !this.interpFrame ||
      this.interpFrame.players.length !== a.players.length ||
      this.interpFrame.assistants.length !== a.assistants.length
    ) {
      this.interpFrame = this.createEmptyFrame(a.players.length, a.assistants.length);
    }

    const out = this.interpFrame;
    out.time = THREE.MathUtils.lerp(a.time, b.time, t);
    out.ballX = THREE.MathUtils.lerp(a.ballX, b.ballX, t);
    out.ballY = THREE.MathUtils.lerp(a.ballY, b.ballY, t);
    out.ballZ = THREE.MathUtils.lerp(a.ballZ, b.ballZ, t);
    out.ballRotX = THREE.MathUtils.lerp(a.ballRotX, b.ballRotX, t);
    out.ballRotZ = THREE.MathUtils.lerp(a.ballRotZ, b.ballRotZ, t);
    out.refX = THREE.MathUtils.lerp(a.refX, b.refX, t);
    out.refZ = THREE.MathUtils.lerp(a.refZ, b.refZ, t);
    out.refYaw = lerpAngle(a.refYaw, b.refYaw, t);
    out.refSpeed = THREE.MathUtils.lerp(a.refSpeed, b.refSpeed, t);
    out.refAnimState = a.refAnimState;
    out.offsideLineX = THREE.MathUtils.lerp(a.offsideLineX, b.offsideLineX, t);
    out.attackerLineX = THREE.MathUtils.lerp(a.attackerLineX, b.attackerLineX, t);
    out.defenderZ = THREE.MathUtils.lerp(a.defenderZ, b.defenderZ, t);
    out.attackerZ = THREE.MathUtils.lerp(a.attackerZ, b.attackerZ, t);
    out.isPassMoment = a.isPassMoment;
    out.passMeta = a.passMeta;

    for (let i = 0; i < a.players.length && i < b.players.length; i++) {
      const pa = a.players[i];
      const pb = b.players[i];
      const dst = out.players[i];
      dst.x = THREE.MathUtils.lerp(pa.x, pb.x, t);
      dst.z = THREE.MathUtils.lerp(pa.z, pb.z, t);
      dst.yaw = lerpAngle(pa.yaw, pb.yaw, t);
      dst.speed = THREE.MathUtils.lerp(pa.speed, pb.speed, t);
      dst.animState = pa.animState;
      dst.animTimer = THREE.MathUtils.lerp(pa.animTimer, pb.animTimer, t);
      dst.visible = pa.visible;
    }

    for (let i = 0; i < a.assistants.length && i < b.assistants.length; i++) {
      const aa = a.assistants[i];
      const ab = b.assistants[i];
      const dst = out.assistants[i];
      dst.x = THREE.MathUtils.lerp(aa.x, ab.x, t);
      dst.z = THREE.MathUtils.lerp(aa.z, ab.z, t);
      dst.yaw = lerpAngle(aa.yaw, ab.yaw, t);
      dst.speed = THREE.MathUtils.lerp(aa.speed, ab.speed, t);
      dst.animState = aa.animState;
      dst.animTimer = THREE.MathUtils.lerp(aa.animTimer, ab.animTimer, t);
      dst.visible = aa.visible;
    }

    return out;
  }

  public reset(): void {
    this.ring = [];
    this.clipFrames = [];
    this.savedLiveFrame = null;
    this.passFrameIndex = null;
    this.clipCaptureTime = -1;
    this.state.active = false;
    this.state.isVarReview = false;
    this.state.frozenAtPass = false;
  }
}
