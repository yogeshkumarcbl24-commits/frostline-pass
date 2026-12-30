// Every tuning constant lives here. Units are SI unless noted.
export const SIM = { hz: 120, maxSubsteps: 10, gravity: -9.81 };

export const TRACK = {
  halfWidth: 5.5,        // drivable half width (m)
  ribbonHalf: 13,        // road mesh incl. snowbanks
  sampleStep: 2,         // centreline sample spacing (m)
  summit: 68,            // climb from valley to top (m)
  startS: 70,            // start line, metres along the loop
  icePatches: 26,
  railLat: 6.15, bankLat: 7.7,
  // Closed loop: four hairpins climb the face, then a fast sweeping descent.
  points: [
    [-180,200],[-60,190],[60,207],[150,196],[176,184],[185,162],[175,139],[148,128],[50,136],[-60,120],[-140,129],
    [-167,117],[-177,95],[-167,73],[-140,61],[-40,69],[60,50],[140,59],[167,47],[177,25],[167,3],[140,-9],[40,-1],[-60,-20],[-130,-11],
    [-157,-23],[-167,-45],[-157,-67],[-130,-79],[-30,-74],[80,-95],[180,-85],[270,-60],[310,20],[285,100],[320,180],
    [280,260],[180,290],[60,275],[-60,300],[-180,290],[-248,245]
  ],
  summitPoint: 31
};

export const CAR = {
  mass: 1250, inertia: { x: 1750, y: 1950, z: 620 },   // pitch, yaw, roll
  comHeight: 0.46, wheelRadius: 0.33, wheelInertia: 1.3,
  wheelX: 0.78, frontZ: 1.28, rearZ: -1.28,
  // suspension
  mountY: 0.22, restLength: 0.43, minLength: 0.24,
  spring: 38000, damper: 3900, bumpStop: 160000, antiRoll: 14000,
  // drivetrain
  gears: [3.25, 2.12, 1.52, 1.16, 0.92], reverse: 3.1, final: 4.1, efficiency: 0.88,
  idle: 950, redline: 7200, shiftUp: 6500, shiftDown: 3100, shiftTime: 0.16,
  torque: [[900,220],[2000,330],[3200,430],[4800,440],[6000,390],[7200,300]], // rpm, Nm
  frontSplit: 0.44, diffLock: 55, centreLock: 40,
  brakeTorque: 2100, brakeFront: 0.6, handbrakeTorque: 2600, engineBrake: 45,
  tractionSlip: 0.22, tractionCut: 0.8, absSlip: 0.16, absRelease: 0.25,   // driver aids
  // steering
  steerMax: 0.60, steerMin: 0.17, steerFadeSpeed: 38, steerRate: 5.5, steerReturn: 8,
  counterSteer: 0.62, yawDamp: 950,
  // aero
  drag: 0.52, downforce: 1.1
};

export const TIRE = {
  peakSlip: 0.11, peakTan: 0.15,  // slip ratio and tan(slip angle) at peak grip
  B: 1.35, C: 1.55,               // simplified magic formula shape
  speedFloor: 3,                  // regularises slip near standstill (m/s)
  rearBias: 0.96                  // <1 lets the tail step out first
};

export const SURFACE = {          // mu, rolling drag, loose snow, roughness (shader)
  snow:    { mu: 0.66, drag: 0.018, loose: 1.0,  rough: 0.75 },
  ice:     { mu: 0.24, drag: 0.008, loose: 0.12, rough: 0.12 },
  asphalt: { mu: 0.90, drag: 0.012, loose: 0.25, rough: 0.88 },
  deep:    { mu: 0.50, drag: 0.120, loose: 1.6,  rough: 0.82 }
};

export const CAMERA = {
  fovMin: 60, fovMax: 74, fovSpeed: 46, dist: 5.7, height: 1.75, look: 0.95,
  yawFreq: 1.35, yawZeta: 0.95, posFreq: 2.6, posZeta: 1.0, shake: 0.030
};

export const LIGHT = {
  sunColor: 0xfff1e2,             // ~5600 K
  skyColor: 0xb5cfff,             // ~9000 K
  groundColor: 0x8fa6c4,
  sunIntensity: 3.5, hemiIntensity: 0.42, envIntensity: 0.55,
  azimuth: 38,                   // degrees
  shadowSize: 2048, shadowExtent: 38, shadowBias: -0.00025, shadowNormalBias: 0.045
};

export const POST = { bloomStrength: 0.2, bloomRadius: 0.55, bloomThreshold: 1.75, rays: 0.5, vignette: 0.22 };
export const FX = { sprayMax: 5200, flakes: 9000, flakeBox: 46, trackSegments: 3600, trackStep: 0.32 };

// Live values, driven by the debug sliders.
export const live = { sun: 21, fog: 0.0010, grip: 1.0, exposure: 1.05, snowfall: 0.45 };
