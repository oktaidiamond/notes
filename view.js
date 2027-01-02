import * as pdfjs from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs";
import { parseSynctex, locateLine, locatePoint } from "./synctex.js";

const { EventBus, PDFFindController, PDFLinkService, PDFViewer } = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/web/pdf_viewer.mjs");
pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs";

const names = { cs61a: "CS 61A", math52: "MATH 52", math53: "MATH 53", math54: "MATH 54", math55: "MATH 55" };
const catalog = { cs61a: 1044241, math52: 1145002, math53: 1147021, math54: 1147051, math55: 1147081 };
const requested = new URLSearchParams(location.search).get("c");
const course = Object.hasOwn(names, requested) ? requested : "math55";
const overleaf = {
  cs61a: "6b24870210fb7863c457ece0/share#c3d66674b93f09e22b3ea97b1dbcd5e8e32b971452a79492",
  math52: "68b9e3373caacf93361e87f0/share#20c262228db9955733899a7f181230bdb439579a17eab0f5",
  math53: "696703ed81a4793389b2064c/share#7dfa62e137b4b6b3b0965a4eb3c6df5ff8ffdec96fcdfc19",
  math54: "696704527bcd88fcf3f121d7/share#cb45293856cde87c17aaa9d8cf90671a06946a52b56a382d",
  math55: "6a905d10bc29fcd463b991b5/share#a22e31152256cbeba8a28ea9832567c2cf96cc0bbb13c001"
};
const pdf = `/${course}-notes/${course}.pdf`;
const tex = `/${course}-notes/main.tex`;
const sync = `/${course}-notes/main.synctex.gz`;
const $ = id => document.getElementById(id);

document.title = `${names[course]} · Course Notes`;
$("name").textContent = names[course];
$("name").href = `https://undergraduate.catalog.berkeley.edu/courses/${catalog[course]}`;
$("overleaf").href = `https://www.overleaf.com/project/${overleaf[course]}`;
$("pdf").href = pdf;
$("pdf").download = `${course}.pdf`;
$("tex").href = tex;
$("tex").download = `${course}.tex`;

const source = $("source");
const token = /(%.*$)|\\(begin|end)(\s*)\{([^{}]*)\}|(\\[a-zA-Z@]+\*?)|(\\[\s\S])|(\$\$?)|([{}\[\]])/g;
const escape = text => text.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const wrap = (kind, text) => kind && text ? `<span class="${kind}">${escape(text)}</span>` : escape(text);
const mathEnvironments = /^(math|displaymath|equation|align|alignat|flalign|gather|multline|eqnarray)\*?$/;
const rawEnvironments = /^(verbatim|lstlisting|minted)\*?$/;
const textCommands = /^\\(text[a-z]*|mbox|intertext)\*?$/;
let math = false;
let raw = null;
let textNext = false;
const groups = [];
function highlight(line) {
  let html = "";
  let last = 0;
  if (raw) {
    const end = line.indexOf(`\\end{${raw}}`);
    if (end < 0) return escape(line);
    html = escape(line.slice(0, end));
    last = end;
    raw = null;
  }
  const scan = new RegExp(token);
  scan.lastIndex = last;
  let match;
  while ((match = scan.exec(line))) {
    const [text, comment, edge, space, environment, command, symbol, dollar, brace] = match;
    html += wrap(math && "string", line.slice(last, match.index));
    last = scan.lastIndex;
    if (comment) html += wrap("comment", text);
    else if (edge) {
      html += wrap("type", `\\${edge}`) + space + wrap("punctuation", "{") + wrap("value", environment) + wrap("punctuation", "}");
      if (mathEnvironments.test(environment)) math = edge === "begin";
      if (edge === "begin" && rawEnvironments.test(environment)) {
        const end = line.indexOf(`\\end{${environment}}`, last);
        if (end < 0) {
          raw = environment;
          return html + escape(line.slice(last));
        }
        html += escape(line.slice(last, end));
        last = scan.lastIndex = end;
      }
    } else if (command) {
      html += wrap(/^\\(usepackage|documentclass)$/.test(command) ? "keyword" : "type", command);
      textNext = textCommands.test(command);
      continue;
    } else if (symbol) {
      if (symbol === "\\(" || symbol === "\\[") math = true;
      if (symbol === "\\)" || symbol === "\\]") math = false;
      html += wrap(symbol === "\\\\" ? "type" : "literal", symbol);
    } else if (dollar) {
      math = !math;
      html += wrap("string", dollar);
    } else {
      if (brace === "{") {
        groups.push(math);
        if (textNext) math = false;
      }
      if (brace === "}" && groups.length) math = groups.pop();
      html += wrap(brace === "{" || brace === "}" ? "punctuation" : math && "string", brace);
    }
    textNext = false;
  }
  return html + wrap(math && "string", line.slice(last));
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
    source.innerHTML = '<p class="status">The source didn’t load. Refresh the page, or download the .tex file.</p>';
  });

const container = $("viewerContainer");
const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus, externalLinkTarget: 2 });
const findController = new PDFFindController({ eventBus, linkService });
const scrollToMatch = findController.scrollMatchIntoView;
let findStart = null;
findController.scrollMatchIntoView = function (match) {
  const pending = this._scrollMatches;
  scrollToMatch.call(this, match);
  if (!pending || this._scrollMatches || !findStart) return;
  const view = document.getElementById("viewerContainer");
  const frame = view.getBoundingClientRect();
  const found = match.element.getBoundingClientRect();
  const bar = document.getElementById("find").getBoundingClientRect();
  const top = found.top - frame.top + view.scrollTop;
  const left = found.left - frame.left + view.scrollLeft;
  const y = top - findStart.top;
  const x = left - findStart.left;
  const covered = y < bar.bottom - frame.top && x + found.width > bar.left - frame.left;
  const seenY = y >= 0 && y + found.height <= view.clientHeight && !covered;
  const seenX = x >= 0 && x + found.width <= view.clientWidth;
  view.scrollTop = seenY ? findStart.top : top - (view.clientHeight - found.height) / 2;
  view.scrollLeft = seenX ? findStart.left : left - (view.clientWidth - found.width) / 2;
  findStart = { top: view.scrollTop, left: view.scrollLeft };
};
const viewer = new PDFViewer({ container, eventBus, linkService, findController, removePageBorders: true });
linkService.setViewer(viewer);
let fit = "page-width";

eventBus.on("pagesinit", () => {
  viewer.currentScaleValue = fit;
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
    $("problem").textContent = "The PDF didn’t load. Refresh the page, or download the .pdf file.";
  });

function setZoom(scale) {
  if (!viewer.pdfDocument) return;
  fit = null;
  viewer.currentScale = Math.min(4, Math.max(0.25, scale));
}
const zoomBy = factor => setZoom(viewer.currentScale * factor);
function setFit(value) {
  if (!viewer.pdfDocument) return;
  fit = value;
  viewer.currentScaleValue = value;
}
$("out").addEventListener("click", () => zoomBy(1 / 1.15));
$("in").addEventListener("click", () => zoomBy(1.15));

const menu = $("menu");
const zoomButton = $("zoom");
function toggleMenu(open) {
  menu.hidden = !open;
  zoomButton.setAttribute("aria-expanded", open);
  if (!open) return;
  $("percent").value = zoomButton.textContent;
  menu.style.maxHeight = "";
  const room = innerHeight - menu.getBoundingClientRect().top - 8;
  menu.style.maxHeight = `min(30rem, ${Math.max(room, 96)}px)`;
}
zoomButton.addEventListener("click", () => toggleMenu(menu.hidden));
document.addEventListener("pointerdown", event => { if (!event.target.closest(".zoom")) toggleMenu(false); });
$("percent").addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  const value = parseFloat($("percent").value);
  if (value > 0) setZoom(value / 100);
  toggleMenu(false);
});
menu.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.zoom) setZoom(button.dataset.zoom / 100);
  if (button.id === "menuIn") zoomBy(1.15);
  if (button.id === "menuOut") zoomBy(1 / 1.15);
  if (button.id === "fitWidth") setFit("page-width");
  if (button.id === "fitHeight") setFit("page-height");
  if (button.id === "present") present();
  toggleMenu(false);
});

const findBar = $("find");
const query = $("query");
function find(again, previous = false) {
  if (!query.value) $("matches").textContent = "";
  findStart = { top: container.scrollTop, left: container.scrollLeft };
  eventBus.dispatch("find", { source: findBar, type: again ? "again" : "", query: query.value, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: previous, matchDiacritics: false });
}
function openFind() {
  if (!viewer.pdfDocument) return;
  const wasHidden = findBar.hidden;
  findBar.hidden = false;
  $("search").setAttribute("aria-expanded", true);
  query.focus();
  query.select();
  if (wasHidden && query.value) find(false);
}
function closeFind() {
  if (findBar.hidden) return;
  findBar.hidden = true;
  $("search").setAttribute("aria-expanded", false);
  eventBus.dispatch("findbarclose", { source: findBar });
  container.focus({ preventScroll: true });
}
function showMatches({ current, total }) {
  $("matches").textContent = query.value ? `${current} / ${total}` : "";
}
eventBus.on("updatefindmatchescount", event => showMatches(event.matchesCount));
eventBus.on("updatefindcontrolstate", event => { if (event.state !== 3) showMatches(event.matchesCount); });
$("search").addEventListener("click", () => findBar.hidden ? openFind() : closeFind());
$("findClose").addEventListener("click", closeFind);
$("findPrevious").addEventListener("click", () => find(true, true));
$("findNext").addEventListener("click", () => find(true));
query.addEventListener("input", () => find(false));
query.addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  find(true, event.shiftKey);
});
let inPdf = false;
document.addEventListener("pointerdown", event => { inPdf = Boolean(event.target.closest(".preview")); });

const stage = document.querySelector(".stage");
let beforePresenting = null;
function present() {
  if (!viewer.pdfDocument) return;
  beforePresenting = { fit, scale: viewer.currentScale };
  stage.requestFullscreen();
}
if (!stage.requestFullscreen) $("present").hidden = $("present").nextElementSibling.hidden = true;
document.addEventListener("fullscreenchange", () => {
  const page = viewer.currentPageNumber;
  if (document.fullscreenElement === stage) {
    stage.classList.add("presenting");
    container.focus();
    setTimeout(() => { setFit("page-fit"); viewer.currentPageNumber = page; }, 100);
  } else if (beforePresenting) {
    stage.classList.remove("presenting");
    const { fit: oldFit, scale } = beforePresenting;
    beforePresenting = null;
    setTimeout(() => { oldFit ? setFit(oldFit) : setZoom(scale); viewer.currentPageNumber = page; }, 100);
  }
});
function step(amount) {
  const number = viewer.currentPageNumber + amount;
  if (number >= 1 && number <= viewer.pagesCount) viewer.currentPageNumber = number;
}

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const shortcut = key => (mac ? "⌘" : "Ctrl+") + key;
for (const node of document.querySelectorAll("kbd[data-key]")) node.textContent = shortcut(node.dataset.key);
for (const node of document.querySelectorAll("[data-shortcut]")) node.dataset.tip += `\n${shortcut(node.dataset.shortcut)}`;
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    toggleMenu(false);
    closeFind();
  }
  if (stage.classList.contains("presenting")) {
    const amount = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[event.key];
    if (amount) {
      event.preventDefault();
      step(amount);
    }
    return;
  }
  if (mac ? !event.metaKey : !event.ctrlKey) return;
  if (event.key.toLowerCase() === "f" && inPdf && viewer.pdfDocument) {
    event.preventDefault();
    openFind();
    return;
  }
  const action = { "=": () => zoomBy(1.15), "+": () => zoomBy(1.15), "-": () => zoomBy(1 / 1.15), "0": () => setFit("page-width"), "9": () => setFit("page-height") }[event.key];
  if (!action) return;
  event.preventDefault();
  action();
});
$("previous").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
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
  if (fit && viewer.pdfDocument && container.clientWidth) viewer.currentScaleValue = fit;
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
    $("toPdf").dataset.tip = $("toCode").dataset.tip = "Jumping isn’t available for these notes right now";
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
  setCollapsed(false);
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
let sourceTop = 0;
function setCollapsed(collapsed) {
  if (panes.classList.contains("collapsed") === collapsed) return;
  if (collapsed) sourceTop = source.scrollTop;
  panes.classList.toggle("collapsed", collapsed);
  if (!collapsed) source.scrollTop = sourceTop;
  const label = collapsed ? "Show code" : "Hide code";
  $("collapse").dataset.tip = label;
  $("collapse").setAttribute("aria-label", label);
  $("collapse").setAttribute("aria-expanded", !collapsed);
}
$("collapse").addEventListener("click", () => setCollapsed(!panes.classList.contains("collapsed")));
if (matchMedia("(max-width: 800px)").matches) setCollapsed(true);
let splitAtStart = "";
divider.addEventListener("pointerdown", event => {
  if (event.target.closest("button")) return;
  event.preventDefault();
  divider.setPointerCapture(event.pointerId);
  splitAtStart = panes.style.getPropertyValue("--split");
  panes.classList.add("dragging");
});
divider.addEventListener("pointermove", event => {
  if (!panes.classList.contains("dragging")) return;
  const box = panes.getBoundingClientRect();
  const stacked = matchMedia("(max-width: 800px)").matches;
  const share = stacked ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width;
  setCollapsed(share < 0.1);
  const split = share < 0.1 ? splitAtStart : `${Math.min(85, Math.max(15, share * 100))}%`;
  panes.style.setProperty("--split", split);
});
divider.addEventListener("lostpointercapture", () => panes.classList.remove("dragging"));
