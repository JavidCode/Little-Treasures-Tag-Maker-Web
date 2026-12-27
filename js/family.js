/* Shared menus: close on an outside click, on Escape, and after a choice. */
document.addEventListener("click", function (e) {
  document.querySelectorAll(".fam-menu[open]").forEach(function (m) {
    if (!m.contains(e.target) || e.target.closest(".fam-pop a, .fam-pop button")) m.open = false;
  });
});
document.addEventListener("keydown", function (e) {
  if (e.key !== "Escape") return;
  document.querySelectorAll(".fam-menu[open]").forEach(function (m) { m.open = false; m.querySelector("summary").focus(); });
});
