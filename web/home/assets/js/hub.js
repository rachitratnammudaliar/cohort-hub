(function () {
  var hero = document.getElementById("top");
  if (!hero) return;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm) { hero.style.setProperty("--open", "1"); return; }
  var ticking = false;
  function update() {
    var p = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.45)));
    hero.style.setProperty("--open", p.toFixed(3));
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();
