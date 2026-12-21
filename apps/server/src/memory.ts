import {
  type State,
  type Task,
  type Channel,
  type Entry,
  allowed,
} from "@croft/shared";
export type Document = {
  channel: Channel;
  id?: string;
  request: string;
  answer: string;
};
export type Embedding = [string, number][];
const indexes = new WeakMap<
  State,
  Array<{ doc: Document; embedding: Embedding }>
>();
export function documentFor(event: Entry): Document | undefined {
  const t = event.task;
  if (t?.operation) return;
  if (event.kind === "memory" && event.channel)
    return {
      channel: event.channel,
      request: "Saved note",
      answer: event.text,
    };
  if (event.kind === "message" && t?.status === "Done" && t.result)
    return { channel: t.channel, request: t.title, answer: t.result, id: t.id };
}
// Sparse, unit-length term vectors stay local, including for subscription models.
export function vector(text: string): Embedding {
  const freq = new Map<string, number>();
  for (const term of text
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]{2,}/gu) ?? [])
    freq.set(term, (freq.get(term) ?? 0) + 1);
  const norm = Math.hypot(...freq.values()) || 1;
  return Array.from(freq, ([word, count]) => [word, count / norm]);
}
export function index(state: State, doc: Document, embedding: Embedding) {
  let items = indexes.get(state);
  if (!items) {
    items = [];
    indexes.set(state, items);
  }
  items.push({ doc, embedding });
}
export function recall(state: State, task: Task, search?: string) {
  const query = new Map(
    vector(search ?? task.title + " " + (task.brief ?? "")),
  );
  const shared = allowed(state.config.roles[task.owner], "archive");
  return (indexes.get(state) ?? [])
    .filter(
      ({ doc }) =>
        doc.id !== task.id &&
        (doc.channel === "town"
          ? shared
          : !search &&
            doc.channel === task.owner &&
            doc.channel === task.channel),
    )
    .map(({ doc, embedding }) => {
      const score = embedding.reduce(
        (v, [word, n]) => v + n * (query.get(word) ?? 0),
        0,
      );
      return {
        score,
        request: doc.request.slice(0, 260),
        answer: doc.answer.slice(0, 540),
      };
    })
    .filter((item) => item.score > 0.14)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
