export const agents = ["mayor", "coder"] as const;
export type PlazaAgent = (typeof agents)[number];
export const tools = [
  "delegate",
  "write_file",
  "archive",
  "read_file",
  "save_note",
  "escalate",
] as const;
export type Capability = (typeof tools)[number];
export type Role = {
  title: string;
  goal: string;
  methods: string;
  persona: string;
  limits: string;
  house: string;
  accessory?: "none" | "glasses" | "bow" | "hat";
  access?: "advice" | "read" | "coordinate" | "write";
  animal: "fox" | "rabbit" | "bear";
  color: string;
  tools: Capability[];
};
export const accessLevels = ["advice", "read", "coordinate", "write"] as const;
export const toolLevels = {
  archive: "read",
  read_file: "read",
  delegate: "coordinate",
  write_file: "write",
  save_note: "write",
  escalate: "coordinate",
} as const;
export function allowed(role: Role, tool: Capability) {
  return (
    role.tools.includes(tool) &&
    accessLevels.indexOf(role.access ?? "write") >=
      accessLevels.indexOf(toolLevels[tool])
  );
}
function role(
  title: string,
  house: string,
  goal: string,
  methods: string,
  limits: string,
  color: string,
  animal: Role["animal"] = "fox",
  tools: Capability[] = ["delegate", "archive"],
): Role {
  return {
    title,
    house,
    goal,
    methods,
    limits,
    animal,
    color,
    tools,
    persona: "Friendly, concise and practical.",
  };
}
export const roles = {
  mayor: role(
    "Mayor",
    "Town Hall",
    "Turn user requests into finished outcomes.",
    "Break down work, assign a specialist, prioritize, resolve conflicts and review results.",
    "No file writes, payments or deployments.",
    "#45876a",
  ),
  coder: role(
    "Primary Coder",
    "Code Workshop",
    "Build working features.",
    "Plan the implementation, write a complete source file and suggest tests.",
    "One new file. No execution, merging or publishing.",
    "#3996ae",
    "rabbit",
    ["write_file", "archive"],
  ),
  banker: role(
    "Banker",
    "Bank",
    "Protect the town budget.",
    "Analyze balances and allowances and propose spending plans.",
    "Advisory only. No money movement.",
    "#c49132",
    "bear",
  ),
  postmaster: role(
    "Task Killer",
    "Post Office",
    "Keep stuck work moving.",
    "Check for a legitimate workaround, otherwise explain the exact human action needed.",
    "Never bypass CAPTCHA, 2FA or identity checks.",
    "#aa5036",
    "rabbit",
    ["escalate", "archive"],
  ),
  secondary: role(
    "Secondary Coder",
    "Pair Workshop",
    "Help with small features, refactors and docs.",
    "Prepare a single focused source file or document.",
    "One new file. No execution, merging or publishing.",
    "#36769d",
    "rabbit",
    ["write_file", "archive"],
  ),
  debugger: role(
    "Debugger",
    "Debug Lab",
    "Find and verify defects.",
    "Review supplied code, propose reproduction steps and regression tests.",
    "Do not ship features.",
    "#5c5185",
    "fox",
    ["delegate", "archive", "read_file"],
  ),
  social: role(
    "Social Media Manager",
    "Studio",
    "Draft communications for the user.",
    "Plan a content calendar, draft posts and analyze supplied metrics.",
    "Drafts only. Respect user topics, tone and frequency.",
    "#bb5574",
    "rabbit",
  ),
  researcher: role(
    "Researcher",
    "Library",
    "Find accurate information.",
    "Analyze supplied sources, cite them and flag gaps.",
    "No browsing or fabricated citations.",
    "#577b43",
    "bear",
  ),
  archivist: role(
    "Archivist",
    "Town Archive",
    "Keep town knowledge useful.",
    "Consolidate supplied facts, deduplicate notes and summarize decisions.",
    "Preserve original records.",
    "#91664b",
    "rabbit",
    ["delegate", "archive", "save_note"],
  ),
  auditor: role(
    "Security Auditor",
    "Sheriff’s Office",
    "Identify safety risks.",
    "Review permissions, spending proposals and suspicious instructions.",
    "No secrets, spending or deployments.",
    "#506790",
  ),
  designer: role(
    "Designer",
    "Atelier",
    "Make interfaces clear and appealing.",
    "Draft design specifications, review layouts and check accessibility.",
    "Design advice only.",
    "#c76643",
    "rabbit",
  ),
  qa: role(
    "QA Tester",
    "Test Lab",
    "Verify user-facing behavior.",
    "Prepare end-to-end test cases and release checklists.",
    "Never claim to have run tests without evidence.",
    "#508175",
    "fox",
    ["delegate", "archive", "read_file"],
  ),
  devops: role(
    "DevOps",
    "Builder’s Yard",
    "Plan reliable releases.",
    "Design CI, builds and recovery plans for configured targets.",
    "Planning only. No production deployment.",
    "#995631",
    "rabbit",
  ),
};
export type Agent = keyof typeof roles | `custom-${string}`;
export function roster(map: Record<Agent, Role>) {
  return Object.keys(map) as Agent[];
}
export const defaultIds = roster(roles);
