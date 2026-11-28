export type AppScreen =
  | 'menu'
  | 'quick-match'
  | 'career'
  | 'training'
  | 'stadium-select'
  | 'referee-custom'
  | 'settings'
  | 'playing';

export type StadiumId = 'metropolis' | 'solari' | 'nordic';
export type LightingMode = 'daylight' | 'night';
export type CameraMode = 'TPP' | 'FPP';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type DifficultyLevel = 'amateur' | 'professional' | 'world-class';
export type MatchMode = 'quick' | 'career' | 'training';
export type TrainingDrillId = 'positioning' | 'fouls' | 'offside';

export type BroadcastCameraId =
  | 'main-broadcast'
  | 'high-sideline'
  | 'tactical-overhead'
  | 'side-on-offside'
  | 'behind-goal'
  | 'goal-line'
  | 'close-up'
  | 'super-slo-mo';

export type AssistantFlagSignal =
  | 'none'
  | 'offside'
  | 'throw-in-home'
  | 'throw-in-away'
  | 'corner-kick'
  | 'goal-kick'
  | 'foul-alert';

export interface AssistantSignalReport {
  id: string;
  assistantName: string;
  side: 'north' | 'south';
  signal: AssistantFlagSignal;
  label: string;
  teamBenefiting: 'home' | 'away' | null;
  position: { x: number; z: number };
  timeRemaining: number;
}

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;
  league: string;
  primaryColor: string;
  secondaryColor: string;
  shortsColor: string;
  socksColor: string;
  gkColor: string;
  attack: number;
  defense: number;
  pace: number;
}

export interface StadiumConfig {
  id: StadiumId;
  name: string;
  city: string;
  capacity: number;
  pitchDimensions: string;
  roofStyle: 'cantilever' | 'bowl-open' | 'nordic-timber';
  seatPrimary: string;
  seatSecondary: string;
  trackColor: string;
  concreteColor: string;
  turfPattern: 'striped' | 'checkered' | 'wide-stripe';
  description: string;
}

export interface RefereeCustomization {
  name: string;
  kitColor: 'black' | 'volt' | 'crimson' | 'cyan';
  skinTone: string;
  hairStyle: 'short' | 'buzz' | 'slick' | 'bald';
  hairColor: string;
  build: 'athletic' | 'lean' | 'strong';
  bootColor: string;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  defaultCamera: CameraMode;
  touchSensitivity: number; // 0.5 to 2.0
  joystickSize: 'compact' | 'standard' | 'large';
  masterVolume: number; // 0 to 1
  muted: boolean;
  showMinimap: boolean;
  showPositioningGuide: boolean;
}

export interface MatchConfig {
  mode: MatchMode;
  homeTeam: TeamConfig;
  awayTeam: TeamConfig;
  stadiumId: StadiumId;
  lighting: LightingMode;
  halfDurationMinutes: 3 | 5 | 10;
  difficulty: DifficultyLevel;
  trainingDrill?: TrainingDrillId;
}

export type MatchPhase =
  | 'pre-kickoff'
  | 'live'
  | 'whistle-stopping'
  | 'stopped'
  | 'penalty-setup'
  | 'goal-celebration'
  | 'var-approach'
  | 'var-review'
  | 'var-returning'
  | 'replay-mode'
  | 'halftime'
  | 'fulltime';

export type IncidentType =
  | 'clean-tackle'
  | 'foul-minor'
  | 'foul-reckless'
  | 'foul-serious'
  | 'penalty-foul'
  | 'offside-call'
  | 'goal-check';

export interface ActiveIncident {
  id: string;
  type: IncidentType;
  title: string;
  subtitle: string;
  offendingTeam: 'home' | 'away';
  offendingPlayerName: string;
  offendingPlayerNumber: number;
  position: { x: number; z: number };
  inPenaltyBox: boolean;
  recommendedAction:
    | 'play-on'
    | 'foul-freekick'
    | 'yellow-card'
    | 'red-card'
    | 'penalty'
    | 'offside'
    | 'goal-valid'
    | 'goal-disallowed';
  timeRemaining: number;
  resolved: boolean;
  varEligible: boolean;
  originalDecision: string;
}

export interface ReplayPlaybackState {
  active: boolean;
  isVarReview: boolean;
  playing: boolean;
  speed: 1 | 0.5 | 0.2;
  currentFrame: number;
  totalFrames: number;
  incidentFrame: number;
  passFrame: number | null;
  frozenAtPass: boolean;
  offsideLineX: number;
  attackerLineX: number;
  offsideGapMeters: number | null;
  isOffsidePass: boolean | null;
  attackerLabel: string;
  defenderLabel: string;
  cameraId: BroadcastCameraId;
  multiScreen: boolean;
  zoom: number; // 1.0 to 2.5
  showOffsideLine: boolean;
  incidentTitle: string;
  incidentType: IncidentType | null;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'home' | 'away' | 'referee' | 'assistant' | 'ball';
  hasYellow?: boolean;
}

export interface NearestPlayerInfo {
  id: string;
  name: string;
  number: number;
  team: 'home' | 'away';
  distance: number;
  yellowCards: number;
  redCard: boolean;
}

export interface MatchHudSnapshot {
  homeScore: number;
  awayScore: number;
  matchClockSeconds: number;
  half: 1 | 2;
  addedTimeMinutes: number;
  phase: MatchPhase;
  stamina: number; // 0..100
  isSprinting: boolean;
  refSpeedLabel: 'IDLE' | 'WALK' | 'JOG' | 'SPRINT';
  distanceCoveredMeters: number;
  positioningScore: number; // 0..100
  decisionAccuracy: number; // 0..100
  cameraMode: CameraMode;
  homeYellowCards: number;
  awayYellowCards: number;
  homeRedCards: number;
  awayRedCards: number;
  foulsCalled: number;
  correctCalls: number;
  totalCalls: number;
  activeIncident: ActiveIncident | null;
  varNotification: { title: string; subtitle: string; type: IncidentType } | null;
  assistantSignals: AssistantSignalReport[];
  lastCallBanner: { text: string; tone: 'info' | 'yellow' | 'red' | 'goal' | 'good' } | null;
  nearestPlayer: NearestPlayerInfo | null;
  varReviewOpen: boolean;
  replayState: ReplayPlaybackState;
  varPromptReady: boolean;
  trainingScore: number;
  trainingPrompt: string;
  minimap: MinimapEntity[];
  refYaw: number;
}

export interface CareerMatchRecord {
  id: string;
  date: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  rating: number;
  accuracy: number;
  xpEarned: number;
}

export interface CareerState {
  badgeTier: 'National League' | 'Continental Class' | 'FIFA Elite';
  xp: number;
  matchesOfficiated: number;
  avgRating: number;
  totalAccuracySum: number;
  nextFixture: {
    competition: string;
    homeTeamId: string;
    awayTeamId: string;
    stadiumId: StadiumId;
    lighting: LightingMode;
  };
  history: CareerMatchRecord[];
}

export interface InputState {
  lookDeltaX: number;
  lookDeltaY: number;
}
