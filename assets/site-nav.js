(function () {
  "use strict";
  function boot() {
    const path = window.location.pathname.replace(/\/$/, "") || "/";
    const activeKey = path === "/wiki" || path.startsWith("/wiki/") ? "wiki" : "";
    document.querySelectorAll("[data-nav-key]").forEach(function (link) {
      const active = link.getAttribute("data-nav-key") === activeKey;
      link.classList.toggle("nav-link-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}());
