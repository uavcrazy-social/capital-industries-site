(() => {
  'use strict';
  const panel = document.querySelector('#cci-online-roster');
  if (!panel) return;
  const status = panel.querySelector('[data-roster-status]');
  const count = panel.querySelector('[data-roster-count]');
  const list = panel.querySelector('[data-roster-list]');
  const note = panel.querySelector('[data-roster-note]');
  const endpoint = 'https://api.mcstatus.io/v2/status/java/play.capitalindustries.net';
  const refreshMs = 60_000;
  const maxAgeMs = 120_000;
  const validName = /^[A-Za-z0-9_]{1,16}$/;
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let busy = false;

  function setState(state, label, number, detail) {
    panel.dataset.state = state;
    status.textContent = label;
    count.textContent = number;
    note.textContent = detail;
    list.replaceChildren();
  }

  function renderPlayer(player) {
    const row = document.createElement('li');
    row.className = 'cci-roster-player';
    const head = document.createElement('span');
    head.className = 'cci-player-head';
    head.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img');
    image.alt = '';
    image.width = 26;
    image.height = 26;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => { image.hidden = true; });
    const fallback = document.createElement('span');
    fallback.textContent = player.name_clean.slice(0, 1);
    // A head is requested only for a valid UUID already present in the public ping sample.
    image.src = 'https://mc-heads.net/avatar/' + player.uuid.replaceAll('-', '') + '/40';
    head.append(image, fallback);
    const name = document.createElement('span');
    name.className = 'cci-player-name';
    name.textContent = player.name_clean;
    row.append(head, name);
    return row;
  }

  function render(data) {
    const now = Date.now();
    if (!data || !Number.isFinite(data.retrieved_at) ||
        now - data.retrieved_at > maxAgeMs || data.retrieved_at - now > 30_000) {
      throw new Error('Stale or invalid server status');
    }
    if (data.online === false) {
      setState('offline', 'Offline', '—', 'Server is currently offline.');
      return;
    }
    const players = data.players;
    if (data.online !== true || !players || !Number.isInteger(players.online) ||
        players.online < 0 || !Number.isInteger(players.max) || players.max < 1) {
      throw new Error('Invalid player status');
    }
    const seen = new Set();
    const visible = [];
    if (Array.isArray(players.list)) {
      for (const entry of players.list) {
        if (visible.length >= Math.min(12, players.online)) break;
        if (!entry || typeof entry.name_clean !== 'string' || !validName.test(entry.name_clean) ||
            typeof entry.uuid !== 'string' || !validUuid.test(entry.uuid) ||
            /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(entry.uuid)) continue;
        const id = entry.uuid.toLowerCase();
        if (seen.has(id)) continue;
        seen.add(id);
        visible.push(entry);
      }
    }
    const detail = players.online === 0 ? 'No players online.' :
      !visible.length ? 'Player names unavailable.' :
      visible.length < players.online ? `${visible.length} public name${visible.length === 1 ? '' : 's'} shown.` : '';
    setState('online', 'Online', `${players.online} / ${players.max}`, detail);
    list.append(...visible.map(renderPlayer));
  }

  async function refresh() {
    if (busy || document.visibilityState === 'hidden') return;
    busy = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const result = await fetch(endpoint, { signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer' });
      if (!result.ok) throw new Error('Status request failed');
      render(await result.json());
    } catch {
      setState('unavailable', 'Status unavailable', '—', 'Unable to check the server right now.');
    } finally {
      clearTimeout(timeout);
      busy = false;
    }
  }
  refresh();
  setInterval(refresh, refreshMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
})();
