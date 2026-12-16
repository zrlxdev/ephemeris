// What differs between two texts, line by line: [{ sign, text }], where sign is ' ', '-' (only in the first) or '+' (only in the second).
const MOST = 4e6;

export function changes(before, after) {
  const a = before.split('\n'), b = after.split('\n');
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const same = list => list.map(text => ({ sign: ' ', text })), x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail), middle = [];
  if (x.length * y.length > MOST) {
    // Two long texts with little in common: comparing every line would take too long.
    middle.push(...x.map(text => ({ sign: '-', text })), ...y.map(text => ({ sign: '+', text })));
  } else {
    // best[i][j]: how many lines the rests of both texts share, from x[i] and y[j] on.
    const wide = y.length + 1, best = new Uint32Array((x.length + 1) * wide);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) best[i * wide + j] = x[i] === y[j] ? best[(i + 1) * wide + j + 1] + 1 : Math.max(best[(i + 1) * wide + j], best[i * wide + j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { middle.push({ sign: ' ', text: x[i] }); i++; j++; }
      else if (j >= y.length || (i < x.length && best[(i + 1) * wide + j] >= best[i * wide + j + 1])) middle.push({ sign: '-', text: x[i++] });
      else middle.push({ sign: '+', text: y[j++] });
    }
  }
  return [...same(a.slice(0, head)), ...middle, ...same(a.slice(a.length - tail))];
}

// Long stretches without a change become one line that says how long they are: { skipped }.
export function folded(rows, around = 2) {
  const near = new Uint8Array(rows.length), out = [];
  rows.forEach((r, i) => { if (r.sign !== ' ') near.fill(1, Math.max(0, i - around), i + around + 1); });
  for (let i = 0; i < rows.length; i++) {
    if (near[i]) { out.push(rows[i]); continue; }
    let end = i;
    while (end < rows.length && !near[end]) end++;
    if (end - i < 3) out.push(...rows.slice(i, end)); else out.push({ skipped: end - i });
    i = end - 1;
  }
  return out;
}
