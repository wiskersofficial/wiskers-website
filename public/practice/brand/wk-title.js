/* Wiskers titles: set a heading in the logo's typeface and draw every w with the
 * logo's own w (the W24 with whisker cutouts, public/practice/brand/wk-w.svg).
 * wkTitle(el, text) keeps the words in aria-label, so screen readers read plain text. */
(function () {
  var NS = "http://www.w3.org/2000/svg";
  function glyph(capital) {
    var s = document.createElementNS(NS, "svg");
    s.setAttribute("class", "wk-w" + (capital ? " wk-cap" : ""));
    s.setAttribute("viewBox", "0 0 165 108.2");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    var u = document.createElementNS(NS, "use");
    u.setAttribute("href", "/practice/brand/wk-w.svg#w");
    s.appendChild(u);
    return s;
  }
  /* each word is one unbreakable unit, so a line never breaks between the w and the rest of its word */
  window.wkTitle = function (el, text) {
    el.textContent = "";
    el.setAttribute("aria-label", text);
    text.split(" ").forEach(function (word, n) {
      if (n) el.appendChild(document.createTextNode(" "));
      var unit = document.createElement("span");
      unit.className = "wk-word";
      var run = "";
      function flush() { if (run) { unit.appendChild(document.createTextNode(run)); run = ""; } }
      for (var i = 0; i < word.length; i++) {
        var c = word[i];
        if (c === "w" || c === "W") { flush(); unit.appendChild(glyph(c === "W")); }
        else run += c;
      }
      flush();
      el.appendChild(unit);
    });
  };
})();
