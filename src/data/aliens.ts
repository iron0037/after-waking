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
  /** What the conversation comes to, the first time. */
  text: string;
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
  topics: AlienTopic[];
}

export const REMNANT: Species = {
  id: "remnant",
  name: "the Remnant",
  selfName: "the Velesh",
  outpostName: "the Lantern",
  shipName: "Remnant ship",
  blurb: "A people who lost their own history. They are patient, curious, and a little sad.",
  topics: [
    {
      id: "greeting",
      title: "Greeting",
      at: 0,
      text: "They answer with light: a slow ripple of color along the nearest hull, repeated until your comms officer repeats it back. Then a second pattern, and a third. It's a start.",
    },
    {
      id: "names",
      title: "Names",
      at: 15,
      text: "They call themselves the Velesh. The word, as near as your comms officer can make it out, means \"what is left over\".",
    },
    {
      id: "trade",
      title: "Trade",
      at: 25,
      text: "They understand trade well enough: plicite for news of the stars. Charts of the systems you've seen please them most. They have none of their own.",
    },
    {
      id: "past",
      title: "Their past",
      at: 45,
      text: "They remember that they forgot. Their records stop, all at once, a long time ago. Before that there are only fragments, scattered on worlds they can no longer find.",
    },
    {
      id: "fragments",
      title: "The fragments",
      at: 65,
      text: "They describe the fragments: worked stone and glass, buried under worlds with their kind of sky. Whoever finds one, they say, would be owed more than they know how to give.",
    },
    {
      id: "intrepid",
      title: "The Intrepid",
      at: 85,
      text: "They ask about the Intrepid and listen for a long time. \"You also woke somewhere you did not choose,\" your comms officer translates at last. \"We know that place.\"",
    },
  ],
};

export const SPECIES: Record<SpeciesId, Species> = { remnant: REMNANT };
