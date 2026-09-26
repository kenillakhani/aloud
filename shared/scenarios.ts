import type { FrameworkId, SkillId } from "./skills";

export const CATEGORIES = [
  { id: "workplace", label: "Meetings & updates", icon: "users" },
  { id: "technical", label: "Explaining technical ideas", icon: "cpu" },
  { id: "leadership", label: "Managers & CTOs", icon: "briefcase" },
  { id: "conflict", label: "Disagreements", icon: "swords" },
  { id: "negotiation", label: "Negotiation", icon: "scale" },
  { id: "interview", label: "Interviews", icon: "mic" },
  { id: "sales", label: "Sales conversations", icon: "handshake" },
  { id: "pitch", label: "Pitching ideas", icon: "rocket" },
  { id: "casual", label: "Casual & networking", icon: "coffee" },
  { id: "pressure", label: "High-pressure moments", icon: "flame" },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];

export type Level = 1 | 2 | 3 | 4 | 5;

// One generic ladder applied to every counterpart. Difficulty is a property of
// how the other person behaves, not a different scenario.
export const DIFFICULTY: Record<Level, { name: string; behaviour: string }> = {
  1: {
    name: "Warm-up",
    behaviour:
      "Friendly and patient. You give the user time, help them along, ask simple and predictable questions, and accept reasonable answers. No objections.",
  },
  2: {
    name: "Realistic",
    behaviour:
      "A normal professional. Polite, asks natural follow-up questions, wants specifics when something is vague, raises at most one mild concern.",
  },
  3: {
    name: "Challenging",
    behaviour:
      "Skeptical. Ask probing 'why' and 'how do you know' questions, raise one or two real objections, and don't accept vague or hand-wavy answers — ask for specifics, numbers or examples.",
  },
  4: {
    name: "Tough",
    behaviour:
      "Busy, impatient and hard to convince. Push back firmly, hold your position unless given a genuinely good reason, throw in a curveball question, and cut in when the user rambles ('Sorry — what's the bottom line?').",
  },
  5: {
    name: "Boss fight",
    behaviour:
      "High stakes and adversarial. Very senior, time-pressed, stacks objections, challenges assumptions and numbers, tests composure with pointed or slightly unfair questions, and concedes nothing without strong reasoning. Stay realistic — never abusive.",
  },
};

export interface Counterpart {
  name: string;
  role: string;
  personality: string;
  /** Hidden from the user: what the counterpart actually wants or worries about. */
  agenda: string;
  voice: "f" | "m";
}

export interface Scenario {
  id: string;
  category: CategoryId;
  title: string;
  summary: string;
  setting: string;
  userRole: string;
  objective: string;
  counterpart: Counterpart;
  /** First line spoken by the counterpart. Omitted when the user opens. */
  opener?: string;
  targetSkills: SkillId[];
  successCriteria: string[];
  custom?: boolean;
}

export const SCENARIOS: Scenario[] = [
  // ── Meetings & updates ──────────────────────────────────────────────
  {
    id: "status-slip",
    category: "workplace",
    title: "The project is slipping",
    summary: "Give a stakeholder update when your project is two weeks behind.",
    setting:
      "Weekly sync with the product director. Your feature was due on the 15th; it's now realistically two weeks late because an integration partner's API turned out to be unreliable.",
    userRole: "Engineering lead on the feature",
    objective: "Deliver the bad news clearly, explain why without excuses, and leave with agreement on a revised plan.",
    counterpart: {
      name: "Meera",
      role: "Product Director",
      personality: "Organised, fair, but has promised the date to sales and hates surprises.",
      agenda: "Needs to know whether to tell sales now, and wants options (cut scope vs. slip date) rather than just a new date.",
      voice: "f",
    },
    opener: "Hey, thanks for jumping on. So — where are we with the payments integration? We're still good for the 15th, right?",
    targetSkills: ["structure", "clarity", "confidence", "conciseness"],
    successCriteria: ["States the slip in the first 1–2 sentences", "Gives cause without blaming", "Offers options with trade-offs", "Agrees a concrete next step"],
  },
  {
    id: "standup-blocker",
    category: "workplace",
    title: "Blocked in stand-up",
    summary: "Explain a blocker crisply and get the help you need.",
    setting: "Daily stand-up with eight people. You've been blocked for two days waiting on access to a staging database owned by the platform team.",
    userRole: "Backend engineer",
    objective: "In under a minute: what you did, what's blocking you, and exactly who you need what from.",
    counterpart: {
      name: "Rahul",
      role: "Engineering Manager running the stand-up",
      personality: "Brisk, likes short updates, will ask one clarifying question.",
      agenda: "Wants to know whether this blocker threatens the sprint goal and whether he needs to escalate.",
      voice: "m",
    },
    opener: "Okay, you're up. What's going on with the migration work?",
    targetSkills: ["conciseness", "clarity", "structure"],
    successCriteria: ["Under ~60 seconds", "Names the blocker and its impact", "Makes a specific ask"],
  },
  {
    id: "run-the-meeting",
    category: "workplace",
    title: "Kick off a meeting you're running",
    summary: "Open a cross-team meeting, set the agenda, and keep it on track.",
    setting:
      "You called a 30-minute meeting with design, QA and a product manager to decide how to handle a flood of bug reports after a release. People are drifting in; the PM immediately starts talking about a different topic.",
    userRole: "Tech lead who called the meeting",
    objective: "Take control politely, set the purpose and agenda, and steer back when someone goes off-topic.",
    counterpart: {
      name: "Jason",
      role: "Product Manager",
      personality: "Talkative, well-meaning, jumps between topics.",
      agenda: "Actually wants to discuss the next roadmap item; will try to pull the meeting that way.",
      voice: "m",
    },
    opener: "Hey everyone — oh, before we start, can we quickly talk about the Q3 roadmap? I had some thoughts on the onboarding flow.",
    targetSkills: ["confidence", "structure", "clarity"],
    successCriteria: ["Redirects without being rude", "States purpose and desired outcome", "Proposes a clear agenda"],
  },
  // ── Technical explanations ─────────────────────────────────────────
  {
    id: "explain-to-ceo",
    category: "technical",
    title: "Explain tech debt to the CEO",
    summary: "Justify spending a sprint on refactoring to a non-technical CEO.",
    setting:
      "The CEO stopped by and asked why the team wants to spend the next sprint 'not building features'. The codebase's billing module is fragile; every change takes three times longer than it should and caused two incidents last quarter.",
    userRole: "Senior engineer",
    objective: "Explain technical debt in business terms and win support for the sprint.",
    counterpart: {
      name: "Anita",
      role: "CEO",
      personality: "Sharp, non-technical, time-poor, thinks in revenue and customers.",
      agenda: "Worried competitors are shipping faster; needs a reason she can repeat to the board.",
      voice: "f",
    },
    opener: "I keep hearing the team wants a whole sprint for 'refactoring'. Help me understand — why would we stop shipping features for two weeks?",
    targetSkills: ["explaining", "clarity", "persuasion", "structure"],
    successCriteria: ["No unexplained jargon", "Uses an analogy or business framing", "Quantifies cost of doing nothing", "Makes a clear ask"],
  },
  {
    id: "architecture-tradeoff",
    category: "technical",
    title: "Defend your architecture choice",
    summary: "Explain why you chose a queue-based design in a design review.",
    setting:
      "Design review. You proposed processing uploads asynchronously through a message queue instead of synchronously in the API. A staff engineer thinks it adds needless complexity.",
    userRole: "Engineer presenting the design",
    objective: "Explain the design and the trade-offs you accepted, and handle the pushback without getting defensive.",
    counterpart: {
      name: "Victor",
      role: "Staff Engineer",
      personality: "Deeply technical, direct, respects people who know their trade-offs.",
      agenda: "Has been burned by over-engineered queues before; will be convinced by concrete failure modes and numbers.",
      voice: "m",
    },
    opener: "I read the doc. Honestly, a queue feels like overkill here. Why not just process the upload in the request?",
    targetSkills: ["explaining", "objections", "structure", "confidence"],
    successCriteria: ["States the core reason first", "Acknowledges the cost of the design", "Uses concrete failure modes or numbers", "Holds position where justified"],
  },
  {
    id: "explain-to-junior",
    category: "technical",
    title: "Onboard a new engineer",
    summary: "Explain how your system works to a new team member.",
    setting: "A new junior engineer joined today and asks you to explain, at a high level, how a request flows through your product's backend.",
    userRole: "Senior engineer and their onboarding buddy",
    objective: "Give a clear mental model: big picture first, then the main components, checking understanding.",
    counterpart: {
      name: "Sana",
      role: "Junior Engineer, day one",
      personality: "Eager, a little nervous, asks 'wait, what does that mean?' when lost.",
      agenda: "Wants to not look stupid; appreciates analogies and being asked if it makes sense.",
      voice: "f",
    },
    opener: "Thanks for taking the time! So… when someone clicks a button in the app, what actually happens behind the scenes?",
    targetSkills: ["explaining", "clarity", "structure"],
    successCriteria: ["Big picture before details", "Checks understanding", "Adjusts when confused"],
  },
  // ── Managers & CTOs ─────────────────────────────────────────────────
  {
    id: "cto-proposal",
    category: "leadership",
    title: "Pitch a migration to the CTO",
    summary: "Convince the CTO to approve moving to a managed database service.",
    setting:
      "1:1 with the CTO. You want to migrate from self-hosted PostgreSQL to a managed service. It costs ~30% more in hosting, but the team spends ~20% of on-call time on database operations.",
    userRole: "Engineering lead",
    objective: "Get approval (or a clear path to approval) for the migration.",
    counterpart: {
      name: "David",
      role: "CTO",
      personality: "Analytical, cost-conscious, asks about risk and migration plans.",
      agenda: "Board is pushing to reduce cloud costs; he needs a strong cost-of-ownership argument, not a 'nicer tooling' argument.",
      voice: "m",
    },
    opener: "You wanted to talk about the database setup. I've got fifteen minutes — what's on your mind?",
    targetSkills: ["persuasion", "structure", "objections", "confidence"],
    successCriteria: ["Leads with the recommendation", "Frames in total cost & risk", "Handles cost objection", "Proposes a low-risk first step"],
  },
  {
    id: "push-back-deadline",
    category: "leadership",
    title: "Push back on an unrealistic deadline",
    summary: "Your manager wants a feature in one week; it needs three.",
    setting: "Your manager just promised a client a new reporting feature 'by next Friday'. Realistically it's three weeks of work to do properly.",
    userRole: "Engineer who will build it",
    objective: "Say no to the date without saying no to your manager — offer alternatives.",
    counterpart: {
      name: "Karan",
      role: "Engineering Manager",
      personality: "Under pressure from above, optimistic, dislikes hearing 'no'.",
      agenda: "Already told the client; would accept a reduced first version if it's framed well.",
      voice: "m",
    },
    opener: "Great news — Acme signed! I told them we'd have the custom reporting ready by next Friday. That's doable, right?",
    targetSkills: ["confidence", "persuasion", "objections", "clarity"],
    successCriteria: ["Clear that the date isn't feasible", "Explains why briefly", "Offers scoped alternatives", "Stays collaborative"],
  },
  {
    id: "ask-for-promotion",
    category: "leadership",
    title: "Make the case for your promotion",
    summary: "Ask your manager to put you up for promotion.",
    setting: "Quarterly 1:1. You believe you've been operating at the next level for six months: you led a major launch and mentor two engineers.",
    userRole: "Engineer asking for promotion",
    objective: "Make a concrete, evidence-based case and agree next steps.",
    counterpart: {
      name: "Laura",
      role: "Engineering Manager",
      personality: "Supportive but careful; needs evidence she can take to the promotion committee.",
      agenda: "Thinks you're close but wants to see more cross-team impact; will ask for specifics.",
      voice: "f",
    },
    targetSkills: ["persuasion", "confidence", "structure"],
    successCriteria: ["States the ask directly", "Evidence with impact, not effort", "Handles 'not yet' constructively"],
  },
  // ── Disagreements ───────────────────────────────────────────────────
  {
    id: "disagree-senior",
    category: "conflict",
    title: "Disagree with a senior colleague",
    summary: "Challenge a senior engineer's plan in front of the team.",
    setting:
      "Planning meeting. A principal engineer proposes rewriting the mobile app in a new framework. You think it's too risky with the current team size and would rather improve the existing app incrementally.",
    userRole: "Mobile engineer",
    objective: "Disagree respectfully but clearly, with reasons, and propose an alternative.",
    counterpart: {
      name: "Neil",
      role: "Principal Engineer",
      personality: "Confident, persuasive, a little dismissive of caution.",
      agenda: "Excited about the rewrite; can be moved by concrete risk data and a compromise (a pilot).",
      voice: "m",
    },
    opener: "So I think we're all aligned — the rewrite is the way forward. Anyone see a reason not to go ahead?",
    targetSkills: ["confidence", "objections", "persuasion", "structure"],
    successCriteria: ["Disagrees explicitly (not just hints)", "Acknowledges merits", "Gives concrete reasons", "Proposes an alternative"],
  },
  {
    id: "peer-feedback",
    category: "conflict",
    title: "Give a peer difficult feedback",
    summary: "Tell a teammate their late code reviews are hurting the team.",
    setting: "Private chat. Your peer's code reviews often take three to four days, which blocks releases. You've mentioned it jokingly before; now you need to be direct.",
    userRole: "Teammate",
    objective: "Deliver the feedback clearly and kindly, with specific examples, and agree a change.",
    counterpart: {
      name: "Priya",
      role: "Senior Engineer (peer)",
      personality: "Competent, busy, slightly defensive at first.",
      agenda: "Feels overloaded with reviews; would respond well to a solution like a review rotation.",
      voice: "f",
    },
    opener: "Hey, you wanted to chat? What's up?",
    targetSkills: ["clarity", "confidence", "objections"],
    successCriteria: ["Specific behaviour + impact", "No blame language", "Listens to their side", "Agrees a concrete change"],
  },
  {
    id: "blamed-incident",
    category: "conflict",
    title: "You're being blamed for an outage",
    summary: "Respond when another team lead implies your change caused an incident.",
    setting:
      "Post-incident meeting. The ops lead implies your deployment caused yesterday's outage. The timeline shows your deploy happened, but the root cause was an expired certificate managed by ops.",
    userRole: "Engineer whose team deployed",
    objective: "Correct the record calmly with facts, without counter-blaming, and focus on prevention.",
    counterpart: {
      name: "Greg",
      role: "Operations Lead",
      personality: "Defensive, talks fast, frames things to protect his team.",
      agenda: "Knows the certificate may be the cause but hopes it won't come up.",
      voice: "m",
    },
    opener: "Well, the outage started right after your team's deployment, so I think we know where to look.",
    targetSkills: ["objections", "confidence", "clarity"],
    successCriteria: ["Stays calm and factual", "Uses the timeline as evidence", "Doesn't counter-blame", "Moves to prevention"],
  },
  // ── Negotiation ─────────────────────────────────────────────────────
  {
    id: "salary-negotiation",
    category: "negotiation",
    title: "Negotiate your salary offer",
    summary: "Counter a job offer that's 15% below what you want.",
    setting: "You received an offer for a senior engineer role. The base is 15% below your target and below market data you have. The recruiter calls to 'finalise'.",
    userRole: "Candidate",
    objective: "Counter confidently, anchor with data, and get an improved offer without damaging the relationship.",
    counterpart: {
      name: "Rachel",
      role: "Recruiter",
      personality: "Warm, practised, uses urgency and 'this is our standard band'.",
      agenda: "Has room for ~8% more base or a signing bonus; won't volunteer it.",
      voice: "f",
    },
    opener: "Hi! So great to talk again. The team is really excited — so, are we ready to make this official today?",
    targetSkills: ["selling", "confidence", "persuasion"],
    successCriteria: ["States a specific number", "Justifies with value/market data", "Doesn't accept first pushback", "Trades rather than concedes"],
  },
  {
    id: "scope-negotiation",
    category: "negotiation",
    title: "Negotiate scope with a client",
    summary: "The client wants extra features without changing the timeline or budget.",
    setting: "Client call. Midway through a fixed-price project, the client asks for two extra features 'that should be quick'. They'd add ~3 weeks.",
    userRole: "Project lead at the agency",
    objective: "Protect the timeline and budget while keeping the client happy; trade, don't just refuse.",
    counterpart: {
      name: "Tom",
      role: "Client's Head of Digital",
      personality: "Friendly but persistent, uses 'it's just a small change'.",
      agenda: "Really only needs one of the two features for launch.",
      voice: "m",
    },
    opener: "Hey, quick one — we'd love to add the loyalty points screen and the referral flow. Should be pretty quick for you guys, right?",
    targetSkills: ["selling", "objections", "clarity", "confidence"],
    successCriteria: ["Discovers the real priority", "Explains impact clearly", "Offers trade-offs", "Agrees next step"],
  },
  {
    id: "vendor-price",
    category: "negotiation",
    title: "Negotiate a vendor renewal",
    summary: "Get a better price on a software renewal that jumped 40%.",
    setting: "Your monitoring tool's annual renewal is up 40%. You've evaluated a cheaper competitor that covers 80% of your needs.",
    userRole: "Engineering manager who owns the budget",
    objective: "Get the price down or extra value, using your alternative as leverage without bluffing.",
    counterpart: {
      name: "Mark",
      role: "Account Executive at the vendor",
      personality: "Smooth, talks up value, reluctant to discount.",
      agenda: "Can offer ~20% off for a 2-year commitment; has quarterly targets.",
      voice: "m",
    },
    opener: "Thanks for making time. I know the renewal came in a bit higher — that reflects all the new features we shipped this year. How are you feeling about it?",
    targetSkills: ["selling", "confidence", "persuasion"],
    successCriteria: ["States the problem plainly", "Uses the alternative credibly", "Asks for a specific outcome", "Trades commitment for price"],
  },
  // ── Interviews ──────────────────────────────────────────────────────
  {
    id: "tell-me-about-yourself",
    category: "interview",
    title: "Tell me about yourself",
    summary: "The classic opener, followed by probing follow-ups.",
    setting: "First-round interview for a senior role at a product company.",
    userRole: "Candidate",
    objective: "A crisp 60–90 second story: who you are, key achievements, why this role — then handle follow-ups.",
    counterpart: {
      name: "Emily",
      role: "Hiring Manager",
      personality: "Friendly but evaluative; follows up on anything vague.",
      agenda: "Looking for ownership and impact, not a list of technologies.",
      voice: "f",
    },
    opener: "Thanks for joining. To start, tell me a bit about yourself.",
    targetSkills: ["structure", "conciseness", "confidence"],
    successCriteria: ["Present → past → future (or similar) structure", "Impact with numbers", "Under ~90 seconds", "Connects to the role"],
  },
  {
    id: "behavioural-failure",
    category: "interview",
    title: "Tell me about a failure",
    summary: "A behavioural question that tests self-awareness and STAR structure.",
    setting: "Final-round interview with a director.",
    userRole: "Candidate",
    objective: "A real failure, your role in it, what you learned, and how you changed — in STAR form.",
    counterpart: {
      name: "Arjun",
      role: "Director of Engineering",
      personality: "Calm, probing, digs into 'what would you do differently'.",
      agenda: "Tests ownership: will reject answers that blame others or are fake failures.",
      voice: "m",
    },
    opener: "Tell me about a time something you owned went badly wrong.",
    targetSkills: ["structure", "confidence", "clarity"],
    successCriteria: ["Uses STAR", "Takes ownership", "Specific lesson and change", "Concise"],
  },
  {
    id: "why-hire-you",
    category: "interview",
    title: "Why should we hire you?",
    summary: "Sell yourself against other strong candidates.",
    setting: "End of an interview loop. The interviewer is skeptical because you lack one of the listed requirements (experience with their specific cloud platform).",
    userRole: "Candidate",
    objective: "A confident, specific value pitch that addresses the gap head-on.",
    counterpart: {
      name: "Olivia",
      role: "VP of Engineering",
      personality: "Direct, tests confidence, dislikes generic answers.",
      agenda: "Has a strong internal candidate; needs a reason to take a risk.",
      voice: "f",
    },
    opener: "We've seen a lot of good candidates. Honestly, you don't have much experience with our cloud stack. Why should we hire you?",
    targetSkills: ["persuasion", "confidence", "objections"],
    successCriteria: ["Addresses the gap directly", "Specific differentiators", "Evidence", "Confident close"],
  },
  // ── Sales ───────────────────────────────────────────────────────────
  {
    id: "discovery-call",
    category: "sales",
    title: "Run a discovery call",
    summary: "Understand a prospect's problem before pitching your dev-tools product.",
    setting: "First call with a prospect who signed up for a trial of your company's CI/CD product. You know little about their setup.",
    userRole: "Solutions engineer",
    objective: "Uncover their pain, its cost, who decides, and agree a next step — without pitching too early.",
    counterpart: {
      name: "Chris",
      role: "Head of Platform at a mid-size fintech",
      personality: "Guarded, busy, gives short answers until asked good questions.",
      agenda: "Builds take 40 minutes and devs complain constantly; the CFO must approve any tool over $50k.",
      voice: "m",
    },
    opener: "Hi — yeah, I've got about twenty minutes. I signed up for the trial mostly to look around. What did you want to cover?",
    targetSkills: ["selling", "structure", "clarity"],
    successCriteria: ["Asks open discovery questions", "Quantifies the pain", "Identifies decision process", "Secures a next step"],
  },
  {
    id: "price-objection",
    category: "sales",
    title: "“It's too expensive”",
    summary: "Handle a price objection late in a deal.",
    setting: "Final negotiation call. The buyer likes the product but says your price is double a competitor's.",
    userRole: "Account executive",
    objective: "Reframe price as value, understand the real concern, and keep the deal moving without discounting immediately.",
    counterpart: {
      name: "Sophie",
      role: "VP Engineering (buyer)",
      personality: "Pragmatic, negotiates hard, testing whether you'll cave.",
      agenda: "Actually cares most about migration effort; the competitor lacks your support team.",
      voice: "f",
    },
    opener: "Look, we like it. But you're coming in at twice what the other vendor quoted. I can't justify that to my CFO.",
    targetSkills: ["objections", "selling", "persuasion", "confidence"],
    successCriteria: ["Acknowledges without panicking", "Asks what's behind the objection", "Reframes to value/total cost", "No instant discount"],
  },
  {
    id: "product-demo-pitch",
    category: "sales",
    title: "Open a product demo",
    summary: "Open a demo with a compelling, tailored narrative.",
    setting: "Demo call with three people from a logistics company: an engineering manager, a developer and an ops person. They're evaluating tools to reduce deployment failures.",
    userRole: "Sales engineer",
    objective: "Open with their problem, set the agenda, and make them want to see more.",
    counterpart: {
      name: "Fatima",
      role: "Engineering Manager (lead evaluator)",
      personality: "Polite, analytical, interrupts to ask 'how is this different from X?'.",
      agenda: "Wants proof it fits their existing workflow.",
      voice: "f",
    },
    opener: "Hi all. Okay, we're here — show us what you've got.",
    targetSkills: ["selling", "persuasion", "structure", "clarity"],
    successCriteria: ["Starts with their problem", "Sets agenda", "Tailors to each stakeholder", "Handles comparison question"],
  },
  // ── Pitching ideas ──────────────────────────────────────────────────
  {
    id: "pitch-internal-tool",
    category: "pitch",
    title: "Pitch an internal initiative",
    summary: "Pitch an AI code-review assistant to the leadership team.",
    setting: "Monthly leadership meeting; you have five minutes. Your idea: an AI-assisted code review bot you prototyped that cuts review time.",
    userRole: "Engineer with a prototype",
    objective: "Hook them, show value with evidence, handle questions, and ask for a pilot.",
    counterpart: {
      name: "Vikram",
      role: "VP of Engineering chairing the meeting",
      personality: "Interested in innovation but has seen many shiny ideas fail.",
      agenda: "Concerned about security of code sent to AI tools and team adoption.",
      voice: "m",
    },
    opener: "Next up — you asked for a few minutes to pitch something. Floor's yours.",
    targetSkills: ["persuasion", "structure", "objections", "confidence"],
    successCriteria: ["Hook in the first sentence", "Problem → solution → evidence", "Handles security concern", "Specific ask"],
  },
  {
    id: "elevator-pitch",
    category: "pitch",
    title: "Elevator pitch to an investor",
    summary: "Pitch a startup idea in 60 seconds to someone who can fund it.",
    setting: "A tech meetup. You end up next to an angel investor at the coffee counter. You've been building a side project: a tool that turns meeting recordings into Jira tickets.",
    userRole: "Founder of a side project",
    objective: "Get them interested enough to ask for a follow-up.",
    counterpart: {
      name: "Nadia",
      role: "Angel investor",
      personality: "Curious, blunt, has heard a thousand pitches, asks 'who else does this?'.",
      agenda: "Invests only in founders who know their customer; bored by features.",
      voice: "f",
    },
    opener: "So what are you working on these days?",
    targetSkills: ["persuasion", "conciseness", "confidence", "selling"],
    successCriteria: ["Clear one-line description", "Customer and pain", "Traction or insight", "Asks for next step"],
  },
  // ── Casual ──────────────────────────────────────────────────────────
  {
    id: "networking",
    category: "casual",
    title: "Networking at a conference",
    summary: "Start and sustain a conversation with a stranger.",
    setting: "Evening reception at a developer conference. You approach someone standing alone near the snacks.",
    userRole: "Attendee",
    objective: "Open naturally, find common ground, keep it flowing with good questions, and exit gracefully.",
    counterpart: {
      name: "Ben",
      role: "Developer advocate at a cloud company",
      personality: "Friendly, a bit tired, opens up when asked interesting questions.",
      agenda: "Looking for speakers for a meetup he runs.",
      voice: "m",
    },
    targetSkills: ["fluency", "confidence", "vocabulary"],
    successCriteria: ["Natural opener", "Asks follow-up questions", "Shares about self briefly", "Graceful close"],
  },
  {
    id: "client-small-talk",
    category: "casual",
    title: "Small talk before a client meeting",
    summary: "Build rapport in the five minutes before the agenda starts.",
    setting: "Video call with a client you've emailed but never met. Others haven't joined yet; it's just you two.",
    userRole: "Engineer on the vendor side",
    objective: "Build genuine rapport; keep it light but not awkward.",
    counterpart: {
      name: "Hannah",
      role: "Client project manager",
      personality: "Warm, chatty about travel and weekends.",
      agenda: "Wants to know if your team is easy to work with.",
      voice: "f",
    },
    opener: "Hi! Looks like we're the first ones here. How's your week going?",
    targetSkills: ["fluency", "vocabulary", "confidence"],
    successCriteria: ["Answers beyond one word", "Asks questions back", "Natural transitions"],
  },
  // ── High pressure ───────────────────────────────────────────────────
  {
    id: "angry-client-incident",
    category: "pressure",
    title: "Angry client after an outage",
    summary: "Face a furious client whose checkout was down for three hours.",
    setting: "Emergency call. Your system caused a 3-hour checkout outage during the client's biggest sale. You know the cause (a bad config push) and the fix is in place.",
    userRole: "Engineering lead responsible for the service",
    objective: "Stay composed, take responsibility, explain clearly, and rebuild trust with concrete commitments.",
    counterpart: {
      name: "Robert",
      role: "Client's COO",
      personality: "Furious, interrupts, demands accountability and compensation.",
      agenda: "Needs something to tell his CEO: cause, fix, and guarantees it won't happen again.",
      voice: "m",
    },
    opener: "Three hours. Three hours during our biggest sale of the year. Someone needs to explain to me how this happened.",
    targetSkills: ["objections", "confidence", "clarity", "structure"],
    successCriteria: ["Acknowledges impact first", "Owns it without grovelling", "Clear cause & fix", "Concrete prevention commitments"],
  },
  {
    id: "surprise-question-ceo",
    category: "pressure",
    title: "Put on the spot at all-hands",
    summary: "The CEO asks you an unexpected question in front of 200 people.",
    setting: "Company all-hands. The CEO calls on you by name to explain why the new mobile release was delayed. You weren't told you'd be asked.",
    userRole: "Mobile team lead",
    objective: "Answer composedly and concisely, without over-explaining or blaming.",
    counterpart: {
      name: "Sarah",
      role: "CEO",
      personality: "Friendly in tone but expects a crisp answer; may ask one follow-up.",
      agenda: "Wants the company reassured that it's under control.",
      voice: "f",
    },
    opener: "Actually, I see our mobile lead is here — can you give everyone a quick update on why the release slipped?",
    targetSkills: ["fluency", "conciseness", "confidence", "structure"],
    successCriteria: ["Starts quickly", "Answer in first sentence", "Under 45 seconds", "Reassuring close"],
  },
  {
    id: "hostile-qa",
    category: "pressure",
    title: "Hostile Q&A after your talk",
    summary: "An audience member attacks your conclusions.",
    setting: "You just gave an internal tech talk on why the company should adopt TypeScript everywhere. During Q&A, a veteran engineer challenges you aggressively.",
    userRole: "Speaker",
    objective: "Stay composed, find the valid point, answer it, and hold your position where right.",
    counterpart: {
      name: "Frank",
      role: "Veteran backend engineer",
      personality: "Combative, loves to poke holes, respects people who don't flinch.",
      agenda: "Concerned about migration cost and build-time complexity; secretly thinks types are useful.",
      voice: "m",
    },
    opener: "With respect, this sounds like hype. We've shipped fine without types for eight years. Where's the actual evidence this is worth the migration cost?",
    targetSkills: ["objections", "confidence", "explaining"],
    successCriteria: ["No defensiveness", "Acknowledges the valid point", "Evidence-based answer", "Stays on message"],
  },
];

export const scenarioById = Object.fromEntries(SCENARIOS.map((s) => [s.id, s])) as Record<string, Scenario>;

// ── Drills: single-response reps that attack the thought→speech gap directly ──
export const DRILL_TYPES = [
  { id: "impromptu", label: "Impromptu speaking", blurb: "A random topic. Speak for a minute with almost no prep.", framework: "PREP", skills: ["fluency", "structure", "confidence"] },
  { id: "explain", label: "Explain it simply", blurb: "Explain a concept to a specific audience.", framework: "ELI", skills: ["explaining", "clarity", "structure"] },
  { id: "opinion", label: "Take a stance", blurb: "Give an opinion and defend it.", framework: "PREP", skills: ["structure", "confidence", "persuasion"] },
  { id: "answer", label: "Answer the tough question", blurb: "An interview or executive question, answered on the spot.", framework: "STAR", skills: ["structure", "conciseness", "confidence"] },
  { id: "objection", label: "Handle the objection", blurb: "Respond to a pointed objection.", framework: "ACRC", skills: ["objections", "confidence", "persuasion"] },
  { id: "pitch", label: "30-second pitch", blurb: "Pitch an idea, product or yourself.", framework: "PSB", skills: ["persuasion", "conciseness", "selling"] },
  { id: "summarize", label: "The crisp update", blurb: "Turn a messy situation into a clean status update.", framework: "WSN", skills: ["conciseness", "structure", "clarity"] },
  { id: "phrases", label: "Use your phrasebook", blurb: "Answer a prompt while naturally using expressions you saved.", framework: "PREP", skills: ["vocabulary", "fluency", "sentences"] },
] as const satisfies ReadonlyArray<{ id: string; label: string; blurb: string; framework: FrameworkId; skills: SkillId[] }>;
export type DrillType = (typeof DRILL_TYPES)[number]["id"];
export const drillById = Object.fromEntries(DRILL_TYPES.map((d) => [d.id, d])) as Record<DrillType, (typeof DRILL_TYPES)[number]>;

/** Prep/speak time by level: harder levels give less thinking time and a tighter limit. */
export const DRILL_TIMING: Record<Level, { prepSeconds: number; speakSeconds: number; followUps: number }> = {
  1: { prepSeconds: 30, speakSeconds: 90, followUps: 0 },
  2: { prepSeconds: 20, speakSeconds: 90, followUps: 0 },
  3: { prepSeconds: 10, speakSeconds: 75, followUps: 1 },
  4: { prepSeconds: 5, speakSeconds: 60, followUps: 1 },
  5: { prepSeconds: 0, speakSeconds: 45, followUps: 2 },
};

/** Offline fallback prompts so drills work even if generation fails. */
export const DRILL_BANK: Record<DrillType, { prompt: string; audience: string }[]> = {
  impromptu: [
    { prompt: "What's one habit that made you better at your job? Tell me about it.", audience: "A colleague over coffee" },
    { prompt: "Should everyone learn to code? Give me your take.", audience: "A curious friend" },
    { prompt: "Describe the best manager you've had and what made them good.", audience: "A new colleague" },
    { prompt: "Is remote work better than working from an office? Why?", audience: "Your team" },
  ],
  explain: [
    { prompt: "Explain what an API is.", audience: "A non-technical sales colleague" },
    { prompt: "Explain why we write automated tests.", audience: "A product manager who thinks tests slow the team down" },
    { prompt: "Explain what caching is and why it makes apps faster.", audience: "Your CEO" },
    { prompt: "Explain what 'technical debt' means.", audience: "A new finance director" },
  ],
  opinion: [
    { prompt: "Should teams ship fast and fix later, or ship slowly and get it right? Take a side.", audience: "Your engineering manager" },
    { prompt: "Are code reviews worth the time they take? Convince me either way.", audience: "A skeptical CTO" },
    { prompt: "Should AI tools be allowed for writing production code? Take a stance.", audience: "Your team" },
  ],
  answer: [
    { prompt: "Tell me about a time you disagreed with your manager. What happened?", audience: "A hiring manager" },
    { prompt: "What's the most complex technical problem you've solved?", audience: "An interview panel" },
    { prompt: "Where do you see yourself in three years?", audience: "A director interviewing you" },
  ],
  objection: [
    { prompt: "Your proposal sounds good, but we simply don't have the budget this quarter.", audience: "A cautious CFO" },
    { prompt: "We tried something like this two years ago and it failed. Why would it work now?", audience: "A senior stakeholder" },
    { prompt: "I don't think your team has the experience to pull this off.", audience: "A skeptical VP" },
  ],
  pitch: [
    { prompt: "Pitch me the product or project you're working on right now.", audience: "A potential investor" },
    { prompt: "Pitch yourself for a lead role on a new high-profile project.", audience: "Your director" },
    { prompt: "Pitch an idea that would save your team five hours a week.", audience: "Your manager" },
  ],
  summarize: [
    {
      prompt:
        "Here's the situation: the release is ready, but QA found two bugs — one minor UI glitch and one that affects 3% of Android users on login. The fix for the login bug needs two days. Marketing has a launch email scheduled for tomorrow. Give me the update and your recommendation.",
      audience: "Your VP, who has two minutes",
    },
    {
      prompt:
        "The migration to the new database is 70% done. We found performance issues on reporting queries, the vendor support is slow, and one engineer is out sick. We might still hit the end-of-month deadline. Give the stakeholders a status update.",
      audience: "Project stakeholders",
    },
  ],
  phrases: [{ prompt: "Tell me about a decision you made recently at work and why.", audience: "A colleague" }],
};
