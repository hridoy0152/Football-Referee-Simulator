import {
  CareerState,
  GameSettings,
  MatchConfig,
  RefereeCustomization,
  StadiumConfig,
  TeamConfig,
  TrainingDrillId,
} from '../types/game';

export const TEAMS: TeamConfig[] = [
  {
    id: 'real-valencia',
    name: 'Atletico Sol',
    shortName: 'ATS',
    league: 'Primera Division',
    primaryColor: '#d92638',
    secondaryColor: '#ffffff',
    shortsColor: '#1b263b',
    socksColor: '#d92638',
    gkColor: '#eab308',
    attack: 88,
    defense: 84,
    pace: 86,
  },
  {
    id: 'fc-nord',
    name: 'FC Nordstern',
    shortName: 'FCN',
    league: 'Bundesliga Pro',
    primaryColor: '#1d4ed8',
    secondaryColor: '#f8fafc',
    shortsColor: '#f8fafc',
    socksColor: '#1d4ed8',
    gkColor: '#f97316',
    attack: 86,
    defense: 87,
    pace: 84,
  },
  {
    id: 'albion-city',
    name: 'Albion United',
    shortName: 'ALB',
    league: 'Premier Cup',
    primaryColor: '#0284c7',
    secondaryColor: '#ffffff',
    shortsColor: '#0f172a',
    socksColor: '#0284c7',
    gkColor: '#84cc16',
    attack: 89,
    defense: 85,
    pace: 88,
  },
  {
    id: 'milano-nero',
    name: 'Intera Milano',
    shortName: 'INT',
    league: 'Serie Elite',
    primaryColor: '#0f172a',
    secondaryColor: '#38bdf8',
    shortsColor: '#0f172a',
    socksColor: '#0f172a',
    gkColor: '#ec4899',
    attack: 85,
    defense: 88,
    pace: 82,
  },
  {
    id: 'paris-royal',
    name: 'Olympique Seine',
    shortName: 'OLS',
    league: 'Ligue Nationale',
    primaryColor: '#312e81',
    secondaryColor: '#ef4444',
    shortsColor: '#1e1b4b',
    socksColor: '#312e81',
    gkColor: '#14b8a6',
    attack: 90,
    defense: 82,
    pace: 91,
  },
  {
    id: 'porto-verde',
    name: 'Sporting Verde',
    shortName: 'SPV',
    league: 'Liga Continental',
    primaryColor: '#15803d',
    secondaryColor: '#fef08a',
    shortsColor: '#14532d',
    socksColor: '#15803d',
    gkColor: '#f43f5e',
    attack: 83,
    defense: 82,
    pace: 85,
  },
];

export const STADIUMS: StadiumConfig[] = [
  {
    id: 'metropolis',
    name: 'Metropolis Arena',
    city: 'Munich / International',
    capacity: 75000,
    pitchDimensions: '105m × 68m',
    roofStyle: 'cantilever',
    seatPrimary: '#1e3a8a',
    seatSecondary: '#3b82f6',
    trackColor: '#1e293b',
    concreteColor: '#475569',
    turfPattern: 'striped',
    description:
      'Cantilevered European flagship stadium with 3-tier steep grandstands, steel roof trusses, and high-output floodlight banks.',
  },
  {
    id: 'solari',
    name: 'Estadio Solari',
    city: 'Buenos Aires / Coastal',
    capacity: 62000,
    pitchDimensions: '105m × 68m',
    roofStyle: 'bowl-open',
    seatPrimary: '#b45309',
    seatSecondary: '#f59e0b',
    trackColor: '#7c2d12',
    concreteColor: '#64748b',
    turfPattern: 'checkered',
    description:
      'Atmospheric open-air cauldron with towering floodlight pylons, sun-baked concrete tiers, and intense close-to-pitch acoustics.',
  },
  {
    id: 'nordic',
    name: 'Nordic Park',
    city: 'Stockholm / Harbor',
    capacity: 44000,
    pitchDimensions: '105m × 68m',
    roofStyle: 'nordic-timber',
    seatPrimary: '#991b1b',
    seatSecondary: '#334155',
    trackColor: '#334155',
    concreteColor: '#3f3f46',
    turfPattern: 'wide-stripe',
    description:
      'Compact architectural arena with steep spectator sightlines, dark timber-clad canopy, and razor-sharp pitchside lighting.',
  },
];

export const REFEREE_KIT_COLORS: Record<
  RefereeCustomization['kitColor'],
  { label: string; hex: string; accent: string }
> = {
  black: { label: 'Pro Black', hex: '#18181b', accent: '#facc15' },
  volt: { label: 'Volt Yellow', hex: '#eab308', accent: '#09090b' },
  crimson: { label: 'Crimson Red', hex: '#e11d48', accent: '#18181b' },
  cyan: { label: 'Electric Cyan', hex: '#0ea5e9', accent: '#0f172a' },
};

export const SKIN_TONES = [
  { label: 'Fair', hex: '#f1c29b' },
  { label: 'Light Olive', hex: '#e0a980' },
  { label: 'Warm Tan', hex: '#c68652' },
  { label: 'Deep Brown', hex: '#8d5524' },
  { label: 'Rich Espresso', hex: '#52321b' },
];

export const HAIR_COLORS = [
  { label: 'Jet Black', hex: '#141414' },
  { label: 'Dark Brown', hex: '#3b2416' },
  { label: 'Chestnut', hex: '#6b4226' },
  { label: 'Blonde', hex: '#c7a454' },
  { label: 'Silver', hex: '#b8c0c8' },
];

export const TRAINING_DRILLS: {
  id: TrainingDrillId;
  title: string;
  subtitle: string;
  description: string;
}[] = [
  {
    id: 'positioning',
    title: 'Diagonal Positioning System',
    subtitle: 'Movement & Sightlines',
    description:
      'Maintain optimal distance (10–18m) and diagonal angle behind the play without obstructing passing lanes.',
  },
  {
    id: 'fouls',
    title: 'Foul & Card Recognition',
    subtitle: 'Law 12 Enforcement',
    description:
      'Judge live challenges in real time. Distinguish clean ball wins from careless, reckless, or red-card offenses.',
  },
  {
    id: 'offside',
    title: 'Offside & VAR Judgment',
    subtitle: 'Law 11 Precision',
    description:
      'Track the second-last defender line during fast through-balls and confirm tight calls using the VAR monitor.',
  },
];

export const DEFAULT_REFEREE: RefereeCustomization = {
  name: 'M. Kovacs',
  kitColor: 'black',
  skinTone: '#e0a980',
  hairStyle: 'short',
  hairColor: '#141414',
  build: 'athletic',
  bootColor: '#111827',
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsQuality: 'high',
  defaultCamera: 'TPP',
  touchSensitivity: 1.0,
  joystickSize: 'standard',
  masterVolume: 0.75,
  muted: false,
  showMinimap: true,
  showPositioningGuide: true,
};

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  mode: 'quick',
  homeTeam: TEAMS[0],
  awayTeam: TEAMS[1],
  stadiumId: 'metropolis',
  lighting: 'night',
  halfDurationMinutes: 3,
  difficulty: 'professional',
};

export const DEFAULT_CAREER: CareerState = {
  badgeTier: 'National League',
  xp: 250,
  matchesOfficiated: 3,
  avgRating: 8.2,
  totalAccuracySum: 258,
  nextFixture: {
    competition: 'Continental League — Matchday 4',
    homeTeamId: 'albion-city',
    awayTeamId: 'paris-royal',
    stadiumId: 'metropolis',
    lighting: 'night',
  },
  history: [
    {
      id: 'hist-1',
      date: 'Matchday 1',
      homeName: 'Atletico Sol',
      awayName: 'FC Nordstern',
      homeScore: 2,
      awayScore: 1,
      rating: 8.4,
      accuracy: 88,
      xpEarned: 120,
    },
    {
      id: 'hist-2',
      date: 'Matchday 2',
      homeName: 'Sporting Verde',
      awayName: 'Intera Milano',
      homeScore: 0,
      awayScore: 2,
      rating: 7.9,
      accuracy: 82,
      xpEarned: 95,
    },
    {
      id: 'hist-3',
      date: 'Matchday 3',
      homeName: 'FC Nordstern',
      awayName: 'Albion United',
      homeScore: 1,
      awayScore: 1,
      rating: 8.3,
      accuracy: 88,
      xpEarned: 115,
    },
  ],
};

const STORAGE_KEYS = {
  referee: 'proref3d_referee_v1',
  settings: 'proref3d_settings_v1',
  career: 'proref3d_career_v1',
};

export function loadRefereeCustomization(): RefereeCustomization {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.referee);
    if (raw) return { ...DEFAULT_REFEREE, ...JSON.parse(raw) };
  } catch {
    // ignore storage errors
  }
  return DEFAULT_REFEREE;
}

export function saveRefereeCustomization(data: RefereeCustomization): void {
  try {
    localStorage.setItem(STORAGE_KEYS.referee, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(data: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export function loadCareerState(): CareerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.career);
    if (raw) return { ...DEFAULT_CAREER, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_CAREER;
}

export function saveCareerState(data: CareerState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.career, JSON.stringify(data));
  } catch {
    // ignore
  }
}
