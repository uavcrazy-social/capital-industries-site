(() => {
  'use strict';
  const nav = document.querySelector('.cci-landing .navbar');
  const menu = nav?.querySelector('.cci-menu');
  if (nav && menu) {
    const setOpen = open => {
      nav.dataset.menuOpen = String(open);
      menu.setAttribute('aria-expanded', String(open));
    };
    nav.classList.add('cci-nav-ready');
    setOpen(false);
    menu.addEventListener('click', () => setOpen(nav.dataset.menuOpen !== 'true'));
    nav.addEventListener('keydown', event => {
      if (event.key === 'Escape' && nav.dataset.menuOpen === 'true') {
        setOpen(false);
        menu.focus();
      }
    });
  }
  const routeLinks = Array.from(document.querySelectorAll('[data-route]'));
  const panels = routeLinks.map(link => document.getElementById(link.dataset.route));
  if (routeLinks.length !== 2 || panels.some(panel => !panel)) return;
  function setRoute(id) {
    for (const [i, link] of routeLinks.entries()) {
      const active = link.dataset.route === id;
      panels[i].hidden = !active;
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }
  function fromHash() {
    setRoute(location.hash === '#manual-client-pack' ? 'manual-client-pack' : 'launcher');
  }
  for (const link of routeLinks) {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const id = link.dataset.route;
      if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
      setRoute(id);
    });
  }
  addEventListener('popstate', fromHash);
  addEventListener('hashchange', fromHash);
  fromHash();
})();
