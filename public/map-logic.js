document.addEventListener('DOMContentLoaded', () => {
    // Check for URL Parameters to center the map on a specific point.
    const urlParams = new URLSearchParams(window.location.search);
    const targetLat = parseFloat(urlParams.get('lat'));
    const targetLon = parseFloat(urlParams.get('lon'));
    const targetZoom = parseInt(urlParams.get('zoom'), 10) || 17; // Default to a close zoom
    const targetQID = urlParams.get('qid');

    // Use URL params if they exist, otherwise use the default view.
    const initialView = (targetLat && targetLon) ? [targetLat, targetLon] : [32.818, 34.988];
    const initialZoom = (targetLat && targetLon) ? targetZoom : 10;

    const map = L.map('map').setView(initialView, initialZoom);
    
    // Layer group to hold all markers, so we can clear them easily.
    const markersLayer = L.layerGroup().addTo(map);

    map.on('moveend', function() {
        const center = map.getCenter();
        const zoom = map.getZoom();
        const urlParams = new URLSearchParams(window.location.search);
        urlParams.set('lat', center.lat.toFixed(5));
        urlParams.set('lon', center.lng.toFixed(5));
        urlParams.set('zoom', zoom);
        const newUrl = `${window.location.pathname}?${urlParams.toString()}`;
        window.history.replaceState({}, '', newUrl);
    });
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    const sparqlEndpoint = 'https://query.bahaidata.org/proxy/sparql';
    
    // Base SPARQL query with a placeholder for filters.
    const baseSparqlQuery = `
        SELECT ?item ?itemLabel ?coords ?bahaipedia_link ?bahaimedia_link ?atlas_page WHERE {
          ?item wdt:P20 ?coords.
          /* FILTER_PLACEHOLDER */
          OPTIONAL { ?item wdt:P60 ?atlas_page. }
          OPTIONAL { ?bahaipedia_link schema:about ?item; schema:isPartOf <https://bahaipedia.org/>. }
          OPTIONAL { ?bahaimedia_link schema:about ?item; schema:isPartOf <https://bahai.media/>. }
          SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }
        }
    `;

    function buildSparqlQuery(selectedQids = [], includeUnlinked = false) {
        const hasClasses = Array.isArray(selectedQids) && selectedQids.length > 0;
        const qidsLiteral = hasClasses ? selectedQids.map(q => `wd:${q}`).join(' ') : '';

        if (includeUnlinked) {
            const filterClause = hasClasses ? `?item wdt:P12 ?class. VALUES ?class { ${qidsLiteral} }` : '';
            return baseSparqlQuery.replace('/* FILTER_PLACEHOLDER */', filterClause).trim();
        }

        const innerDriver = hasClasses
            ? `VALUES ?class { ${qidsLiteral} }
    ?item wdt:P12 ?class;
          wdt:P20 ?coords.
    ?sl schema:about ?item;
        schema:isPartOf ?site.
    FILTER(?site IN (<https://bahaipedia.org/>, <https://bahai.media/>))`
            : `VALUES ?site { <https://bahaipedia.org/> <https://bahai.media/> }
    ?sl schema:isPartOf ?site;
        schema:about ?item.
    ?item wdt:P20 ?coords.`;

        return `SELECT ?item ?itemLabel ?coords ?bahaipedia_link ?bahaimedia_link ?atlas_page WITH {
  SELECT ?item ?coords
         (MAX(?bp) AS ?bahaipedia_link)
         (MAX(?bm) AS ?bahaimedia_link)
         (SAMPLE(?ap) AS ?atlas_page)
  WHERE {
    hint:Query hint:optimizer "None".
    ${innerDriver}
    BIND(IF(?site = <https://bahaipedia.org/>, ?sl, ?unboundBp) AS ?bp)
    BIND(IF(?site = <https://bahai.media/>, ?sl, ?unboundBm) AS ?bm)
    OPTIONAL { ?item wdt:P60 ?ap. }
  }
  GROUP BY ?item ?coords
} AS %linked WHERE {
  INCLUDE %linked
  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }
}`;
    }

    let activeAbortController = null;

    function addBindingMarker(item) {
        const coordsString = item.coords?.value;
        if (!coordsString) return null;

        const match = coordsString.match(/Point\(([-\d\.]+) ([-\d\.]+)\)/);
        if (!match) return null;

        const lon = parseFloat(match[1]);
        const lat = parseFloat(match[2]);

        const customIcon = getIconForSitelinks(item);

        let popupContent = `<b>${item.itemLabel?.value || 'No label'}</b>`;
        if (item.bahaipedia_link?.value) {
            popupContent += `<br><a href="${item.bahaipedia_link.value}" target="_blank">Bahaipedia Article</a>`;
        }
        if (item.atlas_page?.value) {
            popupContent += `<br><a href="https://bahai.media/${item.atlas_page.value}" target="_blank">Bahai.media Atlas Entry</a>`;
        }
        if (item.bahaimedia_link?.value) {
            popupContent += `<br><a href="${item.bahaimedia_link.value}" target="_blank">Bahai.media Category</a>`;
        }

        const marker = L.marker([lat, lon], { icon: customIcon })
            .bindPopup(popupContent);

        markersLayer.addLayer(marker);
        return marker;
    }

    // --- Main function to fetch and draw markers ---
    // This can be called anytime we need to refresh the map data.
    function fetchAndDrawMarkers(sparqlQuery) {
        if (activeAbortController) {
            activeAbortController.abort();
        }
        activeAbortController = new AbortController();
        const signal = activeAbortController.signal;

        // Clear existing markers before drawing new ones.
        markersLayer.clearLayers();
        
        // Display a loading message or spinner can be added here.
        const statusEl = document.getElementById('map-status');
        if (statusEl) {
            statusEl.textContent = 'Loading markers…';
        }

        fetch(sparqlEndpoint, {
            method: 'POST',
            headers: {
                'Accept': 'application/sparql-results+json',
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
            },
            body: 'query=' + encodeURIComponent(sparqlQuery),
            signal
        })
        .then(response => response.json())
        .then(data => {
            const items = data.results.bindings;
            let matchedTarget = false;
            
            items.forEach(item => {
                const marker = addBindingMarker(item);
                if (!marker) return;

                // Check if this marker's QID matches the one from the URL and open its popup.
                const currentQID = item.item.value.split('/').pop();
                if (currentQID === targetQID) {
                    matchedTarget = true;
                    marker.openPopup();
                }
            });

            if (statusEl) {
                statusEl.textContent = `Showing ${items.length.toLocaleString()} places`;
            }

            // If a specific ?qid=Q... deep link has no sitelinks and was filtered out, fetch that single item
            if (targetQID && /^Q\d+$/i.test(targetQID) && !matchedTarget) {
                const singleQ = `SELECT ?item ?itemLabel ?coords ?bahaipedia_link ?bahaimedia_link ?atlas_page WHERE {
                  VALUES ?item { wd:${targetQID.toUpperCase()} }
                  ?item wdt:P20 ?coords.
                  OPTIONAL { ?item wdt:P60 ?atlas_page. }
                  OPTIONAL { ?bahaipedia_link schema:about ?item; schema:isPartOf <https://bahaipedia.org/>. }
                  OPTIONAL { ?bahaimedia_link schema:about ?item; schema:isPartOf <https://bahai.media/>. }
                  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }
                }`;
                fetch(sparqlEndpoint, {
                    method: 'POST',
                    headers: {
                        'Accept': 'application/sparql-results+json',
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
                    },
                    body: 'query=' + encodeURIComponent(singleQ),
                    signal
                })
                .then(r => r.json())
                .then(d => {
                    (d.results?.bindings || []).forEach(b => {
                        const m = addBindingMarker(b);
                        if (m) m.openPopup();
                    });
                })
                .catch(() => {});
            }
        })
        .catch(error => {
            if (error && error.name === 'AbortError') return;
            console.error('Error fetching or processing SPARQL data:', error);
            if (statusEl) statusEl.textContent = 'Error loading markers';
            alert("An error occurred while fetching data. The SPARQL query might be invalid. Check the console for details.");
        });
    }

    // --- Configuration for filters ---
    // Add or remove items here. Key is the QID, value is the display label.
    const filterConfig = {
        'Q545': 'GeoLocation - country or territory',
        'Q6932': 'GeoLocation - state/province',
        'Q6780': 'GeoLocation - locality/city/town',
        'Q6828': 'House of Worship - continental',
        'Q6835': 'House of Worship - national',
        'Q6841': 'House of Worship - local',
        'Q6860': "Organizations - Bahá'í-inspired",
        'Q5791': "Schools - Bahá'í-inspired",
        'Q5152': 'Schools - Community/tutorial',
        'Q6848': 'Schools - Universities'
    };
    
    // --- Custom Leaflet Control for Legend, Filters, and Query Editor ---
    const MapControl = L.Control.extend({
        onAdd: function(map) {
            const container = L.DomUtil.create('div', 'map-controls');
            L.DomEvent.disableClickPropagation(container); // Prevents map clicks when interacting with the control

            const statusBar = L.DomUtil.create('div', 'map-status', container);
            statusBar.id = 'map-status';
            statusBar.innerText = 'Loading markers…';

            // 1. Legend Section (expanded by default)
            const legendDetails = L.DomUtil.create('details', '', container);
            legendDetails.open = true;
            const legendSummary = L.DomUtil.create('summary', '', legendDetails);
            legendSummary.innerText = 'Legend';
            const legendContent = L.DomUtil.create('div', '', legendDetails);
            
            const legendItems = [
                { icon: bothIcon, text: 'Bahaipedia & Bahai.media' },
                { icon: bahaipediaIcon, text: 'Bahaipedia only' },
                { icon: bahaimediaIcon, text: 'Bahai.media only' },
                { icon: defaultIcon, text: 'No specific links (off by default)' }
            ];
            
            legendItems.forEach(item => {
                const legendItem = L.DomUtil.create('div', 'legend-item', legendContent);
                legendItem.innerHTML = `<img src="${item.icon.options.iconUrl}"><span>${item.text}</span>`;
            });

            // 2. Filter Section (expanded by default)
            const filterDetails = L.DomUtil.create('details', '', container);
            filterDetails.open = true;
            const filterSummary = L.DomUtil.create('summary', '', filterDetails);
            filterSummary.innerText = 'Filter';
            const filterContent = L.DomUtil.create('div', '', filterDetails);

            const unlinkedWrap = L.DomUtil.create('div', 'filter-item filter-unlinked-toggle', filterContent);
            unlinkedWrap.innerHTML = '<label><input type="checkbox" id="include-unlinked-checkbox"> Include items with no sitelinks</label>';

            const classLabel = L.DomUtil.create('div', 'filter-subheading', filterContent);
            classLabel.innerText = 'Show items matching:';

            const filterCheckboxes = L.DomUtil.create('div', '', filterContent);
            Object.entries(filterConfig).forEach(([qid, label]) => {
                const checkboxItem = L.DomUtil.create('div', 'filter-item', filterCheckboxes);
                checkboxItem.innerHTML = `<label><input type="checkbox" class="class-filter-cb" value="${qid}"> ${label}</label>`;
            });

            const refreshFilteredMarkers = () => {
                const checked = filterCheckboxes.querySelectorAll('input.class-filter-cb:checked');
                const selectedQids = Array.from(checked).map(cb => cb.value);
                const includeUnlinked = Boolean(document.getElementById('include-unlinked-checkbox')?.checked);
                const newQuery = buildSparqlQuery(selectedQids, includeUnlinked);
                document.getElementById('sparql-query-textarea').value = newQuery; // Update custom query box
                fetchAndDrawMarkers(newQuery);
            };

            filterCheckboxes.addEventListener('change', refreshFilteredMarkers);
            unlinkedWrap.addEventListener('change', refreshFilteredMarkers);


            // 3. Custom SPARQL Query Section (collapsed by default)
            const queryDetails = L.DomUtil.create('details', '', container);
            const querySummary = L.DomUtil.create('summary', '', queryDetails);
            querySummary.innerText = 'Custom SPARQL Query';
            const queryContent = L.DomUtil.create('div', '', queryDetails);

            const queryTextarea = L.DomUtil.create('textarea', '', queryContent);
            queryTextarea.id = 'sparql-query-textarea';
            queryTextarea.value = buildSparqlQuery([], false);

            const queryButton = L.DomUtil.create('button', '', queryContent);
            queryButton.innerText = 'Run Query';
            queryButton.onclick = () => {
                fetchAndDrawMarkers(queryTextarea.value);
            };

            return container;
        }
    });

    // Add the new control to the top right of the map
    new MapControl({ position: 'topright' }).addTo(map);

    // Initial data load
    const initialQuery = buildSparqlQuery([], false);
    fetchAndDrawMarkers(initialQuery);
});


// --- Helper functions for icons (unchanged)
const iconOptions = { iconSize: [70, 90], iconAnchor: [35, 90], popupAnchor: [0, -90] };

const bahaipediaIcon = L.icon({ iconUrl: 'https://file.bahai.media/8/80/Pedia-Map-Icon.png', ...iconOptions });
const bahaimediaIcon = L.icon({ iconUrl: 'https://file.bahai.media/b/b4/Media-Map-Icon.png', ...iconOptions });
const bothIcon = L.icon({ iconUrl: 'https://file.bahai.media/7/76/PediaMedia-Map-Icon.png', ...iconOptions });
const defaultIcon = L.icon({ iconUrl: 'https://file.bahai.media/9/95/Default-Map-Icon.png', ...iconOptions });

function getIconForSitelinks(item) {
    const hasBahaipedia = item.bahaipedia_link?.value;
    const hasBahaimedia = item.bahaimedia_link?.value;

    if (hasBahaipedia && hasBahaimedia) {
        return bothIcon;
    } else if (hasBahaipedia) {
        return bahaipediaIcon;
    } else if (hasBahaimedia) {
        return bahaimediaIcon;
    } else {
        return defaultIcon;
    }
}
