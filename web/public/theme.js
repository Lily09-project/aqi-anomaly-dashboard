/* Runs before the first paint, so a saved dark theme never flashes light and the right waiting screen shows.
   A plain file instead of an inline script keeps the Content-Security-Policy strict. src/lib/theme.ts uses the same
   key and colour (theme.test.ts checks). */
(function () {
  var root = document.documentElement;
  var home = /^#?\/*(\?|$)/.test(location.hash);
  root.dataset.boot = home ? "home" : "page";
  try {
    if (localStorage.getItem("aqi:theme") === "dark") {
      root.dataset.theme = "dark";
      document.querySelector('meta[name="theme-color"]').content = "#0e1a2b";
      document.querySelector('meta[name="color-scheme"]').content = "dark";
    }
  } catch (error) {
    // Storage is blocked: keep the default light theme.
  }
  // The overview's own data files start downloading next to the script instead of after it.
  if (home) {
    ["overview", "propagation"].forEach(function (name) {
      var link = document.createElement("link");
      link.rel = "preload";
      link.as = "fetch";
      link.crossOrigin = "";
      link.href = "./data/" + name + ".json";
      document.head.appendChild(link);
    });
  }
})();
