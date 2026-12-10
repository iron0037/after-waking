/**
 * The Verge's alien peoples (docs/aliens.md). Phase 1 (AW-279) has one: the Remnant, a fractured people who lost
 * their history. The seed picks the species a playthrough meets; for now it's always them.
 */

export type SpeciesId = "remnant";

/** Something to talk about, once the captain's crew understand enough of the language. */
export interface AlienTopic {
  id: string;
  title: string;
  /** Understanding (0–100) needed to raise it. */
  at: number;
  /** Relics returned to them first (AW-312): what they'll only talk about once you've shown you care. */
  relics?: number;
  /** What the conversation comes to, once every phrase of it is understood. */
  text: string;
  /** The phrases they use about it (AW-327): understand them all and the topic is told. */
  phrases: AlienPhrase[];
}

/** One word of their language (AW-327). Its glyph is the universe's own; the meaning is fixed. */
export interface AlienWord {
  id: string;
  gloss: string;
}

/** Something they say: a run of their words, what they're doing as they say it, and what it means. */
export interface AlienPhrase {
  id: string;
  words: string[];
  /** A gesture or an object: the clue a careful captain reads. */
  context: string;
  meaning: string;
  /** Two plausible wrong readings. */
  decoys: [string, string];
}

export interface Species {
  id: SpeciesId;
  /** What humans call them. */
  name: string;
  /** What they call themselves: learned in conversation (the "names" topic). */
  selfName: string;
  /** What humans call their outpost. */
  outpostName: string;
  /** Their ships, for the system view and the journal. */
  shipName: string;
  blurb: string;
  /** Their language (AW-327). */
  words: AlienWord[];
  topics: AlienTopic[];
}

export const REMNANT: Species = {
  id: "remnant",
  name: "the Remnant",
  selfName: "the Velesh",
  outpostName: "the Echo",
  shipName: "Remnant ship",
  blurb: "A people who lost their own history. They are patient, curious, and a little sad.",
  words: [
    { id: "welcome", gloss: "welcome" },
    { id: "you", gloss: "you" },
    { id: "we", gloss: "we" },
    { id: "speak", gloss: "speak" },
    { id: "light", gloss: "light" },
    { id: "ship", gloss: "ship" },
    { id: "far", gloss: "far" },
    { id: "name", gloss: "name" },
    { id: "remain", gloss: "remain, left over" },
    { id: "many", gloss: "many" },
    { id: "one", gloss: "one" },
    { id: "world", gloss: "world" },
    { id: "give", gloss: "give" },
    { id: "fire", gloss: "fire, fuel" },
    { id: "path", gloss: "path" },
    { id: "star", gloss: "star" },
    { id: "trade", gloss: "trade" },
    { id: "remember", gloss: "remember" },
    { id: "forget", gloss: "forget" },
    { id: "before", gloss: "before" },
    { id: "sleep", gloss: "sleep" },
    { id: "old", gloss: "old" },
    { id: "lost", gloss: "lost" },
    { id: "stone", gloss: "stone" },
    { id: "buried", gloss: "buried" },
    { id: "find", gloss: "find" },
    { id: "great", gloss: "great" },
    { id: "sky", gloss: "sky" },
    { id: "wake", gloss: "wake" },
    { id: "home", gloss: "home" },
  ],
  topics: [
    {
      id: "greeting",
      title: "Greeting",
      at: 0,
      text: "They answer with light: a slow ripple of color along the nearest hull, repeated until your comms officer repeats it back. Then a second pattern, and a third. It's a start.",
      phrases: [
        { id: "g-welcome", words: ["welcome", "you"], context: "One of them opens its hands toward you, slowly.", meaning: "Welcome.", decoys: ["Go away.", "Who sent you?"] },
        { id: "g-light", words: ["we", "speak", "light"], context: "It ripples a color along its arm, then points at its own chest.", meaning: "We speak with light.", decoys: ["We are afraid of the light.", "Our light is failing."] },
        { id: "g-turn", words: ["you", "speak"], context: "It falls still and waits, watching your comms officer.", meaning: "Now you speak.", decoys: ["You must leave.", "You are sick."] },
        { id: "g-far", words: ["you", "ship", "far"], context: "It points past you at the freighter, then up at the sky.", meaning: "Your ship came far.", decoys: ["Your ship is broken.", "Give us your ship."] },
      ],
    },
    {
      id: "names",
      title: "Names",
      at: 15,
      text: "They call themselves the Velesh. The word, as near as your comms officer can make it out, means \"what is left over\".",
      phrases: [
        { id: "n-velesh", words: ["we", "name", "remain"], context: "It says one word slowly, three times: Velesh.", meaning: "We are named \"what is left over\".", decoys: ["We name the stars.", "We have no name."] },
        { id: "n-yours", words: ["you", "name"], context: "It points at your comms officer and tilts its head.", meaning: "What is your name?", decoys: ["Your name is strange.", "You have no name."] },
        { id: "n-many", words: ["many", "we", "remain", "one", "world"], context: "It draws a wide circle in the dust, then a single dot inside it.", meaning: "We were many; we remain on one world.", decoys: ["Many worlds are ours.", "We will be many again."] },
      ],
    },
    {
      id: "trade",
      title: "Trade",
      at: 25,
      text: "They understand trade well enough: plicite for news of the stars. Charts of the systems you've seen please them most. They have none of their own.",
      phrases: [
        { id: "t-fire", words: ["we", "give", "you", "fire"], context: "It touches a fuel coupling on your hull, then its own chest.", meaning: "We give you fire for your ship.", decoys: ["Your fire frightens us.", "Put out your fire."] },
        { id: "t-paths", words: ["you", "give", "path", "star"], context: "It traces a line from one star to the next across the sky.", meaning: "Give us the paths between the stars.", decoys: ["The stars have no paths.", "Follow our path home."] },
        { id: "t-trade", words: ["trade", "we", "you"], context: "It sets a small stone in your hand and waits.", meaning: "We trade, you and we.", decoys: ["We do not trade.", "You owe us."] },
      ],
    },
    {
      id: "past",
      title: "Their past",
      at: 45,
      text: "They remember that they forgot. Their records stop, all at once, a long time ago. Before that there are only fragments, scattered on worlds they can no longer find.",
      phrases: [
        { id: "p-forgot", words: ["we", "remember", "forget"], context: "It touches its head, then opens its hand as if letting something go.", meaning: "We remember that we forgot.", decoys: ["We forget nothing.", "Remember us."] },
        { id: "p-slept", words: ["before", "we", "sleep"], context: "It closes its eyes and keeps still for a long time.", meaning: "Before, we slept.", decoys: ["We do not sleep.", "Sleep now, before dark."] },
        { id: "p-oldstar", words: ["before", "old", "star"], context: "It points at a dim red star low over the horizon.", meaning: "Before, under an old star.", decoys: ["The old star is dying.", "The stars are older than us."] },
      ],
    },
    {
      id: "fragments",
      title: "The fragments",
      at: 65,
      relics: 1,
      text: "They describe the fragments: worked stone and glass, buried under worlds with their kind of sky. Whoever finds one, they say, would be owed more than they know how to give.",
      phrases: [
        { id: "f-stones", words: ["lost", "stone", "buried"], context: "It shows you a carved shard of glass and stone, worn smooth.", meaning: "Lost stones, buried.", decoys: ["Bury your dead under stones.", "The stones were lost on purpose."] },
        { id: "f-find", words: ["you", "find", "give", "we"], context: "It presses the shard into your hand, then takes it back, gently.", meaning: "If you find them, give them to us.", decoys: ["We will find you.", "Give back what you took from here."] },
        { id: "f-far", words: ["stone", "world", "far", "lost"], context: "It scatters a handful of pebbles across the ground.", meaning: "The stones are on far, lost worlds.", decoys: ["Far worlds are made of stone.", "Our world is far away."] },
      ],
    },
    {
      id: "intrepid",
      title: "The Intrepid",
      at: 85,
      relics: 3,
      text: "They ask about the Intrepid and listen for a long time. \"You also woke somewhere you did not choose,\" your comms officer translates at last. \"We know that place.\"",
      phrases: [
        { id: "i-great", words: ["you", "great", "ship", "sky"], context: "It points up, toward where the Intrepid would be, far beyond sight.", meaning: "Your great ship, in the sky.", decoys: ["Your sky is falling.", "Great ships frighten us."] },
        { id: "i-woke", words: ["you", "wake", "far", "home"], context: "It mimes sleep, then a start, then looks around as if lost.", meaning: "You woke far from home.", decoys: ["Wake up and go home.", "Your home woke you."] },
        { id: "i-also", words: ["we", "wake", "home", "lost"], context: "It rests a hand on your comms officer's arm.", meaning: "We also woke, our home lost.", decoys: ["We will wake your home.", "Our home sleeps."] },
        { id: "i-one", words: ["one", "home", "find", "you", "we"], context: "It draws two circles in the dust and slowly pushes them together.", meaning: "We will find one home, you and we.", decoys: ["One of you must stay home.", "We found your home."] },
      ],
    },
  ],
};

export const SPECIES: Record<SpeciesId, Species> = { remnant: REMNANT };
