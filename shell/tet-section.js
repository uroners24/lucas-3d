/* Lucas 3D, giao diện Tết trong trang của một phần (MacBook, iPad): vài cánh mai rơi phía sau mô hình 3D, nút nốt nhạc.
   Nhạc, xu vàng và tiếng động nằm ở vỏ app (tet-sound.js, tet-link.js); mở riêng trang này thì không có nút nhạc.
   Góc Tết 3D cạnh máy: tet-stage.js. Màu sắc: tet-section.css. */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var root = d.querySelector(".ldm"), stage = d.querySelector(".ldm-stage");
  if (!root || !stage) return;
  var NOTE = '<svg class="ldm-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5V6.2l10-2.1v11.3"/><circle cx="6.6" cy="17.6" r="2.4"/>' +
    '<circle cx="16.6" cy="15.5" r="2.4"/><path class="ldm-music-x" d="M3.6 3.6l16.8 16.8"/></svg>';

  /* Behind the 3D picture, so that nothing ever falls across the product. */
  function air() {
    var petals = LT.fx.petals(stage, 7);
    if (petals) stage.insertBefore(petals, stage.firstChild);
  }

  /* The shell wires every .lx-tet-music when the page has loaded (tet-link.js). */
  function note() {
    var button = root.querySelector(".ldm-music-btn"), row = root.querySelector(".ldm-shell-row");
    if (!button && row) {
      button = d.createElement("button");
      button.type = "button";
      button.className = "ldm-music-btn";
      button.innerHTML = NOTE;
      row.appendChild(button);
    }
    if (!button) return;
    button.classList.add("lx-tet-music");
    root.classList.add("has-music");
  }

  air();
  if (LT.host()) note();
})(window, document);
