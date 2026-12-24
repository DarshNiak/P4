/** Every tuning number for flight feel lives here. Units: metres, seconds, kg. */
export const CFG = {
  step: 1 / 60,
  worldWidth: 10,
  gravity: 12,
  linearDamping: 1.2,
  angularDamping: 3.2,
  /** Total upward acceleration when every bean toots, indexed by bean count. */
  totalThrust: [0, 14, 20, 23, 25],
  /** How much of the real lever arm is kept; lower is less spinny. */
  leverage: 0.5,
  righting: { solo: 34, team: 13 },
  inertia: 0.6,
  gasMax: 100,
  gasDrain: 36,
  gasRefill: 42,
  gasRefillResting: 85,
  gasDelay: 0.35,
  megaGas: 50,
  megaCharge: 1,
  megaImpulse: 9,
  pepperBoost: 1.5,
  pepperTime: 3,
  pickupRadius: 1.35,
  hotKnock: 7,
  hotGasLoss: 25,
  hotCooldown: 0.8,
  shove: 4.5,
  fallDistance: 6,
  /** After this many big falls without a new ladle, gas lasts longer until the next one. */
  helpAfter: 3,
  helpDrain: 0.72,
  voteTime: 12,
} as const
