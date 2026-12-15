// Distances between notes, counted in links. edges: [{ a, b }]
export function neighbours(edges) {
  const map = new Map(), add = (a, b) => { if (!map.has(a)) map.set(a, []); map.get(a).push(b); };
  for (const { a, b } of edges) { add(a, b); add(b, a); }
  return map;
}

// Map(id, links away) for everything within `depth` links of one note, the note itself included.
export function around(edges, id, depth = 2, next = neighbours(edges)) {
  const found = new Map([[id, 0]]);
  let front = [id];
  for (let d = 1; d <= depth && front.length; d++) {
    const ahead = [];
    for (const a of front) for (const b of next.get(a) || []) if (!found.has(b)) { found.set(b, d); ahead.push(b); }
    front = ahead;
  }
  return found;
}
