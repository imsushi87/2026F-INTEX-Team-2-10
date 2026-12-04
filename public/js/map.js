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
  var filters = document.querySelector('.map-filters');
  var boxes = Array.from(filters.querySelectorAll('input'));
  var locations = Array.from(document.querySelectorAll('#site-list li'));
  var count = document.getElementById('location-count');
  var empty = document.getElementById('location-empty');
  var map, markers = [];
  // Filters are wired up before checking for Leaflet, so the list can still be filtered
  // even when the map library never arrives.

  // Add or remove markers and list items to match the ticked pillar boxes.
  function applyFilters() {
    var active = new Set(boxes.filter(function (box) { return box.checked; }).map(function (box) { return box.value; }));
    var visible = 0;
    locations.forEach(function (item) {
      item.hidden = !active.has(item.dataset.pillar);
      if (!item.hidden) visible++;
    });
    count.textContent = visible + (visible === 1 ? ' location shown' : ' locations shown');
    empty.hidden = visible > 0;
    markers.forEach(function (marker) {
      if (active.has(marker.site.pillar)) marker.addTo(map); else marker.remove();
    });
    document.getElementById('map-panel').hidden = true;
  }
  filters.hidden = false;
  boxes.forEach(function (box) { box.addEventListener('change', applyFilters); });

  function showMapFallback() {
    mapEl.parentNode.hidden = true;
    document.getElementById('map-unavailable').hidden = false;
  }
  // Leaflet loads from a CDN with defer; if it is blocked or timed out, L is undefined.
  if (typeof L === 'undefined') { showMapFallback(); return; }

  // Projects, businesses and pillars the server embedded in the page as JSON
  // (built from approved field entries), so the map needs no extra request.
  var data = JSON.parse(dataEl.textContent);
  // Same hex values as PIN_COLORS in routes/public.js, so the home teaser and this map match.
  var colors = { blue: '#1d5fa6', green: '#2f6e45', gold: '#e8c547' };
  var pillarBySlug = {};
  data.pillars.forEach(function (p) { pillarBySlug[p.slug] = p; });

  // Centre on the Solomon Islands; tiles are only requested for what's on screen.
  mapEl.parentNode.hidden = false;
  // scrollWheelZoom off: otherwise scrolling down the page gets trapped zooming the map.
  map = L.map(mapEl, { scrollWheelZoom: false }).setView([-9.3, 159.6], 7);
  // Three tile errors in a row means the tile server is unreachable, so swap to the list
  // instead of showing a grey box. A successful tile resets the count (one bad tile is normal).
  var tileFailures = 0;
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).on('tileerror', function () {
    if (++tileFailures === 3) showMapFallback();
  }).on('tileload', function () {
    tileFailures = 0;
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
      // Photo already passed the consent check on the server; lazy so it only downloads when opened.
      var img = document.createElement('img'); img.src = site.photo; img.alt = site.photoAlt || ''; img.loading = 'lazy'; panel.appendChild(img);
    }
    var tag = document.createElement('p'); tag.className = 'eyebrow'; tag.textContent = p.name; panel.appendChild(tag);
    var h = document.createElement('h2'); h.textContent = site.name; panel.appendChild(h);
    var where = document.createElement('p'); where.className = 'site-meta'; where.textContent = site.province; panel.appendChild(where);
    var d = document.createElement('p'); d.textContent = site.detail; panel.appendChild(d);
    var r = document.createElement('p'); r.className = 'site-status'; r.textContent = site.result; panel.appendChild(r);
    var source = document.createElement('p');
    source.className = 'site-meta location-source';
    source.textContent = site.reviewedDate ? 'Field location approved ' + site.reviewedLabel : 'General location';
    panel.appendChild(source);
    var reportLink = document.createElement('a');
    reportLink.className = 'text-link';
    reportLink.href = site.href;
    reportLink.textContent = 'View location report';
    panel.appendChild(reportLink);
    panel.hidden = false;
  }

  // Sites with no GPS yet stay in the list but get no pin, rather than a pin in the wrong place.
  // Gold pins get a black outline because white on gold fails contrast.
  markers = data.sites.filter(function (site) {
    return site.lat != null && site.lng != null;
  }).map(function (site) {
    var m = L.circleMarker([site.lat, site.lng], {
      radius: 10, weight: 3, color: pillarBySlug[site.pillar].color === 'gold' ? '#000' : '#fff', fillColor: colors[pillarBySlug[site.pillar].color], fillOpacity: 1,
    }).bindTooltip(site.name);
    m.on('click', function () { showPanel(site); });
    m.site = site;
    return m;
  });
  applyFilters();
})();
