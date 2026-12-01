import type { CategoryId, DrillType } from "./scenarios";

// A persona is the kind of speaker the learner is training to become. Picking
// one replaces the long profile form: it sets the default role, which
// situations matter, which conversations are recommended, what the
// calibration asks, and what "great" means when the coach judges an answer.

export type PersonaId = "engineer" | "sales" | "negotiator" | "closer" | "trader" | "other";

export interface CalibrationRep {
  drillType: DrillType;
  label: string;
  reason: string;
  prompt: string;
  audience: string;
}

export interface Persona {
  id: PersonaId;
  label: string;
  /** One line on the persona card. */
  tagline: string;
  /** The archetype, shown small on the card. */
  archetype: string;
  /** Default for the profile's "role" field. */
  role: string;
  categories: CategoryId[];
  /** Recommended conversations, most on-target first. */
  scenarioIds: string[];
  /** What great sounds like for this persona. Read by every prompt via the learner context. */
  lens: string;
  calibration: [CalibrationRep, CalibrationRep, CalibrationRep];
}

const INTRO_REASON = "Baseline: how you sound talking about something familiar.";

export const PERSONAS: Persona[] = [
  {
    id: "engineer",
    label: "Software engineer / lead",
    tagline: "Explain hard things simply. Hold your ground with CTOs.",
    archetype: "The staff engineer everyone wants in the room",
    role: "Software engineer / tech lead",
    categories: ["technical", "leadership", "workplace", "conflict"],
    scenarioIds: [
      "explain-to-ceo",
      "cto-proposal",
      "status-slip",
      "architecture-tradeoff",
      "disagree-senior",
      "push-back-deadline",
      "blamed-incident",
      "standup-blocker",
      "run-the-meeting",
      "explain-to-junior",
      "pitch-internal-tool",
      "surprise-question-ceo",
      "peer-feedback",
      "ask-for-promotion",
    ],
    lens: "A respected software engineer or tech lead. Great sounds like: bottom line first, then the reasoning; trade-offs named explicitly, with numbers; jargon translated for whoever is listening; disagreeing with senior people calmly, with data; crisp status updates; 'I don't know yet, here's how I'll find out' instead of waffling.",
    calibration: [
      { drillType: "answer", label: "Introduce yourself", reason: INTRO_REASON, prompt: "Tell me about yourself: what you do, and what you're working on right now.", audience: "A new senior colleague" },
      {
        drillType: "explain",
        label: "Explain something technical",
        reason: "Baseline: clarity and structure when explaining.",
        prompt: "Pick a technical concept from your work that you know well, and explain it to me.",
        audience: "A smart friend who doesn't work in tech",
      },
      { drillType: "opinion", label: "Make a case", reason: "Baseline: persuasion and confidence under a light follow-up.", prompt: "What's one change your team should make? Convince me.", audience: "Your manager" },
    ],
  },
  {
    id: "sales",
    label: "Salesperson",
    tagline: "Earn attention fast, find the pain, ask for the business.",
    archetype: "The rep who always hits quota",
    role: "Account executive",
    categories: ["sales", "pitch", "negotiation", "casual"],
    scenarioIds: ["cold-call-meeting", "discovery-call", "price-objection", "close-the-deal", "product-demo-pitch", "angry-client-incident", "client-small-talk", "elevator-pitch", "networking"],
    lens: "A top-performing salesperson. Great sounds like: earning attention in the first ten seconds; sharp discovery questions, then actually listening; value framed in the buyer's terms (money, risk, time); objections met by acknowledging and probing, never by getting defensive; always asking for a concrete next step or for the business.",
    calibration: [
      { drillType: "answer", label: "Introduce yourself", reason: INTRO_REASON, prompt: "So, who are you, and why should I give you the next ten minutes?", audience: "A busy prospect who just picked up the phone" },
      { drillType: "pitch", label: "Pitch what you sell", reason: "Baseline: hook, value and the ask.", prompt: "Okay, I've got a minute. What do you sell, and why would someone like me care?", audience: "A skeptical head of operations" },
      {
        drillType: "objection",
        label: "Handle the price push-back",
        reason: "Baseline: composure and persuasion when someone says no.",
        prompt: "Honestly, it sounds fine, but it's too expensive. We're happy with what we've got.",
        audience: "A prospect at the end of your demo",
      },
    ],
  },
  {
    id: "negotiator",
    label: "Negotiator",
    tagline: "Anchor first, trade, never split the difference.",
    archetype: "The deal-maker across the table",
    role: "Negotiator / deal lead",
    categories: ["negotiation", "conflict", "sales", "pressure"],
    scenarioIds: ["lowball-anchor", "partnership-terms", "vendor-price", "scope-negotiation", "salary-negotiation", "price-objection", "close-the-deal", "disagree-senior"],
    lens: "A skilled negotiator. Great sounds like: anchoring first and ambitiously, with a rationale; never splitting the difference by reflex; trading concessions ('if you can do X, I can do Y'); labelling emotions and asking calibrated 'how' and 'what' questions; comfortable with silence; knowing and protecting the walk-away point; summarising agreements precisely.",
    calibration: [
      { drillType: "answer", label: "Introduce yourself", reason: INTRO_REASON, prompt: "Before we start, tell me a bit about yourself and what you're hoping to get out of today.", audience: "The person across the table" },
      { drillType: "objection", label: "Hold your number", reason: "Baseline: holding a position under pressure.", prompt: "That number's way off. We were thinking about half of that. Why should we pay more?", audience: "A tough procurement lead" },
      {
        drillType: "opinion",
        label: "Make your opening offer",
        reason: "Baseline: anchoring with a rationale.",
        prompt: "Alright, you've seen the scope. Put a number on the table and tell me why it's fair.",
        audience: "A partner company's head of business development",
      },
    ],
  },
  {
    id: "closer",
    label: "The Closer",
    tagline: "Win the room. Never blink. Always three moves ahead.",
    archetype: "Harvey Specter energy",
    role: "Senior partner / high-stakes negotiator",
    categories: ["negotiation", "pressure", "conflict", "pitch"],
    scenarioIds: ["settlement-showdown", "client-defection", "partner-challenge", "lowball-anchor", "close-the-deal", "hostile-qa", "salary-negotiation"],
    lens: "The Closer, an archetype in the spirit of Harvey Specter from Suits: unflappable, charismatic, always three moves ahead. Great sounds like: short declarative sentences with zero apologies or hedges; controlling the frame and the tempo; revealing leverage deliberately, at the moment it lands hardest; meeting attacks with calm confidence and a counter, never defensiveness; using silence and wit; making the other side feel the cost of saying no; never negotiating against yourself; walking away credibly. Confident, never cruel or abusive.",
    calibration: [
      { drillType: "answer", label: "Introduce yourself", reason: INTRO_REASON, prompt: "I've heard a lot about you. Tell me why I should trust you with something that matters.", audience: "A powerful prospective client" },
      { drillType: "objection", label: "Call their bluff", reason: "Baseline: composure when someone tries to intimidate you.", prompt: "We'll go to trial before we pay a cent. Your client doesn't have the stomach for it.", audience: "Opposing counsel" },
      { drillType: "pitch", label: "Close the room", reason: "Baseline: conviction and the ask.", prompt: "You've got sixty seconds. Convince me to sign with you today, not next quarter.", audience: "A CEO choosing between you and a rival" },
    ],
  },
  {
    id: "trader",
    label: "The Rainmaker",
    tagline: "Hook anyone in ten seconds, from a cold call to a first date.",
    archetype: "Wall Street trader energy",
    role: "Trader / broker",
    categories: ["sales", "pitch", "casual", "pressure"],
    scenarioIds: ["whale-cold-call", "trade-idea-pitch", "client-lost-money", "bar-prospect", "first-date", "networking", "elevator-pitch", "price-objection"],
    lens: "The Rainmaker, a Wall Street trader and broker archetype: fast, magnetic, persuasive, always finding the next client. Great sounds like: a hook in the first sentence; speaking in numbers and conviction ('here's the trade, here's why now, here's the risk'); building rapport within seconds through genuine curiosity and humour; reading the room and matching its energy; taking a 'no' without flinching; making any social setting (a bar, a dinner, a first date) warm and fun without being sleazy or pushy; owning losses straight and keeping the client.",
    calibration: [
      { drillType: "answer", label: "Introduce yourself", reason: INTRO_REASON, prompt: "You've got thirty seconds before I hang up. Who are you, and why are you calling me?", audience: "A wealthy prospect you cold-called" },
      { drillType: "pitch", label: "Pitch a trade", reason: "Baseline: conviction, numbers and speed.", prompt: "Give me your best idea right now. What's the trade, why now, and what's the risk?", audience: "A portfolio manager" },
      { drillType: "opinion", label: "Make your call", reason: "Baseline: holding a view under a light challenge.", prompt: "Everyone's bullish. Tell me where the market goes next quarter, and convince me.", audience: "A senior trader on the desk" },
    ],
  },
  {
    id: "other",
    label: "Something else",
    tagline: "Tell the coach your role and goals in your own words.",
    archetype: "Your own path",
    role: "",
    categories: [],
    scenarioIds: [],
    lens: "",
    calibration: [
      { drillType: "answer", label: "Introduce yourself", reason: INTRO_REASON, prompt: "Tell me about yourself: what you do, and what you're working on right now.", audience: "A new senior colleague" },
      { drillType: "explain", label: "Explain something you know", reason: "Baseline: clarity and structure when explaining.", prompt: "Pick something from your work that you know well, and explain it to me.", audience: "A smart friend outside your field" },
      { drillType: "opinion", label: "Make a case", reason: "Baseline: persuasion and confidence under a light follow-up.", prompt: "What's one change your team or company should make? Convince me.", audience: "Your manager" },
    ],
  },
];

export const personaById = Object.fromEntries(PERSONAS.map((p) => [p.id, p])) as Record<PersonaId, Persona>;
export const PERSONA_IDS = PERSONAS.map((p) => p.id) as [PersonaId, ...PersonaId[]];
