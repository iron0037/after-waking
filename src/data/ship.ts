/** Ship statistics, the starting freighter, and the upgrades sold aboard the Intrepid. */

export type ClanId = "helm" | "midshipmen" | "diggers" | "lyceum" | "exchange" | "covenant" | "freebooters";

export const CLAN_NAMES: Record<ClanId, string> = {
  helm: "Helm",
  midshipmen: "Midshipmen",
  diggers: "Diggers",
  lyceum: "Lyceum",
  exchange: "Exchange",
  covenant: "Covenant",
  freebooters: "Freebooters",
};

/** What a ship can survive on the ground. Compared against a body's environment profile. */
export interface Ratings {
  /** Highest surface gravity the thrusters can lift off from. */
  maxGravityG: number;
  maxPressureAtm: number;
  minTempC: number;
  maxTempC: number;
  corrosionProof: boolean;
  /** 0 (none) to 4 (lethal). */
  maxRadiation: number;
}

export interface ShipStats {
  hullMassT: number;
  cargoCapacityT: number;
  fuelCapacity: number;
  /** Longest single fold the drive can make, in light-years. */
  foldRangeLy: number;
  /** In-system cruise speed as a fraction of c. */
  cruiseSpeedC: number;
  sensorTier: number;
  /** Deep-field array reach, in light-years (0: none fitted). */
  deepScanLy: number;
  /** Field xenolab (AW-201): rare plant life shows in the orbital region chart. */
  rareLifeSense: boolean;
  /** Boat kits for exotic seas (AW-189): cryo floats for liquid methane, an acid-lined hull for acid. */
  boatCryo: boolean;
  boatAcidProof: boolean;
  /** Cryo floats Mk II: liquid nitrogen (AW-190). */
  boatCryoDeep: boolean;
  drillMaxDepthM: number;
  /** Tonnes per hour from a grade-1.0 deposit. */
  drillRateTph: number;
  roverCargoT: number;
  roverEnergy: number;
  roverCanClimb: boolean;
  /** Multiplies the rover's charge rate at the ship. */
  roverChargeMult: number;
  /** Multiplies the time each hex takes the rover (below 1 is faster). */
  roverDriveTime: number;
  /** Multiplies the time each water hex takes the boat (below 1 is faster). */
  boatDriveTime: number;
  /** Combat (M3): hull points, laser and kinetic battery damage per hit, shields absorbed per turn. */
  combatHull: number;
  laserDmg: number;
  kineticDmg: number;
  shieldStrength: number;
  /** Multiplies the fuel for descents, lift-offs and hops (Lift-cell ballast). */
  surfaceBurnMult: number;
  /** Multiplies specimen prices at the Lyceum (Field xenolab). */
  specimenPriceMult: number;
  /** Extra sample cases in the rover and racks in the ship (Field xenolab). */
  specimenSlotBonus: number;
  /** Portable refinery (AW-18): tonnes of ore processed per crew hour; 0 means none aboard. */
  refineryRateTph: number;
  /** Boat (AW-17): cargo and cell capacity; boatEnergy 0 means no boat aboard. */
  boatCargoT: number;
  boatEnergy: number;
  /** Gear the rover and boat carry against creatures (AW-217): VEHICLE_WEAPONS ids. */
  vehicleWeapons: string[];
  /** The rover's (and boat's) plating, and the share of a creature's bite that gets through it. */
  roverHull: number;
  roverArmour: number;
  /** Ship classes (AW-103): speed in a fight (1 = the starter freighter; raiders run 0.95-1.15). */
  combatSpeed: number;
  /** Added to the chance of seeing a raider before it sees you (a quiet hull). */
  spotBonus: number;
  /** Multiplies how often raiders come for you (a quiet hull, pirate colors). */
  raidChanceMult: number;
  /** A blind fold's share of the drive's range, and its extra thirst; a talent can do better. */
  blindFoldRange: number;
  blindFoldFuel: number;
  /** Chance that a first look at a landing region catches a seam in the world (the Covenant's ears). */
  seamSense: number;
  /** Specimen racks in the ship beyond the standard 16 (negative: fewer). */
  shipRackBonus: number;
  /** Atmospheric probes the bay can carry (0 = no bay). */
  probeCapacity: number;
  /** Deepest band the probes are rated for: 0 none, 1 cloud tops ... 4 abyss. */
  probeMaxDepth: number;
  ratings: Ratings;
}

export const BASE_STATS: ShipStats = {
  hullMassT: 1800,
  cargoCapacityT: 200,
  fuelCapacity: 60,
  foldRangeLy: 8,
  cruiseSpeedC: 0.25,
  sensorTier: 1,
  deepScanLy: 0,
  rareLifeSense: false,
  boatCryo: false,
  boatAcidProof: false,
  boatCryoDeep: false,
  drillMaxDepthM: 250,
  drillRateTph: 1.2,
  roverCargoT: 20,
  roverEnergy: 100,
  roverCanClimb: false,
  roverChargeMult: 1,
  roverDriveTime: 1,
  boatDriveTime: 1,
  combatHull: 100,
  laserDmg: 6,
  kineticDmg: 0,
  shieldStrength: 0,
  surfaceBurnMult: 1,
  specimenPriceMult: 1,
  specimenSlotBonus: 0,
  refineryRateTph: 0,
  vehicleWeapons: ["stun-prod"],
  roverHull: 40,
  roverArmour: 1,
  boatCargoT: 0,
  boatEnergy: 0,
  combatSpeed: 1,
  spotBonus: 0,
  raidChanceMult: 1,
  blindFoldRange: 0.6,
  blindFoldFuel: 1.25,
  seamSense: 0,
  shipRackBonus: 0,
  probeCapacity: 0,
  probeMaxDepth: 0,
  ratings: {
    maxGravityG: 1.3,
    maxPressureAtm: 2.5,
    minTempC: -170,
    maxTempC: 120,
    corrosionProof: false,
    maxRadiation: 2,
  },
};

export type UpgradeEffect = (stats: ShipStats) => void;

export type UpgradeCategory = "ship" | "rover" | "boat" | "mining" | "sensors" | "combat";

export const UPGRADE_CATEGORY_NAMES: Record<UpgradeCategory, string> = {
  ship: "Ship",
  rover: "Rover",
  boat: "Boat",
  mining: "Mining",
  sensors: "Sensors",
  combat: "Weapons & defenses",
};

export interface Upgrade {
  id: string;
  name: string;
  category: UpgradeCategory;
  /** An upgrade that must be installed first. */
  requires?: string;
  /** Sold only at a pirate's den's black market, never at the Intrepid (AW-297). */
  denOnly?: boolean;
  vendor: ClanId;
  price: number;
  description: string;
  apply: UpgradeEffect;
  /** No longer sold (the reason); ships that already carry one keep it. */
  retired?: string;
}

export const UPGRADES: readonly Upgrade[] = [
  {
    id: "expandedHold",
    category: "ship",
    name: "Expanded hold",
    vendor: "exchange",
    price: 22_000,
    description: "+100 t cargo capacity. Adds 150 t of hull mass, so folds cost more.",
    apply: (s) => {
      s.cargoCapacityT += 100;
      s.hullMassT += 150;
    },
  },
  {
    id: "expandedHold2",
    category: "ship",
    requires: "expandedHold",
    name: "Cargo pods",
    vendor: "exchange",
    price: 48_000,
    description: "+150 t cargo capacity on top of the expanded hold. Adds 250 t of hull mass, so folds cost noticeably more.",
    apply: (s) => {
      s.cargoCapacityT += 150;
      s.hullMassT += 250;
    },
  },
  {
    id: "auxTanks",
    category: "ship",
    name: "Auxiliary plicite tanks",
    vendor: "midshipmen",
    price: 14_000,
    description: "+40 fuel capacity.",
    apply: (s) => {
      s.fuelCapacity += 40;
      s.hullMassT += 40;
    },
  },
  {
    id: "driveCoil2",
    category: "ship",
    name: "Fold coil Mk II",
    vendor: "midshipmen",
    price: 55_000,
    description: "Maximum fold range 13 ly.",
    apply: (s) => {
      s.foldRangeLy = Math.max(s.foldRangeLy, 13);
    },
  },
  {
    id: "landingStruts",
    category: "ship",
    name: "Heavy struts & lift thrusters",
    vendor: "midshipmen",
    price: 28_000,
    description: "Lift off from worlds up to 1.9 g.",
    apply: (s) => {
      s.ratings.maxGravityG = Math.max(s.ratings.maxGravityG, 1.9);
      s.hullMassT += 60;
    },
  },
  {
    id: "pressureHull2",
    category: "ship",
    name: "Pressure hull Mk II",
    vendor: "midshipmen",
    price: 38_000,
    description: "Land under up to 12 atm, from −200 °C to 260 °C.",
    apply: (s) => {
      s.ratings.maxPressureAtm = Math.max(s.ratings.maxPressureAtm, 12);
      s.ratings.minTempC = Math.min(s.ratings.minTempC, -200);
      s.ratings.maxTempC = Math.max(s.ratings.maxTempC, 260);
      s.hullMassT += 120;
    },
  },
  {
    id: "pressureHull3",
    category: "ship",
    requires: "pressureHull2",
    name: "Pressure hull Mk III",
    vendor: "midshipmen",
    price: 64_000,
    description: "Land under up to 100 atm and as hot as 400 °C: the crushing, scalding worlds where acid rains into acid seas.",
    apply: (s) => {
      s.ratings.maxPressureAtm = Math.max(s.ratings.maxPressureAtm, 100);
      s.ratings.maxTempC = Math.max(s.ratings.maxTempC, 400);
      s.hullMassT += 160;
    },
  },
  {
    id: "cryoHull",
    category: "ship",
    name: "Cryogenic hull",
    vendor: "lyceum",
    price: 30_000,
    description: "Insulated skin and heated landing gear: set down on worlds as cold as −240 °C, where the seas are liquid nitrogen.",
    apply: (s) => {
      s.ratings.minTempC = Math.min(s.ratings.minTempC, -240);
      s.hullMassT += 60;
    },
  },
  {
    id: "corrosionHull",
    category: "ship",
    name: "Ceramic hull cladding",
    vendor: "diggers",
    price: 26_000,
    description: "Corrosion-proof: land in acid-laden air without the hull dissolving under you.",
    apply: (s) => {
      s.ratings.corrosionProof = true;
      s.hullMassT += 70;
    },
  },
  {
    id: "radShielding",
    category: "ship",
    name: "Radiation baffles",
    vendor: "lyceum",
    price: 18_000,
    description: "Survive surface radiation up to level 3.",
    apply: (s) => {
      s.ratings.maxRadiation = Math.max(s.ratings.maxRadiation, 3);
      s.hullMassT += 50;
    },
  },
  {
    id: "surveyArray",
    category: "sensors",
    name: "Helm survey array",
    vendor: "helm",
    price: 16_000,
    description: "Sensor tier 2: sharper orbital region readings, wider rover detection.",
    apply: (s) => {
      s.sensorTier = Math.max(s.sensorTier, 2);
    },
  },
  {
    id: "deepDrill",
    category: "mining",
    name: "Deep-core drill",
    vendor: "diggers",
    price: 24_000,
    description: "Drill to 700 m at double the extraction rate. Rides on the rover's rig, so it goes with you from ship to ship.",
    apply: (s) => {
      s.drillMaxDepthM = Math.max(s.drillMaxDepthM, 700);
      s.drillRateTph *= 2;
    },
  },
  {
    id: "boat",
    category: "boat",
    name: "Survey boat",
    vendor: "midshipmen",
    price: 22_000,
    description:
      "A flat-bottomed boat that launches from a ship standing at the water's edge. Sails open water, dredges seabed deposits, samples sea life, and carries the rover to far shores. 30 t cargo.",
    apply: (s) => {
      s.boatCargoT = 30;
      s.boatEnergy = 140;
    },
  },
  {
    id: "cryoFloats",
    category: "boat",
    requires: "boat",
    name: "Cryo floats",
    vendor: "midshipmen",
    price: 18_000,
    description: "Wide foam floats and a heated drive: the survey boat sails seas of liquid methane, thin and at −180 °C.",
    apply: (s) => {
      s.boatCryo = true;
    },
  },
  {
    id: "cryoFloats2",
    category: "boat",
    requires: "cryoFloats",
    name: "Cryo floats Mk II",
    vendor: "midshipmen",
    price: 26_000,
    description: "Aerogel floats and a drive kept warm by the reactor: the survey boat sails liquid nitrogen at −200 °C.",
    apply: (s) => {
      s.boatCryo = true;
      s.boatCryoDeep = true;
    },
  },
  {
    id: "boatCells",
    category: "boat",
    requires: "boat",
    name: "Boat power cells",
    vendor: "midshipmen",
    price: 8_000,
    description: "+100 boat energy: longer voyages before the boat has to come home to charge.",
    apply: (s) => {
      s.boatEnergy += 100;
    },
  },
  {
    id: "boatMotors",
    category: "boat",
    requires: "boat",
    name: "Uprated boat motors",
    vendor: "diggers",
    price: 12_000,
    description: "The survey boat sails 25% faster (same energy per hex), and runs down fleeing sea life faster.",
    apply: (s) => {
      s.boatDriveTime *= 0.75;
    },
  },
  {
    id: "acidLining",
    category: "boat",
    requires: "boat",
    name: "Acid-lined boat hull",
    vendor: "diggers",
    price: 20_000,
    description: "A glass-and-ceramic skin for the survey boat: it sails seas of hot sulfuric acid and dredges the metals dissolved in them.",
    apply: (s) => {
      s.boatAcidProof = true;
    },
  },
  {
    id: "refinery",
    category: "mining",
    name: "Portable refinery",
    vendor: "diggers",
    price: 30_000,
    description:
      "Crushes, floats and dries metal ore in the hold into concentrate: 2.5 t of ore makes 1 t worth 10% more. Frees hold space and lightens the ship for the fold. About 4 t of ore an hour, crew time.",
    apply: (s) => {
      s.refineryRateTph = Math.max(s.refineryRateTph, 4);
    },
    // AW-213: refining in the field was busywork that chased its own tail (each refine freed room for a little more
    // ore). The code stays; the yard stops selling it.
    retired: "The Diggers no longer fit portable refineries.",
  },
  {
    id: "liftCells",
    category: "ship",
    name: "Lift-cell ballast",
    vendor: "midshipmen",
    price: 26_000,
    description: "Gas cells grown from cloud-drifter bladders, packed into the hull's voids. Landings, lift-offs and hops burn 35% less fuel. (Research: Drifter lift cells.)",
    apply: (s) => {
      s.surfaceBurnMult *= 0.65;
    },
  },
  {
    id: "latticeSleeves",
    category: "mining",
    name: "Lattice drill sleeves",
    vendor: "diggers",
    price: 28_000,
    description: "Drill sleeves grown on a reef-lace lattice: they stay sharp. +30% extraction rate. Go with the rover from ship to ship. (Research: Reef-lattice sleeves.)",
    apply: (s) => {
      s.drillRateTph *= 1.3;
    },
  },
  {
    id: "fieldXenolab",
    category: "sensors",
    name: "Field xenolab",
    vendor: "lyceum",
    price: 24_000,
    description:
      "A Lyceum-trained bench for finding and keeping the rarest life: the region chart picks out rare plants from orbit, specimens sell for 60% more, and the rover and ship each carry 4 more. (Research: The living archive.)",
    apply: (s) => {
      s.specimenPriceMult *= 1.6;
      s.specimenSlotBonus += 4;
      s.rareLifeSense = true;
    },
  },
  // --- the dens' own (AW-297): heavy gear the Intrepid's yards won't fit ------------------------
  {
    id: "ripperBattery",
    category: "combat",
    name: "Ripper battery",
    vendor: "freebooters",
    price: 46_000,
    denOnly: true,
    description: "A warship's rail battery, pulled from a wreck and bolted on in a den: 30 damage a hit, brutal up close. Real guns. Sold only at a pirate's den.",
    apply: (s) => {
      s.kineticDmg += 30;
    },
  },
  {
    id: "salvagedPlating",
    category: "combat",
    name: "Salvaged armor plating",
    vendor: "freebooters",
    price: 28_000,
    denOnly: true,
    description: "Prize hulls cut into armor and welded over yours: +60 hull in a fight, and 120 t heavier. Sold only at a pirate's den.",
    apply: (s) => {
      s.combatHull += 60;
      s.hullMassT += 120;
    },
  },
  // --- weapons & defenses (combat v1) -----------------------------------------------------
  {
    id: "laserBattery",
    category: "combat",
    name: "Laser battery",
    vendor: "midshipmen",
    price: 18_000,
    description: "A proper laser turret in place of the cargo-loader's cutting beam: +10 damage, steady at any range. Real guns: enough to take a merchant ship, if you choose that life.",
    apply: (s) => {
      s.laserDmg += 10;
    },
  },
  {
    id: "kineticBattery",
    category: "combat",
    name: "Kinetic battery",
    vendor: "midshipmen",
    price: 24_000,
    description: "A rail battery: 20 damage a hit, deadly up close, poor at long range. Real guns: enough to take a merchant ship, if you choose that life.",
    apply: (s) => {
      s.kineticDmg += 20;
    },
  },
  {
    id: "deflectors",
    category: "combat",
    name: "Deflector screens",
    vendor: "helm",
    price: 22_000,
    description: "Field emitters that soak up to 12 damage each turn of a fight.",
    apply: (s) => {
      s.shieldStrength += 12;
    },
  },
  {
    id: "armorPlate",
    category: "combat",
    name: "Armor plate",
    vendor: "diggers",
    price: 16_000,
    description: "+60 hull points in a fight. Adds 60 t of hull mass, so folds cost a little more.",
    apply: (s) => {
      s.combatHull += 60;
      s.hullMassT += 60;
    },
  },
  {
    id: "roverSled",
    category: "rover",
    name: "Rover cargo sled",
    vendor: "diggers",
    price: 6_000,
    description: "+20 t rover cargo.",
    apply: (s) => {
      s.roverCargoT += 20;
    },
  },
  {
    id: "roverFastCharger",
    category: "rover",
    name: "Reactor fast charger",
    vendor: "midshipmen",
    price: 9_000,
    description: "A heavy feed from the ship's reactor: the rover and the boat charge twice as fast at the ship.",
    apply: (s) => {
      s.roverChargeMult *= 2;
    },
  },
  {
    id: "roverMotors",
    category: "rover",
    name: "Uprated drive motors",
    vendor: "diggers",
    price: 12_000,
    description: "The rover covers ground 25% faster (same energy per hex), and runs down fleeing creatures faster.",
    apply: (s) => {
      s.roverDriveTime *= 0.75;
    },
  },
  {
    id: "roverCells",
    category: "rover",
    name: "Rover power cells",
    vendor: "diggers",
    price: 5_000,
    description: "+80 rover energy.",
    apply: (s) => {
      s.roverEnergy += 80;
    },
  },
  // --- creature gear (AW-217): mounts on the rover and the boat alike (the descriptions say so) -------
  {
    id: "netLauncher",
    category: "rover",
    name: "Net launcher",
    vendor: "lyceum",
    price: 7_000,
    description: "Throws a weighted capture net two hexes: the gentle way to take a creature alive. Works on hunters only once they're worn down. Fits the rover and the boat.",
    apply: (s) => {
      s.vehicleWeapons = [...s.vehicleWeapons, "net-launcher"];
    },
  },
  {
    id: "tangleCannon",
    category: "rover",
    requires: "netLauncher",
    name: "Tangle cannon",
    vendor: "lyceum",
    price: 16_000,
    description: "A gas-fired net that spreads wide and reaches three hexes. Far likelier to hold, even on the big ones. Fits the rover and the boat.",
    apply: (s) => {
      s.vehicleWeapons = [...s.vehicleWeapons, "tangle-cannon"];
    },
  },
  {
    id: "stunGun",
    category: "rover",
    name: "Stun gun",
    vendor: "midshipmen",
    price: 9_000,
    description: "A turret-mounted shock projector: reaches three hexes and hits much harder than the stock prod. Draws on the cells of the rover or boat it's fitted to.",
    apply: (s) => {
      s.vehicleWeapons = [...s.vehicleWeapons, "stun-gun"];
    },
  },
  {
    id: "roverLaser",
    category: "rover",
    name: "Turret laser",
    vendor: "midshipmen",
    price: 20_000,
    description: "A low-power cutting laser on a turret, tuned to stun rather than burn. Four hexes and the hardest hitter, but a heavy draw on the cells. Fits the rover and the boat.",
    apply: (s) => {
      s.vehicleWeapons = [...s.vehicleWeapons, "rover-laser"];
    },
  },
  {
    id: "roverArmour",
    category: "rover",
    name: "Vehicle armor",
    vendor: "diggers",
    price: 10_000,
    description: "Bolted plate over the cabs and cells of the rover and the boat: they take far more punishment, and a quarter less from each bite.",
    apply: (s) => {
      s.roverHull += 30;
      s.roverArmour *= 0.75;
      s.hullMassT += 10;
    },
  },
  {
    id: "allTerrain",
    category: "rover",
    name: "All-terrain treads",
    vendor: "diggers",
    price: 8_000,
    description: "The rover can climb mountainous terrain.",
    apply: (s) => {
      s.roverCanClimb = true;
    },
  },
  {
    id: "roverSled2",
    category: "rover",
    requires: "roverSled",
    name: "Heavy cargo trailer",
    vendor: "diggers",
    price: 18_000,
    description: "+40 t rover cargo (on top of the sled).",
    apply: (s) => {
      s.roverCargoT += 40;
    },
  },
  {
    id: "roverCells2",
    category: "rover",
    requires: "roverCells",
    name: "Fusion cell pack",
    vendor: "midshipmen",
    price: 20_000,
    description: "+150 rover energy (on top of the power cells).",
    apply: (s) => {
      s.roverEnergy += 150;
    },
  },
  {
    id: "coreDrill",
    category: "mining",
    requires: "deepDrill",
    name: "Plicite-bit core drill",
    vendor: "diggers",
    price: 48_000,
    description: "Drill to 1,200 m at 1.5x the deep-core rate. Only a Bulker's heavy crane and reactor taps can carry and power it.",
    apply: (s) => {
      s.drillMaxDepthM = Math.max(s.drillMaxDepthM, 1200);
      s.drillRateTph *= 1.5;
    },
  },
  {
    id: "surveyArray2",
    category: "sensors",
    requires: "surveyArray",
    name: "Deep-crust sounding array",
    vendor: "helm",
    price: 45_000,
    description: "Sensor tier 3: exact region readings and the widest rover detection.",
    apply: (s) => {
      s.sensorTier = Math.max(s.sensorTier, 3);
    },
  },
  {
    id: "deepFieldArray",
    category: "sensors",
    name: "Deep-field array",
    vendor: "lyceum",
    price: 45_000,
    description:
      "Sweeps interstellar space for whatever lies between the stars: 3 ly around the ship in a day-long scan, from deep space or any star system. Faint returns out to 4.5 ly.",
    apply: (s) => {
      s.deepScanLy = Math.max(s.deepScanLy, 3);
      s.hullMassT += 10;
    },
  },
  {
    id: "longBaselineArray",
    category: "sensors",
    requires: "deepFieldArray",
    name: "Long-baseline array",
    vendor: "lyceum",
    price: 70_000,
    description: "A deep-field array with booms a kilometer long: sweeps 5 ly per scan, faint returns out to 7.5 ly.",
    apply: (s) => {
      s.deepScanLy = Math.max(s.deepScanLy, 5);
      s.hullMassT += 10;
    },
  },
  {
    id: "probeBay",
    category: "sensors",
    name: "Atmospheric probe bay",
    vendor: "lyceum",
    price: 25_000,
    description:
      "Carries 3 atmospheric probes for gas and ice giants, remote-piloted by your science officer down to the deep layers. Comes with the racks full; replacements are sold at the Shipyard.",
    apply: (s) => {
      s.probeCapacity = Math.max(s.probeCapacity, 3);
      s.probeMaxDepth = Math.max(s.probeMaxDepth, 3);
      s.hullMassT += 30;
    },
  },
  {
    id: "probeBay2",
    category: "sensors",
    requires: "probeBay",
    name: "Pressure-rated probe racks",
    vendor: "lyceum",
    price: 42_500,
    description: "Room for 6 probes, rated for abyssal dives where the helium-3 is richest. Comes with the 3 extra probes aboard.",
    apply: (s) => {
      s.probeCapacity = Math.max(s.probeCapacity, 6);
      s.probeMaxDepth = Math.max(s.probeMaxDepth, 4);
      s.hullMassT += 30;
    },
  },
];

export const UPGRADES_BY_ID: ReadonlyMap<string, Upgrade> = new Map(UPGRADES.map((u) => [u.id, u]));
