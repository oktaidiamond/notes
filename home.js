const NS = "http://www.w3.org/2000/svg";
function add(parent, tag, attributes) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.appendChild(node);
  return node;
}
function stroke(svg, d, delay, extra = "") {
  add(svg, "path", { d, class: `draw ${extra}`, pathLength: 1, style: `--delay:${delay}s` });
}
function dot(svg, x, y, delay, radius = 4, extra = "") {
  add(svg, "circle", { cx: x, cy: y, r: radius, class: `pop ${extra}`, style: `--delay:${delay}s` });
}
const line = points => "M" + points.map(p => p.map(v => v.toFixed(1)).join(" ")).join("L");
const figures = {
  math55(svg) {
    const ring = (radius, turn) => Array.from({ length: 5 }, (_, i) => {
      const angle = -Math.PI / 2 + (i + turn) * 2 * Math.PI / 5;
      return [100 + radius * Math.cos(angle), 69 + radius * Math.sin(angle)];
    });
    const outer = ring(56, 0);
    const inner = ring(28, 0);
    outer.forEach((p, i) => stroke(svg, line([p, outer[(i + 1) % 5]]), i * 0.08));
    outer.forEach((p, i) => stroke(svg, line([p, inner[i]]), 0.4 + i * 0.05));
    inner.forEach((p, i) => stroke(svg, line([p, inner[(i + 2) % 5]]), 0.65 + i * 0.08, "gold"));
    [...outer, ...inner].forEach(([x, y], i) => dot(svg, x, y, 0.1 + i * 0.07));
  },
  cs61a(svg) {
    const build = (n, x, y, spread, depth) => {
      if (n > 1) {
        [[n - 1, x - spread], [n - 2, x + spread]].forEach(([m, childX], i) => {
          stroke(svg, line([[x, y], [childX, y + 30]]), depth * 0.22 + i * 0.08);
          build(m, childX, y + 30, spread * 0.52, depth + 1);
        });
      }
      dot(svg, x, y, depth * 0.22, 4.5, n > 1 ? "" : "gold");
    };
    build(4, 100, 18, 48, 0);
  },
  math54(svg) {
    const map = (u, v) => [100 + 22 * u + 11 * v, 65 - 18 * v];
    for (let k = -2; k <= 2; k++) {
      stroke(svg, line([map(k, -2.6), map(k, 2.6)]), (k + 2) * 0.07, "faint");
      stroke(svg, line([map(-2.6, k), map(2.6, k)]), 0.2 + (k + 2) * 0.07, "faint");
    }
    [[2, 1, ""], [-1, 2, "gold"]].forEach(([u, v, color], i) => {
      const tip = map(u, v);
      const angle = Math.atan2(tip[1] - 65, tip[0] - 100);
      const barb = turn => [tip[0] - 10 * Math.cos(angle + turn), tip[1] - 10 * Math.sin(angle + turn)];
      stroke(svg, line([[100, 65], tip]), 0.7 + i * 0.2, `bold ${color}`);
      stroke(svg, line([barb(0.45), tip, barb(-0.45)]), 1.15 + i * 0.2, `bold ${color}`);
    });
  },
  math53(svg) {
    const map = (x, y) => [100 + 46 * (x - y) * 0.9, 68 + 22 * (x + y) - 30 * (x * x - y * y)];
    const steps = Array.from({ length: 21 }, (_, i) => -1 + i / 10);
    for (let i = 0; i <= 8; i++) {
      const fixed = -1 + i / 4;
      stroke(svg, line(steps.map(t => map(t, fixed))), i * 0.07);
      stroke(svg, line(steps.map(t => map(fixed, t))), 0.35 + i * 0.07, "gold");
    }
  },
  math52(svg) {
    const f = x => 62 - 30 * Math.sin((x - 20) / 38) - (x - 20) * 0.12;
    for (let i = 0; i < 10; i++) {
      const x = 22 + i * 16;
      add(svg, "rect", { x, y: f(x + 8), width: 14, height: 110 - f(x + 8), class: "rise", style: `--delay:${i * 0.06}s` });
    }
    stroke(svg, "M14 110H190M22 120V12", 0, "faint");
    stroke(svg, line(Array.from({ length: 81 }, (_, i) => [20 + i * 2.1, f(20 + i * 2.1)])), 0.55, "bold gold");
  }
};
for (const row of document.querySelectorAll("[data-course]")) {
  const svg = row.querySelector(".plate");
  figures[row.dataset.course](svg);
  const replay = () => svg.getAnimations({ subtree: true }).forEach(animation => { animation.cancel(); animation.play(); });
  row.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") replay(); });
  row.addEventListener("focusin", event => { if (event.target.matches(":focus-visible")) replay(); });
}
const field = document.getElementById("field");
function drawField() {
  const { width, height } = field.getBoundingClientRect();
  field.replaceChildren();
  field.setAttribute("viewBox", `0 0 ${width} ${height}`);
  for (let x = 24; x < width; x += 44) {
    for (let y = 24; y < height; y += 44) {
      const angle = Math.atan2(Math.sin(x / 140) - (y - height / 2) / 120, 1) * 180 / Math.PI;
      const tick = add(field, "path", { d: "M-9 0H9M4 -3.5L9 0L4 3.5", transform: `translate(${x} ${y}) rotate(${angle})` });
      tick.dataset.x = x;
      tick.dataset.y = y;
      tick.dataset.angle = angle;
    }
  }
}
drawField();
let lastWidth = innerWidth;
addEventListener("resize", () => { if (innerWidth !== lastWidth) { lastWidth = innerWidth; drawField(); } });
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const hero = document.querySelector(".hero");
  const turnTo = (tick, angle) => tick.setAttribute("transform", `translate(${tick.dataset.x} ${tick.dataset.y}) rotate(${angle})`);
  let frame = 0;
  hero.addEventListener("pointermove", event => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const box = field.getBoundingClientRect();
      const px = event.clientX - box.left;
      const py = event.clientY - box.top;
      for (const tick of field.children) {
        const dx = px - tick.dataset.x;
        const dy = py - tick.dataset.y;
        const near = Math.hypot(dx, dy) < 170;
        turnTo(tick, near ? Math.atan2(dy, dx) * 180 / Math.PI : tick.dataset.angle);
        tick.classList.toggle("near", near);
      }
    });
  });
  hero.addEventListener("pointerleave", () => {
    cancelAnimationFrame(frame);
    for (const tick of field.children) {
      turnTo(tick, tick.dataset.angle);
      tick.classList.remove("near");
    }
  });
}
