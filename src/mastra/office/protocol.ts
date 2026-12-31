/**
 * What the office server and the 3D office agree on. Types and constants only, with no
 * imports, so the browser can use this file without pulling in Mastra.
 */

export const ROLES = ['product', 'ux', 'testing', 'coder', 'reviewer', 'docs'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_NAMES: Record<Role, string> = {
  product: 'Product',
  ux: 'UX designer',
  testing: 'Tester',
  coder: 'Coder',
  reviewer: 'Reviewer',
  docs: 'Docs',
};

/**
 * idle: on a break in the shared room. ready: at the desk, waiting for its turn.
 * working: doing a step now. waiting: needs a decision from you. blocked: its step failed.
 */
export type AgentStatus = 'idle' | 'ready' | 'working' | 'waiting' | 'blocked';

export interface AgentState {
  role: Role;
  status: AgentStatus;
  activity: string;
  /** Set while no workflow step uses this agent yet, for example "Joins in M2". */
  joins?: string;
}

export type StageStatus = 'pending' | 'active' | 'waiting' | 'done' | 'failed' | 'skipped';

export interface StageState {
  id: string;
  label: string;
  role: Role;
  status: StageStatus;
}

export type RunStatus = 'running' | 'waiting' | 'done' | 'rejected' | 'failed';

export interface RunState {
  id: string;
  request: string;
  status: RunStatus;
  stages: StageState[];
}

export interface AppState {
  id: string;
  name: string;
  agents: AgentState[];
  run?: RunState;
}

export interface SpecCard {
  runId: string;
  title: string;
  criteria: string[];
  /** Missing until you decide. */
  decision?: 'approve' | 'reject' | 'edit';
}

export interface ChatMessage {
  id: string;
  at: number;
  app: string;
  from: 'you' | 'office' | Role;
  /** Who you addressed. Missing means the whole team. */
  to?: Role;
  text: string;
  spec?: SpecCard;
}

export interface OfficeSnapshot {
  apps: AppState[];
  messages: ChatMessage[];
}

export interface ChatRequest {
  app: string;
  to?: Role;
  text: string;
}

export interface DecisionRequest {
  app: string;
  runId: string;
  /** `edit` needs notes that say what to change. */
  decision: 'approve' | 'reject' | 'edit';
  notes?: string;
}
