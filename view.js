import * as pdfjs from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
import { parseSynctex, locateLine, locatePoint } from "./synctex.js";

const { EventBus, PDFLinkService, PDFViewer } = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/web/pdf_viewer.mjs");
pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

const names = { cs61a: "CS 61A", math52: "MATH 52", math53: "MATH 53", math54: "MATH 54", math55: "MATH 55" };
const requested = new URLSearchParams(location.search).get("c");
const course = Object.hasOwn(names, requested) ? requested : "math55";
const pdf = `/${course}-notes/${course}.pdf`;
const tex = `/${course}-notes/main.tex`;
const sync = `/${course}-notes/main.synctex.gz`;
const $ = id => document.getElementById(id);

document.title = `${names[course]} · Course Notes`;
$("name").textContent = names[course];
$("pdf").href = pdf;
$("save").href = pdf;
$("save").download = `${course}.pdf`;
$("tex").href = tex;
$("tex").download = `${course}.tex`;

const source = $("source");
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

let rows = [];
let selected = null;
function select(row) {
  selected?.classList.remove("selected");
  selected = row;
  selected.classList.add("selected");
}
source.addEventListener("click", event => {
  const row = event.target.closest(".row");
  if (row) select(row);
});

const sourceReady = fetch(tex, { cache: "no-cache" })
  .then(response => {
    if (!response.ok) throw new Error(response.status);
    return response.text();
  })
  .then(text => {
    source.innerHTML = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map(line => `<span class="row">${highlight(line)}</span>`).join("");
    rows = [...source.children];
  })
  .catch(() => {
    source.innerHTML = '<p class="status">The source didn’t load. Refresh the page, or use Download .tex.</p>';
  });

const container = $("viewerContainer");
const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus, externalLinkTarget: 2 });
const viewer = new PDFViewer({ container, eventBus, linkService, removePageBorders: true });
linkService.setViewer(viewer);
let fit = true;

eventBus.on("pagesinit", () => {
  viewer.currentScaleValue = "page-width";
  $("pages").textContent = viewer.pagesCount;
  $("page").max = viewer.pagesCount;
});
eventBus.on("pagechanging", event => { $("page").value = event.pageNumber; });
eventBus.on("scalechanging", event => { $("zoom").textContent = `${Math.round(event.scale * 100)}%`; });

const documentReady = pdfjs.getDocument(pdf).promise
  .then(loaded => {
    viewer.setDocument(loaded);
    linkService.setDocument(loaded);
  })
  .catch(() => {
    $("problem").textContent = "The PDF didn’t load. Refresh the page, or use Open PDF.";
  });

function zoomBy(factor) {
  if (!viewer.pdfDocument) return;
  fit = false;
  viewer.currentScale = Math.min(5, Math.max(0.25, viewer.currentScale * factor));
}
$("out").addEventListener("click", () => zoomBy(1 / 1.15));
$("in").addEventListener("click", () => zoomBy(1.15));
$("previous").addEventListener("click", () => { if (viewer.pdfDocument && viewer.currentPageNumber > 1) viewer.currentPageNumber -= 1; });
$("next").addEventListener("click", () => { if (viewer.pdfDocument && viewer.currentPageNumber < viewer.pagesCount) viewer.currentPageNumber += 1; });
$("invert").addEventListener("click", () => {
  const inverted = $("viewer").classList.toggle("inverted");
  $("invert").setAttribute("aria-pressed", inverted);
});
$("page").addEventListener("change", () => {
  const number = Math.round(Number($("page").value));
  if (number >= 1 && number <= viewer.pagesCount) viewer.currentPageNumber = number;
  else $("page").value = viewer.currentPageNumber;
});
container.addEventListener("wheel", event => {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  zoomBy(Math.exp(-event.deltaY / 200));
}, { passive: false });
new ResizeObserver(() => {
  if (fit && viewer.pdfDocument && container.clientWidth) viewer.currentScaleValue = "page-width";
}).observe(container);

let synctex = null;
fetch(sync, { cache: "no-cache" })
  .then(response => {
    if (!response.ok) throw new Error(response.status);
    return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).text();
  })
  .then(async text => {
    synctex = parseSynctex(text);
    await Promise.all([sourceReady, documentReady]);
    $("toPdf").disabled = false;
    $("toCode").disabled = false;
  })
  .catch(() => {
    $("toPdf").title = $("toCode").title = "Jumping isn’t available for these notes right now";
  });

let marks = [];
function showInPdf() {
  if (!synctex || !rows.length || !viewer.pdfDocument) return;
  let row = selected;
  const box = source.getBoundingClientRect();
  const visible = item => {
    const rect = item.getBoundingClientRect();
    return rect.bottom > box.top && rect.top < box.bottom;
  };
  if (!row || !visible(row)) {
    row = rows.find(item => item.getBoundingClientRect().top >= box.top + box.height / 3) ?? rows[0];
    select(row);
  }
  const target = locateLine(synctex, rows.indexOf(row) + 1);
  if (!target) return;
  const view = viewer.getPageView(target.page - 1);
  const pageHeight = view.viewport.viewBox[3];
  marks.forEach(mark => mark.remove());
  marks = target.rects.map(rect => {
    const [left, top] = view.viewport.convertToViewportPoint(rect.left, pageHeight - rect.top);
    const [right, bottom] = view.viewport.convertToViewportPoint(rect.left + rect.width, pageHeight - rect.top - rect.height);
    const mark = document.createElement("div");
    mark.className = "mark";
    Object.assign(mark.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    return mark;
  });
  view.div.append(...marks);
  const first = Math.min(...marks.map(mark => parseFloat(mark.style.top)));
  container.scrollTo({ top: view.div.offsetTop + first - container.clientHeight / 3, behavior: "smooth" });
}

let picked = null;
function pointOnPage(clientX, clientY) {
  for (let index = 0; index < viewer.pagesCount; index++) {
    const view = viewer.getPageView(index);
    const rect = view.div.getBoundingClientRect();
    if (clientY < rect.top || clientY > rect.bottom) continue;
    const [x, y] = view.viewport.convertToPdfPoint(clientX - rect.left, clientY - rect.top);
    return { page: index + 1, x, y: view.viewport.viewBox[3] - y };
  }
  return null;
}
function showInCode(point) {
  if (!synctex || !rows.length || !point) return;
  const line = locatePoint(synctex, point.page, point.x, point.y);
  const row = rows[line - 1];
  if (!row) return;
  select(row);
  row.scrollIntoView({ block: "center", behavior: "smooth" });
}
container.addEventListener("click", event => { picked = { point: pointOnPage(event.clientX, event.clientY), top: container.scrollTop }; });
container.addEventListener("dblclick", event => showInCode(pointOnPage(event.clientX, event.clientY)));
$("toPdf").addEventListener("click", showInPdf);
$("toCode").addEventListener("click", () => {
  const box = container.getBoundingClientRect();
  const stillInView = picked?.point && Math.abs(container.scrollTop - picked.top) < box.height / 2;
  showInCode(stillInView ? picked.point : pointOnPage(box.left + box.width / 2, box.top + box.height / 3));
});

const panes = document.querySelector(".panes");
const divider = $("divider");
divider.addEventListener("pointerdown", event => {
  if (event.target.closest("button")) return;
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
