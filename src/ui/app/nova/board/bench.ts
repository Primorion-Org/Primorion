/** What the parts of the board share: the flow, what is chosen and what can be done. It is made again at each drawing of the screen by `workflows.tsx`. */
import type { Agent, State, WorkflowProblem } from "../../api.ts";
import type { EdgeCondition, Workflow, WorkflowNode } from "../../../../workflows/definition.ts";
import type { Point } from "../lines.ts";
import type { Change } from "./draft.ts";
import type { Asking, Line, Thing } from "./model.ts";
import type { Hand } from "./route.ts";

export type Pane = "" | "flow" | "problems";
export type Bench = Readonly<{
  state: State; /** Empty while it was never saved. */ flowId: string; draft: Workflow; /** What is drawn. */ nodes: readonly WorkflowNode[]; lines: readonly Line[];
  change: (to: Change, key?: string) => void; problems: readonly WorkflowProblem[] | null;
  sel: ReadonlySet<string>; /** The only one chosen. */ one: WorkflowNode | undefined; line: Line | undefined;
  /** Chooses a step. `open`: the panel too, even if the person had closed it. */ pick: (id: string, how?: "only" | "more" | "open") => void; pickLine: (key: string, open?: boolean) => void; clear: () => void;
  /** `last`: with a button that takes back the last change. */ say: (text: string, last?: boolean) => void;
  agentOf: (n: WorkflowNode) => Agent | undefined; titleOf: (skill: string) => string; skillsOf: (n: WorkflowNode) => readonly Readonly<{ id: string; here: boolean }>[]; says: (n: WorkflowNode) => string;
  bring: (thing: Thing, at?: Point, line?: string) => void; giveSkill: (skill: string, n: WorkflowNode | undefined) => void;
  /** `stay`: the step goes on open. */ link: (from: string, on: EdgeCondition, to: string, stay?: boolean) => void; cut: (key: string) => void; remove: (ids: ReadonlySet<string>) => void;
  /** A line from one step to another, asking when there is more than one answer. */ wire: (from: string, to: string, ask: Asking) => void; ask: (ask: Asking) => void;
  /** A new step that comes after another. */ follow: (from: string, on: EdgeCondition, thing: Thing, at: Point) => void; /** The end of a line goes to another step. */ move: (key: string, change: Readonly<{ from?: string; to?: string }>) => void;
  /** The same line, for another answer of the step. */ when: (key: string, on: EdgeCondition) => void;
  /** How many times a line may go back, and where it goes when they are over. */ limit: (key: string, change: Readonly<{ times?: number; then?: string }> | "own") => void;
  /** `at`: where the corner goes. Without it, near where it was. */ copy: (ids: ReadonlySet<string>) => void; paste: (at?: Point) => void; repeat: (ids: ReadonlySet<string>) => void; canPaste: boolean; pickAll: (ids: ReadonlySet<string>) => void;
  /** The line goes the other way. */ turn: (key: string) => void;
  /** Brings it into the window, when it is out of it. */ reveal: (n: WorkflowNode) => void;
  /** How far apart are the places where a step stays. */ grid: number;
  setNode: (id: string, patch: Partial<WorkflowNode>, key?: string) => void;
  /** What the person arranged in each line. */ hands: ReadonlyMap<string, Hand>; /** `null`: the line goes by itself again. `said`: what the foot of the board says. `key`: several in a row are one change. */ setHand: (key: string, hand: Hand | null, said?: string, undoKey?: string) => void;
}>;
