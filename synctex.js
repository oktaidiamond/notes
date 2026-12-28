const SP_PER_BP = 65781.76;

export function parseSynctex(text) {
  let unit = 1;
  let offsetX = 0;
  let offsetY = 0;
  let mainTag = null;
  let page = 0;
  let lastV = 0;
  const pages = new Map();
  const stack = [];
  const record = /^([\[(vhxkg$])(\d+),(\d+)(?:,-?\d+)?:(-?\d+),(=|-?\d+)(?::(-?\d+)(?:,(-?\d+),(-?\d+))?)?/;
  for (const line of text.split("\n")) {
    const first = line[0];
    if (first === "{") {
      page = Number(line.slice(1));
      pages.set(page, { boxes: [], points: [] });
      stack.length = 0;
      continue;
    }
    if (first === ")" || first === "]") {
      stack.pop();
      continue;
    }
    const match = record.exec(line);
    if (!match) {
      if (line.startsWith("Input:")) {
        const [, tag, path] = line.split(":");
        if (path.endsWith("main.tex")) mainTag = Number(tag);
      } else if (line.startsWith("Unit:")) unit = Number(line.slice(5));
      else if (line.startsWith("X Offset:")) offsetX = Number(line.slice(9));
      else if (line.startsWith("Y Offset:")) offsetY = Number(line.slice(9));
      continue;
    }
    const [, type, tag, number, h, v, width, height, depth] = match;
    if (v !== "=") lastV = Number(v);
    const toBp = value => value * unit / SP_PER_BP;
    const item = {
      tag: Number(tag),
      line: Number(number),
      x: toBp(Number(h) + offsetX),
      y: toBp(lastV + offsetY),
      width: toBp(Number(width || 0)),
      height: toBp(Number(height || 0)),
      depth: toBp(Number(depth || 0))
    };
    const current = pages.get(page);
    if (!current) continue;
    const parent = stack[stack.length - 1];
    if (type === "[" || type === "(") {
      const box = { ...item, horizontal: type === "(", points: [] };
      if (box.horizontal) current.boxes.push(box);
      stack.push(box);
    } else if (parent && parent.horizontal) {
      const point = { ...item, box: parent };
      parent.points.push(point);
      current.points.push(point);
    }
  }
  return { pages, mainTag };
}

const rectOf = box => ({
  left: Math.min(box.x, box.x + box.width),
  top: box.y - box.height,
  width: Math.abs(box.width),
  height: box.height + box.depth
});

export function locateLine(data, line) {
  const byLine = new Map();
  for (const [number, page] of data.pages) {
    const footer = page.boxes.reduce((lowest, box) => Math.max(lowest, box.y), 0);
    for (const point of page.points) {
      const { width, height } = rectOf(point.box);
      if (point.tag !== data.mainTag || point.box.y > footer - 1 || !width || !height || height >= 200) continue;
      if (!byLine.has(point.line)) byLine.set(point.line, []);
      byLine.get(point.line).push({ page: number, box: point.box });
    }
  }
  if (!byLine.size) return null;
  const lines = [...byLine.keys()].sort((a, b) => a - b);
  const found = byLine.get(lines.find(candidate => candidate >= line) ?? lines[lines.length - 1]);
  const page = found[0].page;
  const boxes = new Set(found.filter(entry => entry.page === page).map(entry => entry.box));
  return { page, rects: [...boxes].map(rectOf) };
}

export function locatePoint(data, number, x, y) {
  const page = data.pages.get(number);
  if (!page) return null;
  let best = null;
  let bestScore = Infinity;
  for (const box of page.boxes) {
    if (!box.points.some(point => point.tag === data.mainTag)) continue;
    const rect = rectOf(box);
    const dx = Math.max(rect.left - x, 0, x - rect.left - rect.width);
    const dy = Math.max(rect.top - y, 0, y - rect.top - rect.height);
    const score = Math.hypot(dx, dy * 3) * 1e6 + rect.width * Math.max(rect.height, 1);
    if (score < bestScore) {
      best = box;
      bestScore = score;
    }
  }
  if (!best) return null;
  const own = best.points.filter(point => point.tag === data.mainTag);
  const before = own.filter(point => point.x <= x + 1);
  const chosen = before.length
    ? before.reduce((a, b) => (b.x >= a.x ? b : a))
    : own.reduce((a, b) => (b.x < a.x ? b : a));
  return chosen.line;
}
