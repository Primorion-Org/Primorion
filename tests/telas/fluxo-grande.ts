/** 30 steps and 45 lines: six columns of five, each one to the next, and what does not pass goes back or stops. */
export function largeFlow() {
  const kinds = ["agent", "agent", "gate", "agent", "review", "approval"] as const, nodes = Array.from({ length: 30 }, (_, i) => { const kind = i === 29 ? "finish" : i === 28 ? "pause" : kinds[i % 6]!; return { id: `e-${i + 1}`, name: `Etapa ${i + 1}`, kind, description: "", agentId: kind === "agent" ? "engenharia" : kind === "gate" ? "qualidade" : kind === "review" ? "revisao" : null, timeoutS: 1800, retries: 0, x: (i % 6) * 300, y: Math.floor(i / 6) * 200 }; });
  const edges: { from: string; to: string; on: string }[] = []; for (let i = 0; i < 28; i++) edges.push({ from: `e-${i + 1}`, to: i === 27 ? "e-30" : `e-${i + 2}`, on: "success" });
  for (let i = 1; edges.length < 45 && i < 28; i++) if (nodes[i]!.kind !== "agent" || i % 2) edges.push({ from: `e-${i + 1}`, to: i % 3 === 0 ? "e-29" : `e-${Math.max(1, i - 4)}`, on: "failure" });
  return { name: "Fluxo grande", description: "", start: "e-1", nodes, edges };
}
