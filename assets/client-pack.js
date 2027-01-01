(() => {
  const repo = 'uavcrazy-social/capital-industries-site';
  const tag = 'client-pack-current';
  const releaseUrl = 'https://github.com/' + repo + '/releases/tag/' + tag;
  const button = document.getElementById('manual-pack-button');
  if (!button) return;
  const status = document.getElementById('manual-pack-status');
  const versionPattern = /^\d+\.\d+\.\d+$/;
  const validVersion = value => typeof value === 'string' && versionPattern.test(value);
  const enable = (url, label) => {
    button.href = url;
    button.textContent = label;
    button.classList.remove('button-disabled');
    button.removeAttribute('aria-disabled');
  };
  const setText = (id, value) => { document.getElementById(id).textContent = value; };
  fetch('https://api.github.com/repos/' + repo + '/releases/tags/' + tag, { cache: 'no-store' })
    .then(r => { if (!r.ok) throw new Error('release unavailable'); return r.json(); })
    .then(release => {
      const marker = (release.body || '').match(/<!-- CCI_PACK_METADATA_BASE64:([A-Za-z0-9+/=]+) -->/);
      if (!marker || release.draft || release.tag_name !== tag) throw new Error('release metadata unavailable');
      const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(marker[1]), c => c.charCodeAt(0))));
      if (![data.version, data.minecraft, data.neoforge].every(validVersion) || data.zipName !== 'CCI-Client-' + data.version + '.zip') throw new Error('invalid version');
      const expected = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + data.zipName;
      const asset = release.assets.find(a => a.name === data.zipName && a.browser_download_url === expected && a.size === data.size && a.state === 'uploaded');
      if (!asset) throw new Error('archive not available');
      enable(asset.browser_download_url, 'Download client ZIP · ' + data.version);
      status.textContent = 'Minecraft ' + data.minecraft + ' · NeoForge ' + data.neoforge + ' · ' + (data.size / 1048576).toFixed(1) + ' MiB';
      setText('manual-loader', data.neoforge + ' for Minecraft ' + data.minecraft);
      setText('launcher-pack-version', 'Season 5 modpack ' + data.version);
      const history = data.history.filter(x => validVersion(x.version) && typeof x.notes === 'string');
      const latest = history.find(x => x.version === data.version);
      if (latest) {
        setText('manual-current-notes', latest.notes);
        document.getElementById('manual-latest-notes').hidden = false;
      }
      const list = document.getElementById('manual-history-list');
      for (const entry of history) {
        const section = document.createElement('section');
        const title = document.createElement('h3');
        title.className = 'section-title compact-title';
        title.textContent = entry.version + (entry.version === data.version ? ' (current)' : '');
        const notes = document.createElement('p');
        notes.className = 'link-text';
        notes.style.whiteSpace = 'pre-wrap';
        notes.textContent = entry.notes;
        section.append(title, notes);
        list.append(section);
      }
      const details = document.getElementById('manual-history');
      details.querySelector('summary').textContent = 'All modpack changelogs (' + history.length + ')';
      details.hidden = false;
    })
    .catch(() => {
      enable(releaseUrl, 'View current client ZIP on GitHub');
      status.textContent = 'If the current ZIP is available, you can download it directly from the release page, which also contains all changelogs.';
    });
})();
