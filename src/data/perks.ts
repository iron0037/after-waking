/**
 * Perk trees (docs/crew_perks.md, AW-95). Each station has three branches of five tiers; a perk
 * needs (tier − 1) perks already taken in its branch. One point per level gained.
 *
 * `needs` marks perks whose system isn't built yet: they show in the tree, locked.
 */
import type { Station } from "./crew";

export interface PerkDef {
  id: string;
  station: Station;
  branch: string;
  tier: 1 | 2 | 3 | 4 | 5;
  name: string;
  text: string;
  /** Set when the perk waits on a system that doesn't exist yet ("M3 combat"). */
  needs?: string;
}

export const BRANCHES: Record<Station, readonly [string, string, string]> = {
  science: ["Geology", "Xenobiology", "Physics"],
  navigation: ["Interstellar", "Interplanetary", "Planetary"],
  engineering: ["Astronautics", "Electronics", "Mechanics"],
  comms: ["Diplomacy", "Signals", "Linguistics"],
  medical: ["Field Medicine", "Xenomedicine", "Crew Care"],
  captain: ["Charisma", "Business", "Intuition"],
};

type Row = [id: string, name: string, text: string, needs?: string];

/** Rows per station: three branches × five tiers, in branch order. */
const TREES: Record<Station, readonly (readonly Row[])[]> = {
  science: [
    [
      ["seam-sense", "Seam Sense", "Sensors flag deposits out to +50% range as unidentified readings (?). Get close to see what they are."],
      ["assayer", "Assayer", "Takes core samples (prospecting) from two hexes away, in half the usual 2 hours. Drilling isn't affected."],
      ["rich-veins", "Rich Veins", "Every deposit yields 10% more ore."],
      ["prospectors-eye", "Prospector's Eye", "Wherever the ship sets down (landing or a hop), every deposit in that region shows as an unidentified reading (?)."],
      ["hidden-seams", "Hidden Seams", "Sensors pick up a layer of deposits other crews miss."],
    ],
    [
      ["field-botanist", "Field Botanist", "Sensors flag plant sites out to +50% range as unidentified readings (?). Get close to see what they are."],
      ["careful-hands", "Careful Hands", "Each collection yields two samples, if there's room."],
      ["ecologist", "Ecologist", "Sensors pick up plant sites other crews miss."],
      ["fauna-handler", "Fauna Handler", "Creature attacks hurt the crew one step less."],
      ["xenologist", "Xenologist", "+2 effective Comms levels in first contact; alien biology dialogue.", "M6 aliens"],
    ],
    [
      ["drive-harmonics", "Drive Harmonics", "+2 effective Navigation levels for fold fuel."],
      ["sensor-calibration", "Sensor Calibration", "+1 sensor tier for orbital region readings."],
      ["plicite-chemistry", "Plicite Chemistry", "+2 effective Engineering levels for fold-drive refits."],
      ["field-theory", "Field Theory", "In battle: shields 15% stronger and a steadier aim."],
      ["anomaly-theory", "Anomaly Theory", "Orbital scans sometimes catch a world's surface repeating like floor tiles: evidence for the Covenant."],
    ],
  ],
  navigation: [
    [
      ["fold-plotter", "Fold Plotter", "The star map shows fold fuel and refit time for every star at a glance."],
      ["fold-calibration", "Fold Calibration", "A precise target lock needs less clear space: folds can start 80% of the way to the system edge."],
      ["long-fold", "Long Fold", "+1 ly fold range."],
      ["shoal-reader", "Shoal Reader", "Finds fold shoals: cheap, unstable shortcuts.", "fold shoals"],
      ["wake-masking", "Wake Masking", "Your folds leave a fainter trace: a third fewer raiders waiting as you fold out."],
    ],
    [
      ["efficient-burns", "Efficient Burns", "+2 effective Navigation levels for flight fuel."],
      ["gravity-assist", "Gravity Assist", "In-system flights take 20% less time."],
      ["close-orbit", "Close Orbit", "Detailed surveys take half the time."],
      ["evasive-pilot", "Evasive Pilot", "In battle: wins more maneuvers, and evading dodges more fire."],
      ["pursuit-course", "Pursuit Course", "Raiders met in flight: +15% to outrun them, +10% to slip past."],
    ],
    [
      ["pathfinder", "Pathfinder", "Rover and boat routes use 10% less energy."],
      ["hop-master", "Hop Master", "Ship hops cost half the fuel."],
      ["survey-pattern", "Survey Pattern", "Auto-explore follows a planned sweep: it goes where it uncovers the most fog for the energy, not just to the nearest."],
      ["storm-pilot", "Storm Pilot", "Landing ratings for gravity and pressure +20%."],
      ["ground-navigator", "Ground Navigator", "The rover crosses rough ground as if it were plain, and the boat rides the currents: 15% faster at sea."],
    ],
  ],
  engineering: [
    [
      ["drive-tuning", "Drive Tuning", "+2 effective Navigation levels for flight fuel."],
      ["afterburner", "Afterburner", "+10% cruise speed."],
      ["lift-rating", "Lift Rating", "+0.2 g landing gravity rating."],
      ["drive-repair", "Drive Repair", "Damage control fixes the drives twice as fast in battle; yard repairs take half the time."],
      ["overdrive", "Overdrive", "Breaking away in battle: a 40% speed burst, with a 1-in-4 chance of straining the drives."],
    ],
    [
      ["power-management", "Power Management", "+15% rover and boat energy capacity."],
      ["fast-charge", "Fast Charge", "The rover and the boat charge twice as fast at the ship."],
      ["sensor-boost", "Sensor Boost", "+1 hex of sensor sweep."],
      ["fire-control", "Fire Control", "In battle: weapons hit more often and 10% harder."],
      ["shield-tuning", "Shield Tuning", "In battle: shields soak 15% more."],
    ],
    [
      ["drill-master", "Drill Master", "+2 effective Engineering levels for drill rate."],
      ["jury-rig", "Jury-Rig", "The first incident on each landing costs no time."],
      ["deep-bore", "Deep Bore", "The drill reaches 20% deeper."],
      ["rover-overhaul", "Vehicle Overhaul", "+25% rover and boat cargo capacity."],
      ["long-shifts", "Long Shifts", "The rover and the boat each carry a spare cell pack, half a charge: when the cells run low on a trip out, the crew plugs it in instead of coming home. It recharges with the vehicle."],
    ],
  ],
  comms: [
    [
      ["deal-maker", "Deal Maker", "+2 effective Comms levels for contract pay."],
      ["extensions", "Extensions", "Contracts allow 25% more time."],
      ["note-restructuring", "Note Restructuring", "The Exchange cuts your loan rate by a third (3% a year becomes 2%)."],
      ["favors-owed", "Favors Owed", "Each clan forgives one lapsed contract: no lost standing, no hard feelings."],
      ["preferred-captain", "Preferred Captain", "Clans offer you exclusive, high-value contracts."],
    ],
    [
      ["market-wire", "Market Wire", "See where each commodity's price is heading over the next week."],
      ["long-ears", "Long Ears", "+1 sensor tier for orbital region readings."],
      ["distress-net", "Distress Net", "Rescue tenders arrive in half the time and charge 25% less."],
      ["early-warning", "Early Warning", "Spot raiders first far more often in flight, and a head start when running."],
      ["listening-post", "Listening Post", "Arriving at uncharted stars, sometimes picks up the Covenant's \"impossible\" signal."],
    ],
    [
      ["clan-dialects", "Clan Dialects", "Standing gains with the clans +25%."],
      ["translator", "Translator", "Basic alien phrases.", "M6 aliens"],
      ["xenolinguist", "Xenolinguist", "Reveals hidden dialogue options.", "M6 aliens"],
      ["cultural-insight", "Cultural Insight", "Better trade terms with aliens.", "M6 aliens"],
      ["first-words", "First Words", "First contact can't go hostile on the first exchange.", "M6 aliens"],
    ],
  ],
  medical: [
    [
      ["triage", "Triage", "+2 effective Medical levels for time lost to incidents."],
      ["hazard-suits", "Hazard Suits", "+1 radiation rating and 20 °C more temperature range for landing."],
      ["stabilize", "Stabilize", "Injuries heal twice as fast."],
      ["surgeon", "Surgeon", "Operates on critical injuries aboard: no race home to the Intrepid (unless the medic is the patient)."],
      ["combat-medic", "Combat Medic", "Injuries taken in a fight are one step less severe."],
    ],
    [
      ["containment", "Containment", "+2 specimen slots on the rover, the boat and the ship."],
      ["culture-lab", "Culture Lab", "+2 effective Medical levels for specimen prices."],
      ["pathogen-screen", "Pathogen Screen", "Immunity to alien sickness events.", "hostile life"],
      ["bio-assay", "Bio-Assay", "Specimens show which research projects want them."],
      ["living-archive", "Living Archive", "Specimen research projects run 25% faster."],
    ],
    [
      ["mentor", "Mentor", "The whole crew earns 10% more experience."],
      ["morale", "Morale", "Shore leave restores happiness twice as fast, and good news lifts spirits 50% more."],
      ["steady-hands", "Steady Hands", "Drilling incidents are 15% rarer."],
      ["longevity", "Longevity", "Crew retire five years later."],
      ["family-ship", "Family Ship", "A retiring veteran leaves a trained protégé in their post: half their level, the same clan and craft."],
    ],
  ],
  captain: [
    [
      ["talent-scout", "Talent Scout", "The hiring hall offers two more recruits, at higher levels."],
      ["recruiter", "Recruiter", "Signing fees halved."],
      ["inspiring", "Inspiring", "The whole crew earns 10% more experience."],
      ["loyalty", "Loyalty", "Loyalty grows 50% faster, and veterans put off retiring by two years."],
      ["silver-tongue", "Silver Tongue", "+15% to talk raiders into letting you go (and colonists into moving, once there are outposts)."],
    ],
    [
      ["haggler", "Haggler", "+2 effective Captain levels for sale prices."],
      ["bulk-seller", "Bulk Seller", "Big lots move the market price 30% less."],
      ["credit-line", "Credit Line", "The Exchange extends 50% more fuel credit."],
      ["futures", "Futures", "Commodity futures contracts.", "Exchange futures"],
      ["shareholder", "Shareholder", "A cut of an outpost's trade.", "outposts (M4)"],
    ],
    [
      ["hunch", "Hunch", "The region chart marks where your gut says to land."],
      ["read-the-room", "Read the Room", "See crew happiness and loyalty as exact 0–100 scores, not just low, medium or high."],
      ["fortune-favors", "Fortune Favors", "Rare mineral specimens are twice as likely, and a quarter of incidents turn up a specimen."],
      ["read-the-enemy", "Read the Enemy", "In battle: see what the raider means to do next."],
      ["sixth-sense", "Sixth Sense", "Sometimes notices the world's \"seams\" on landing: evidence for the Covenant."],
    ],
  ],
};

export const PERKS: readonly PerkDef[] = (Object.keys(TREES) as Station[]).flatMap((station) =>
  TREES[station].flatMap((rows, b) =>
    rows.map(([id, name, text, needs], t) => ({
      id,
      station,
      branch: BRANCHES[station][b] as string,
      tier: (t + 1) as PerkDef["tier"],
      name,
      text,
      ...(needs ? { needs } : {}),
    })),
  ),
);

export const PERKS_BY_ID = new Map(PERKS.map((p) => [p.id, p]));

export type PerkId = string;
