const names = { cs61a: "CS 61A", math52: "MATH 52", math53: "MATH 53", math54: "MATH 54", math55: "MATH 55" };
const requested = new URLSearchParams(location.search).get("c");
const course = Object.hasOwn(names, requested) ? requested : "math55";
const pdf = `/${course}-notes/${course}.pdf`;
const tex = `/${course}-notes/main.tex`;
document.title = `${names[course]} · Course Notes`;
document.getElementById("name").textContent = names[course];
document.getElementById("pdf").href = pdf;
const frame = document.getElementById("frame");
frame.addEventListener("load", () => frame.classList.add("ready"));
frame.src = pdf;
setTimeout(() => frame.classList.add("ready"), 2500);
const download = document.getElementById("tex");
download.href = tex;
download.download = `${course}.tex`;
const source = document.getElementById("source");
const token = /(\\[a-zA-Z]+\*?|\\[\s\S])|(%.*$)|(\$\$?)|([{}\[\]])/g;
const escape = text => text.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const wrap = (kind, text) => `<span class="${kind}">${escape(text)}</span>`;
function highlight(line) {
  let html = "";
  let last = 0;
  for (const match of line.matchAll(token)) {
    const [text, command, comment, dollar] = match;
    const isMath = dollar || /^\\[()\[\]]$/.test(text);
    const kind = comment ? "comment" : isMath ? "math" : command ? "command" : "brace";
    html += escape(line.slice(last, match.index)) + wrap(kind, text);
    last = match.index + text.length;
  }
  return html + escape(line.slice(last));
}
fetch(tex)
  .then(response => {
    if (!response.ok) throw new Error(response.status);
    return response.text();
  })
  .then(text => {
    source.innerHTML = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map(line => `<span class="row">${highlight(line)}</span>`).join("");
  })
  .catch(() => {
    source.innerHTML = '<p class="status">The source didn’t load. Refresh the page, or use Download .tex.</p>';
  });
const panes = document.querySelector(".panes");
const divider = document.getElementById("divider");
divider.addEventListener("pointerdown", event => {
  event.preventDefault();
  divider.setPointerCapture(event.pointerId);
  panes.classList.add("dragging");
});
divider.addEventListener("pointermove", event => {
  if (!panes.classList.contains("dragging")) return;
  const box = panes.getBoundingClientRect();
  const stacked = matchMedia("(max-width: 800px)").matches;
  const share = stacked ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width;
  panes.style.setProperty("--split", `${Math.min(85, Math.max(15, share * 100))}%`);
});
divider.addEventListener("lostpointercapture", () => panes.classList.remove("dragging"));
