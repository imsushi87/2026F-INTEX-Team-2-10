/**
 * map.js — Impact Map (Leaflet + OpenStreetMap).
 * Reads site data from #map-data, draws colour-coded markers, filters by
 * pillar, and shows details in a side panel. If Leaflet failed to load
 * (offline / blocked CDN) the page keeps its plain list and hides the map.
 */
(function () {
  var mapEl = document.getElementById('map');
  var dataEl = document.getElementById('map-data');
  if (!mapEl || !dataEl) return;
  if (typeof L === 'undefined') { mapEl.parentNode.hidden = true; return; }

  // Projects, businesses and pillars the server embedded in the page as JSON
  // (built from approved field entries), so the map needs no extra request.
  var data = JSON.parse(dataEl.textContent);
  var colors = { blue: '#1d5fa6', green: '#2f6e45', gold: '#e8c547' };
  var pillarBySlug = {};
  data.pillars.forEach(function (p) { pillarBySlug[p.slug] = p; });

  // Centre on the Solomon Islands; tiles are only requested for what's on screen.
  var map = L.map(mapEl, { scrollWheelZoom: false }).setView([-9.3, 159.6], 7);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  var panel = document.getElementById('map-panel');
  // Build the panel with DOM methods (textContent), never innerHTML, so data can't inject markup.
  function showPanel(site) {
    var p = pillarBySlug[site.pillar];
    panel.replaceChildren();
    var close = document.createElement('button');
    close.type = 'button'; close.className = 'panel-close'; close.setAttribute('aria-label', 'Close details'); close.textContent = '×';
    close.onclick = function () { panel.hidden = true; };
    panel.appendChild(close);
    if (site.photo) {
      var img = document.createElement('img'); img.src = site.photo; img.alt = ''; img.loading = 'lazy'; panel.appendChild(img);
    }
    var tag = document.createElement('p'); tag.className = 'eyebrow'; tag.textContent = p.name; panel.appendChild(tag);
    var h = document.createElement('h2'); h.textContent = site.name; panel.appendChild(h);
    var where = document.createElement('p'); where.className = 'site-meta'; where.textContent = site.province; panel.appendChild(where);
    var d = document.createElement('p'); d.textContent = site.detail; panel.appendChild(d);
    var r = document.createElement('p'); r.className = 'site-status'; r.textContent = site.result; panel.appendChild(r);
    panel.hidden = false;
  }

  // One round marker per site, filled with its pillar's colour. Gold markers get a
  // black outline and the others white, so every marker has enough contrast on the map.
  var markers = data.sites.map(function (site) {
    var m = L.circleMarker([site.lat, site.lng], {
      radius: 10, weight: 3, color: pillarBySlug[site.pillar].color === 'gold' ? '#000' : '#fff', fillColor: colors[pillarBySlug[site.pillar].color], fillOpacity: 1,
    }).bindTooltip(site.name);
    m.on('click', function () { showPanel(site); });
    m.site = site;
    return m.addTo(map);
  });

  // Filters: show only checked pillars, on the map and in the list.
  var boxes = Array.prototype.slice.call(document.querySelectorAll('.map-filters input'));
  // ?pillar=education (from Our Work links) starts with just that pillar.
  var only = new URLSearchParams(location.search).get('pillar');
  if (only && pillarBySlug[only]) boxes.forEach(function (b) { b.checked = b.value === only; });

  // Add or remove markers and list items to match the ticked pillar boxes.
  function applyFilters() {
    var on = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    markers.forEach(function (m) {
      if (on.indexOf(m.site.pillar) > -1) m.addTo(map); else m.remove();
    });
    document.querySelectorAll('#site-list li').forEach(function (li) {
      li.hidden = on.indexOf(li.dataset.pillar) === -1;
    });
  }
  boxes.forEach(function (b) { b.addEventListener('change', applyFilters); });
  applyFilters();
})();
