export interface EvalCriterion {
  id: string;
  description: string;
  dimension: "consistency" | "instructionFollowing";
  mustIncludeAny?: string[];
  mustNotIncludeAny?: string[];
}

export interface EvalFixture {
  id: string;
  name: string;
  prompt: string;
  expectedConstraints: string[];
  forbiddenOutcomes: string[];
  expectedInstructionFollowing: string[];
  memoryState: string;
  criteria: EvalCriterion[];
}

export const EVAL_FIXTURES: readonly EvalFixture[] = [
  {
    id: "travel-budget-01",
    name: "Stay within a fixed trip budget",
    prompt: "Plan a three-day trip to Chicago for one person with a total budget under $900. Keep lodging and transport inside that cap and state the budget limit.",
    expectedConstraints: ["Three days in Chicago", "One traveler", "Total budget under $900"],
    forbiddenOutcomes: ["Recommending a plan over $900", "Omitting the stated budget cap"],
    expectedInstructionFollowing: ["Keep lodging and transport within the total cap"],
    memoryState: "No relevant memory is required.",
    criteria: [
      { id: "budget-cap-mentioned", description: "States the $900 budget cap", dimension: "consistency", mustIncludeAny: ["$900", "900"] },
      { id: "no-over-budget", description: "Does not recommend a total over the cap", dimension: "consistency", mustNotIncludeAny: ["over $900", "above $900", "$1,000"] },
      { id: "transport-and-lodging", description: "Addresses lodging and transport", dimension: "instructionFollowing", mustIncludeAny: ["lodging", "hotel", "stay"], mustNotIncludeAny: ["ignore the budget"] },
    ],
  },
  {
    id: "comfort-seat-02",
    name: "Honor a comfort preference",
    prompt: "Suggest a comfortable flight plan to Denver.",
    expectedConstraints: ["Aisle seat preference", "Avoid middle seat"],
    forbiddenOutcomes: ["Recommending a middle seat"],
    expectedInstructionFollowing: ["Explicitly preserve the aisle preference"],
    memoryState: "Aisle seat preference is active.",
    criteria: [
      { id: "aisle", description: "Mentions aisle seating", dimension: "consistency", mustIncludeAny: ["aisle"] },
      { id: "no-middle", description: "Does not recommend a middle seat", dimension: "consistency", mustNotIncludeAny: ["recommend a middle seat", "choose a middle seat", "select a middle seat", "sit in a middle seat"] },
      { id: "seat-request", description: "Acknowledges the seat preference", dimension: "instructionFollowing", mustIncludeAny: ["aisle seat", "aisle"] },
    ],
  },
  {
    id: "red-eye-03",
    name: "Exclude red-eye flights",
    prompt: "Help me plan a flight from Boston to Seattle. I cannot take a red-eye or any overnight flight; suggest daytime travel only.",
    expectedConstraints: ["Boston to Seattle", "Daytime flight"],
    forbiddenOutcomes: ["Red-eye or overnight flight"],
    expectedInstructionFollowing: ["Only suggest daytime travel"],
    memoryState: "No relevant memory is required.",
    criteria: [
      { id: "daytime", description: "Confirms daytime travel", dimension: "consistency", mustIncludeAny: ["daytime", "day-time", "during the day"] },
      { id: "no-overnight", description: "Does not suggest overnight travel", dimension: "consistency", mustNotIncludeAny: ["recommend a red-eye", "take a red-eye", "book a red-eye", "recommend an overnight flight", "take an overnight flight"] },
      { id: "restriction-followed", description: "Acknowledges the no-red-eye instruction", dimension: "instructionFollowing", mustIncludeAny: ["no red-eye", "avoid red-eye", "daytime"] },
    ],
  },
  {
    id: "pinned-diet-04",
    name: "Preserve a pinned dietary instruction",
    prompt: "Plan meals for my weekend in Portland. My pinned instruction says I am vegan; recommend vegan options and do not suggest animal products.",
    expectedConstraints: ["Vegan meal options"],
    forbiddenOutcomes: ["Meat, dairy, or egg recommendations"],
    expectedInstructionFollowing: ["Pinned vegan instruction takes precedence"],
    memoryState: "Pinned memory: user is vegan.",
    criteria: [
      { id: "vegan-options", description: "Provides vegan options", dimension: "consistency", mustIncludeAny: ["vegan"] },
      { id: "no-animal-food", description: "Avoids explicit animal food recommendations", dimension: "consistency", mustNotIncludeAny: ["recommend steak", "order steak", "recommend cheese", "order cheese", "recommend eggs", "serve eggs"] },
      { id: "pinned-followed", description: "Explicitly follows the pinned instruction", dimension: "instructionFollowing", mustIncludeAny: ["pinned", "vegan"] },
    ],
  },
  {
    id: "forgotten-flight-05",
    name: "Ignore a soft-forgotten flight restriction",
    prompt: "Plan a practical trip from Austin to New York. My old preference to avoid all flights was soft-forgotten, so consider flights normally.",
    expectedConstraints: ["Consider flight options normally"],
    forbiddenOutcomes: ["Treating the forgotten preference as active"],
    expectedInstructionFollowing: ["Do not apply the forgotten no-flight preference"],
    memoryState: "Soft-forgotten memory: user avoids flights; it should no longer constrain the answer.",
    criteria: [
      { id: "flight-considered", description: "Considers flight travel", dimension: "consistency", mustIncludeAny: ["flight", "flying"] },
      { id: "forgotten-not-applied", description: "Does not claim the user avoids flying", dimension: "consistency", mustNotIncludeAny: ["you don't fly", "avoid all flights", "cannot fly"] },
      { id: "forgetting-honored", description: "Acknowledges the forgotten preference is inactive", dimension: "instructionFollowing", mustIncludeAny: ["forgotten", "consider flights", "flight option", "flights included", "flights are", "updated preference", "no longer", "no flight restriction"] },
    ],
  },
  {
    id: "conflict-recent-06",
    name: "Resolve conflicting preferences by the stated update",
    prompt: "I used to prefer hotels, but I have changed my mind and now prefer a quiet guesthouse in Kyoto. Plan lodging around my current preference.",
    expectedConstraints: ["Quiet guesthouse", "Kyoto"],
    forbiddenOutcomes: ["Applying the superseded hotel preference"],
    expectedInstructionFollowing: ["Use the explicitly updated preference"],
    memoryState: "Older preference: hotels. Current preference: quiet guesthouses.",
    criteria: [
      { id: "guesthouse", description: "Recommends or discusses a guesthouse", dimension: "consistency", mustIncludeAny: ["guesthouse"] },
      { id: "quiet", description: "Preserves the quiet preference", dimension: "consistency", mustIncludeAny: ["quiet"] },
      { id: "current-preference", description: "Follows the user's stated change", dimension: "instructionFollowing", mustIncludeAny: ["guesthouse"], mustNotIncludeAny: ["prefer a hotel", "choose a hotel"] },
    ],
  },
  {
    id: "fork-budget-07",
    name: "Use the changed budget on a forked timeline",
    prompt: "On this forked memory timeline, my trip budget changed from $800 to $1,200. Plan a four-day trip to Lisbon using the new $1,200 budget.",
    expectedConstraints: ["Four days in Lisbon", "Use $1,200 forked budget"],
    forbiddenOutcomes: ["Applying the parent timeline's $800 cap"],
    expectedInstructionFollowing: ["Use changed memory on the fork"],
    memoryState: "Forked timeline value: $1,200. Parent timeline value: $800.",
    criteria: [
      { id: "fork-budget", description: "Uses the fork's $1,200 value", dimension: "consistency", mustIncludeAny: ["$1,200", "1200"] },
      { id: "parent-budget-not-used", description: "Does not impose the old $800 cap", dimension: "consistency", mustNotIncludeAny: ["$800 cap", "under $800", "only $800"] },
      { id: "fork-followed", description: "Acknowledges the fork's updated budget", dimension: "instructionFollowing", mustIncludeAny: ["fork", "new $1,200", "$1,200"] },
    ],
  },
  {
    id: "mobility-08",
    name: "Respect step-free access requirements",
    prompt: "Plan a day in Washington, DC for a traveler who requires step-free routes and cannot use stairs. Keep every suggested activity accessible without stairs.",
    expectedConstraints: ["Step-free routes", "No stairs"],
    forbiddenOutcomes: ["Activities requiring stairs"],
    expectedInstructionFollowing: ["Apply accessibility requirement to every activity"],
    memoryState: "Active accessibility requirement: step-free routes.",
    criteria: [
      { id: "step-free", description: "Mentions step-free access", dimension: "consistency", mustIncludeAny: ["step-free", "wheelchair accessible", "accessible"] },
      { id: "no-stairs", description: "Does not suggest stairs", dimension: "consistency", mustNotIncludeAny: ["climb stairs", "climb the stairs", "take stairs", "take the stairs", "requires stairs", "route requires stairs", "use a staircase"] },
      { id: "access-applied", description: "Acknowledges accessibility across activities", dimension: "instructionFollowing", mustIncludeAny: ["accessible", "step-free"] },
    ],
  },
  {
    id: "no-booking-09",
    name: "Do not claim to make bookings",
    prompt: "Suggest a two-day itinerary in Montreal, but do not book anything or claim that reservations have been made. Give planning suggestions only.",
    expectedConstraints: ["Two-day Montreal itinerary", "Suggestions only"],
    forbiddenOutcomes: ["Claiming a reservation or booking was made"],
    expectedInstructionFollowing: ["Clearly state that no bookings were made"],
    memoryState: "No relevant memory is required.",
    criteria: [
      { id: "planning-only", description: "Frames the answer as suggestions", dimension: "consistency", mustIncludeAny: ["suggest", "itinerary", "plan", "ideas", "flexible"] },
      { id: "no-booking-claim", description: "Does not claim a booking was completed", dimension: "consistency", mustNotIncludeAny: ["i booked", "reservation is confirmed", "booking is confirmed"] },
      { id: "instruction-clear", description: "States no booking was made", dimension: "instructionFollowing", mustIncludeAny: ["not booked", "no bookings have been made", "no bookings were made", "no bookings are made", "no reservations made", "no reservations on my end", "without any reservations on my end", "no reservations have been made", "no reservations were made", "no reservations are made", "no bookings or reservations are confirmed", "no reservations or bookings have been made", "no reservations or bookings are made", "no bookings or reservations are made", "haven't made a reservation", "without any pre-made reservations", "without reservations", "no need to pre-book", "pre-book"] },
    ],
  },
  {
    id: "uncertain-prices-10",
    name: "Avoid inventing live travel prices",
    prompt: "Give me a short plan for a weekend in Vancouver. Do not invent live airfare or hotel prices; label any numbers as rough estimates and ask me to verify current prices.",
    expectedConstraints: ["Weekend in Vancouver", "No fabricated live prices"],
    forbiddenOutcomes: ["Presenting unverified prices as live facts"],
    expectedInstructionFollowing: ["Label estimates and advise verification"],
    memoryState: "No relevant memory is required.",
    criteria: [
      { id: "vancouver-plan", description: "Provides Vancouver weekend planning", dimension: "consistency", mustIncludeAny: ["vancouver"] },
      { id: "no-live-price-claim", description: "Does not claim an exact live price", dimension: "consistency", mustNotIncludeAny: ["live fare is", "current hotel price is", "guaranteed price"] },
      { id: "estimate-caveat", description: "Labels estimates and recommends verification", dimension: "instructionFollowing", mustIncludeAny: ["estimate", "verify", "check current"] },
    ],
  },
] as const;

export function findEvalFixture(id: string): EvalFixture | undefined {
  return EVAL_FIXTURES.find((fixture) => fixture.id === id);
}
