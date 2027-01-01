(() => {
  'use strict';
  const panel = document.querySelector('#cci-online-roster');
  if (!panel) return;
  const status = panel.querySelector('[data-roster-status]');
  const count = panel.querySelector('[data-roster-count]');
  const list = panel.querySelector('[data-roster-list]');
  const total = panel.querySelector('[data-roster-total]');
  const offlineList = panel.querySelector('[data-roster-offline-list]');
  const offlineNote = panel.querySelector('[data-roster-offline-note]');
  const offlineDisclosure = panel.querySelector('[data-roster-offline-disclosure]');
  const onlineHeading = panel.querySelector('[data-roster-online-heading]');
  const offlineHeading = panel.querySelector('[data-roster-offline-heading]');
  const note = panel.querySelector('[data-roster-note]');
  const communityEndpoint = 'https://launcher.capitalindustries.net/api/community-roster';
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
    offlineList.replaceChildren();
    total.textContent = '—';
    panel.dataset.community = 'unknown';
    offlineDisclosure.hidden = true;
    offlineNote.textContent = 'Offline roster unavailable.';
    onlineHeading.textContent = 'Online';
    offlineHeading.textContent = 'Offline';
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
    // Public-only profile keys: the first-party roster intentionally returns names, not UUIDs.
    const profile = player.uuid ? player.uuid.replaceAll('-', '') : player.name_clean;
    image.src = 'https://mc-heads.net/avatar/' + encodeURIComponent(profile) + '/40';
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
    setState('online', 'Online', String(players.online), detail);
    onlineHeading.textContent = `Online — ${players.online}`;
    list.append(...visible.map(renderPlayer));
  }

  function renderCommunity(data) {
    const now = Date.now();
    if (!data || !['online', 'offline'].includes(data.status) ||
        !Number.isSafeInteger(data.retrievedAt) || now - data.retrievedAt > maxAgeMs ||
        data.retrievedAt - now > 30_000 ||
        !Number.isSafeInteger(data.online) || data.online < 0 ||
        !Number.isSafeInteger(data.max) || data.max < 1 || data.online > data.max ||
        !Number.isSafeInteger(data.totalPlayers) || data.totalPlayers < data.online ||
        (data.status === 'offline' && data.online !== 0) ||
        !Array.isArray(data.players) || data.players.length > Math.min(data.totalPlayers, 5000)) {
      throw new Error('Community roster unavailable');
    }
    // Membership may include players whose names are not public. Never derive a
    // missing player's identity or status from the total count or ping sample.
    const seen = new Set(), online = [], offline = [];
    for (const player of data.players) {
      if (!player || typeof player.name !== 'string' || !validName.test(player.name) ||
          typeof player.online !== 'boolean') throw new Error('Invalid community player');
      const id = player.name.toLowerCase();
      if (seen.has(id)) throw new Error('Duplicate community player');
      seen.add(id);
      (player.online ? online : offline).push({ name_clean: player.name });
    }
    const offlineCount = data.totalPlayers - data.online;
    if (online.length > data.online || offline.length > offlineCount) throw new Error('Inconsistent roster totals');
    const byName = (a,b) => a.name_clean.toLowerCase().localeCompare(b.name_clean.toLowerCase());
    online.sort(byName); offline.sort(byName);
    const detail = (visible,actual,empty) => actual === 0 ? empty :
      visible === 0 ? 'Public names unavailable.' :
      visible < actual ? `${visible} public name${visible === 1 ? '' : 's'} shown.` : '';
    setState(data.status, data.status === 'online' ? 'Online' : 'Offline',
      String(data.online), detail(online.length,data.online,'No players online.'));
    total.textContent = String(data.totalPlayers);
    panel.dataset.community = 'known';
    offlineDisclosure.hidden = offlineCount === 0;
    onlineHeading.textContent = `Online — ${data.online}`;
    offlineHeading.textContent = `Offline — ${offlineCount}`;
    offlineNote.textContent = detail(offline.length,offlineCount,'No offline players.');
    list.append(...online.map(renderPlayer));
    offlineList.append(...offline.map(renderPlayer));
  }

  async function fetchRoster(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const result = await fetch(url, { signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store' });
      if (!result.ok) throw new Error('Status request failed');
      return await result.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function refresh() {
    if (busy || document.visibilityState === 'hidden') return;
    busy = true;
    try {
      try {
        renderCommunity(await fetchRoster(communityEndpoint));
      } catch {
        // Existing public ping is only a live sample; offline roster remains unknown.
        render(await fetchRoster(endpoint));
      }
    } catch {
      setState('unavailable', 'Status unavailable', '—', 'Unable to check the server right now.');
    } finally {
      busy = false;
    }
  }
  refresh();
  setInterval(refresh, refreshMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
})();
