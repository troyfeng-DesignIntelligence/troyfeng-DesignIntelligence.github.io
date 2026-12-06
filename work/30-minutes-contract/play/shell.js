// The portfolio's additions to the study build's page: the way back to the project, and, for comparison, which skin.
const q = new URLSearchParams(location.search);
// The way back leads to the project page in the page's language: shell/i18n.js has settled it (?lang=, else zh for a
// visitor from the Chinese page); without that script, the same rule as before.
const zh = window.__i18n ? window.__i18n.lang === "zh" : q.get("from") === "zh" || /\/zh\.html/.test(document.referrer);
// The words here are written in Chinese like the game's own; in the English edition i18n.js translates them as it does
// the game's (shell/en.json). What the game wrote is read through said(), which gives the Chinese whatever is shown.
const said = (node) => (window.__i18n?.source ? window.__i18n.source(node) : node.textContent);
const back = document.createElement("a");
back.className = "shell-back";
back.href = zh ? "../zh.html" : "../";
back.textContent = "← 返回项目页";
document.getElementById("pomdpGame").append(back);
// The page carries the glass skin in its dark tone (smoke). ?skin=frost is the same glass, light; paper, dark (September)
// and raw (the study's own look) are kept for comparison. __setSkin is what the capture scripts call.
const sheet = (id) => document.getElementById(id);
const setSkin = (name) => {
  if (!["frost", "smoke", "paper", "dark", "raw"].includes(name)) name = "smoke";
  if (name === "paper" && !sheet("skinPaper")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.id = "skinPaper";
    link.href = "./skin/paper.css";
    sheet("skinGlass").before(link);
  }
  sheet("skinDark").disabled = name === "raw";
  sheet("skinPhone").disabled = name === "raw";
  sheet("skinGlass").disabled = name !== "frost" && name !== "smoke";
  if (sheet("skinPaper")) sheet("skinPaper").disabled = name !== "paper";
  const root = document.documentElement;
  if (name === "smoke") root.dataset.glass = "smoke"; else delete root.dataset.glass;
  root.dataset.skin = name;
  return name;
};
setSkin(q.get("skin") || "smoke");
window.__setSkin = setSkin;

// This page opens the practice shift only (two orders, with the coach's notes). When it ends, the way on is to ride it
// again or to go back; the study's full shift stays closed unless the address says shift=1.
if (q.get("shift") !== "1") {
  const modal = document.getElementById("breakModal"), button = document.getElementById("breakButton"), next = document.getElementById("breakNextText");
  new MutationObserver(() => {
    if (modal.classList.contains("is-hidden") || !said(button).trim().startsWith("试跑结束")) return;
    next.textContent = "试跑到这里。";
    button.textContent = "再跑一次";
    button.dataset.shell = "again";
    if (!modal.querySelector(".shell-leave")) {
      const leave = document.createElement("a");
      leave.className = "shell-leave";
      leave.href = back.href;
      leave.textContent = "返回项目页";
      button.after(leave);
    }
  }).observe(modal, { attributes: true, attributeFilter: ["class"] });
  button.addEventListener("click", (event) => {
    if (button.dataset.shell !== "again") return;
    event.stopImmediatePropagation();
    location.reload();
  }, true);
}
