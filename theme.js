const root = document.documentElement;
const system = matchMedia("(prefers-color-scheme: dark)");
const saved = () => {
  try {
    return localStorage.getItem("theme");
  } catch {
    return null;
  }
};
let chosen = saved();
const isDark = () => (chosen ? chosen === "dark" : system.matches);
function apply() {
  root.style.colorScheme = chosen || "";
  const button = document.getElementById("theme");
  if (!button) return;
  const label = isDark() ? "Switch to light mode" : "Switch to dark mode";
  button.dataset.tip = label;
  button.setAttribute("aria-label", label);
  button.classList.toggle("dark", isDark());
}
apply();
document.addEventListener("DOMContentLoaded", () => {
  apply();
  document.getElementById("theme").addEventListener("click", () => {
    chosen = isDark() ? "light" : "dark";
    try {
      localStorage.setItem("theme", chosen);
    } catch {}
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(apply);
    else apply();
  });
});
system.addEventListener("change", apply);
addEventListener("pageshow", () => {
  chosen = saved() || chosen;
  apply();
});
