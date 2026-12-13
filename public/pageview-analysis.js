document.addEventListener('DOMContentLoaded', () => {
    const websiteSelect = document.getElementById('website-select');
    const titleInput = document.getElementById('title-input');
    const autocompleteList = document.getElementById('autocomplete-list');
    const chartCanvas = document.getElementById('pageview-chart');
    const selectedTitlesContainer = document.getElementById('selected-titles-container');

    const fromMonthSelect = document.getElementById('from-month-select');
    const fromYearSelect = document.getElementById('from-year-select');
    const toMonthSelect = document.getElementById('to-month-select');
    const toYearSelect = document.getElementById('to-year-select');

    let selectedTitles = [];
    let chart;

    // Display selected titles with remove buttons
    const displaySelectedTitles = () => {
        selectedTitlesContainer.innerHTML = ''; // Clear previous entries

        selectedTitles.forEach(title => {
            const titleItem = document.createElement('div');
            titleItem.textContent = title;

            const removeButton = document.createElement('button');
            removeButton.textContent = 'Remove';
            removeButton.addEventListener('click', () => removeTitle(title));

            titleItem.appendChild(removeButton);
            selectedTitlesContainer.appendChild(titleItem);
        });
    };

    let inPopstate = false;
    const defaults = {
        website: websiteSelect.value,
        fromYear: fromYearSelect.value,
        fromMonth: fromMonthSelect.value,
        toYear: toYearSelect.value,
        toMonth: toMonthSelect.value
    };

    const updateURL = () => {
        if (inPopstate) return;
        const params = new URLSearchParams();
        const domainName = websiteSelect.options[websiteSelect.selectedIndex]?.text?.trim();
        if (domainName) {
            params.set('website', domainName);
        }
        if (selectedTitles.length > 0) {
            params.set('titles', JSON.stringify(selectedTitles));
        }
        params.set('from_year', fromYearSelect.value);
        params.set('from_month', fromMonthSelect.value);
        params.set('to_year', toYearSelect.value);
        params.set('to_month', toMonthSelect.value);
        const nextUrl = `${location.pathname}?${params.toString()}`;
        if (nextUrl !== `${location.pathname}${location.search}`) {
            window.history.pushState({}, '', nextUrl);
        }
    };

    // Function to fetch autocomplete suggestions
    const fetchAutocomplete = async (term) => {
        const params = new URLSearchParams({
            term: term,
            website_id: websiteSelect.value
        });

        const response = await fetch(`/api/search-titles?${params}`);
        return await response.json();
    };

    // Function to fetch hits data for selected titles
    const fetchHitsData = async () => {
        if (selectedTitles.length === 0) return [];

        const params = new URLSearchParams({
            website_id: websiteSelect.value,
            titles: JSON.stringify(selectedTitles),
            from_year: fromYearSelect.value,
            from_month: fromMonthSelect.value,
            to_year: toYearSelect.value,
            to_month: toMonthSelect.value
        });

        const response = await fetch(`/api/pageview-data?${params}`);
        return await response.json();
    };

    // Function to render the chart
    const renderChart = async () => {
        const data = await fetchHitsData();

        // Process data into datasets
        const datasets = [];
        const labelsSet = new Set();

        // Organize data by title
        const dataByTitle = {};
        data.forEach(d => {
            const dateLabel = `${d.year}-${String(d.month).padStart(2, '0')}`;
            labelsSet.add(dateLabel);

            if (!dataByTitle[d.url]) dataByTitle[d.url] = {};
            dataByTitle[d.url][dateLabel] = d.hits;
        });

        const labels = Array.from(labelsSet).sort();

        // Create datasets for each title
        Object.keys(dataByTitle).forEach((title, index) => {
            const datasetData = labels.map(label => dataByTitle[title][label] || 0);
            const lineColor = getColor(index);

            datasets.push({
                label: title,
                data: datasetData,
                fill: false,
                borderColor: lineColor,
                backgroundColor: lineColor,
                borderWidth: 2.3,
                pointRadius: 3,
                pointHoverRadius: 5,
                tension: 0.25
            });
        });

        // Calculate total hits and monthly average
        let totalHits = data.reduce((sum, d) => sum + d.hits, 0);

        // Calculate the number of months in the selected range
        const monthsDiff = (toYearSelect.value - fromYearSelect.value) * 12 + (toMonthSelect.value - fromMonthSelect.value) + 1;
        const monthlyAverage = totalHits / monthsDiff;

        // Update the "Data" table
        document.getElementById('total-pageviews').textContent = totalHits.toLocaleString();
        document.getElementById('monthly-average').textContent = Number(monthlyAverage.toFixed(2)).toLocaleString();
        
        // Destroy existing chart if it exists
        if (chart) chart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const tickColor = isDark ? '#94a3b8' : '#475569';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.07)';

        // Render new chart
        chart = new Chart(chartCanvas, {
            type: 'line',
            data: {
                labels: labels,
                datasets: datasets
            },
            options: {
                responsive: true,
                interaction: {
                    mode: 'index',
                    intersect: false
                },
                plugins: {
                    tooltip: {
                        mode: 'index',
                        intersect: false
                    },
                    legend: {
                        display: true,
                        labels: { color: tickColor, font: { family: 'Inter, sans-serif', size: 12 } }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: tickColor },
                        grid: { color: gridColor },
                        title: {
                            display: true,
                            text: 'Month',
                            color: tickColor
                        }
                    },
                    y: {
                        ticks: { color: tickColor },
                        grid: { color: gridColor },
                        title: {
                            display: true,
                            text: 'Hits',
                            color: tickColor
                        },
                        beginAtZero: true
                    }
                }
            }
        });

        // Update the details table
        updateDetailsTable(data, monthsDiff);
    };

    const selectOptionMatch = (selectEl, rawVal, fallbackVal) => {
        if (!rawVal) {
            selectEl.value = fallbackVal;
            return false;
        }
        const needle = String(rawVal).trim().toLowerCase();
        const normInt = String(parseInt(rawVal, 10));
        for (const opt of selectEl.options) {
            if (
                opt.value.toLowerCase() === needle ||
                opt.text.trim().toLowerCase() === needle ||
                opt.value === normInt
            ) {
                selectEl.value = opt.value;
                return true;
            }
        }
        selectEl.value = fallbackVal;
        return false;
    };

    const applyStateFromURL = () => {
        const params = new URLSearchParams(window.location.search);
        const websiteParam = params.get('website') || params.get('website_id');
        let titles = [];
        try {
            const parsed = JSON.parse(params.get('titles') || '[]');
            if (Array.isArray(parsed)) titles = parsed;
        } catch {}

        const matchedWebsite = selectOptionMatch(websiteSelect, websiteParam, defaults.website);
        selectOptionMatch(fromYearSelect, params.get('from_year'), defaults.fromYear);
        selectOptionMatch(fromMonthSelect, params.get('from_month'), defaults.fromMonth);
        selectOptionMatch(toYearSelect, params.get('to_year'), defaults.toYear);
        selectOptionMatch(toMonthSelect, params.get('to_month'), defaults.toMonth);

        selectedTitles = titles;
        displaySelectedTitles();

        const hasExplicitState = Boolean(matchedWebsite || titles.length > 0);
        if (titles.length > 0) {
            renderChart();
        } else {
            if (chart) chart.destroy();
            document.getElementById('total-pageviews').textContent = '';
            document.getElementById('monthly-average').textContent = '';
            const tbody = document.querySelector('#details-table tbody');
            if (tbody) tbody.innerHTML = '';
        }
        return hasExplicitState;
    };

    // Apply state on page load
    const hasInitialUrlState = applyStateFromURL();

    // Fetch and render default data when the page loads with no explicit URL params
    const fetchAndRenderDefaultData = async () => {
        if (!hasInitialUrlState && selectedTitles.length === 0) {
            selectOptionMatch(websiteSelect, 'bahaipedia.org', defaults.website);
            const defaultTitles = ['Nine Year Plan (2022-2031)']; 
            const currentYear = new Date().getFullYear();
            const currentMonth = new Date().getMonth() + 1;

            // Set default date range to the last 12 months
            selectOptionMatch(fromYearSelect, String(currentYear - 1), defaults.fromYear);
            selectOptionMatch(fromMonthSelect, String(currentMonth), defaults.fromMonth);
            selectOptionMatch(toYearSelect, String(currentYear), defaults.toYear);
            selectOptionMatch(toMonthSelect, String(currentMonth), defaults.toMonth);

            // Set default website and titles
            selectedTitles = defaultTitles;
            displaySelectedTitles(); // Show selected titles
            await renderChart();
        }
    };

    const fetchAdditionalPageData = async (titles) => {
        const domain = websiteSelect.options[websiteSelect.selectedIndex].text;
        if (domain === 'bahai.chat') {
            return {};
        }
        const apiUrl = `https://${domain}/api.php`;

        const resultData = {};

        for (const title of titles) {
            const params = new URLSearchParams({
                action: 'query',
                format: 'json',
                titles: title,
                prop: 'info|revisions',
                inprop: 'length',
                rvprop: 'user',
                rvlimit: 'max',
                origin: '*'
            });

            const url = `${apiUrl}?${params.toString()}`;

            try {
                const response = await fetch(url);
                const data = await response.json();

                for (const pageId in data.query.pages) {
                    const page = data.query.pages[pageId];
                    // Normalize the page.title to match the format used in titlesData
                    const pageTitle = page.title.replace(/_/g, ' ');

                    // Handle revisions and editors
                    const revisions = page.revisions || [];
                    const edits = revisions.length;
                    const editorsSet = new Set(revisions.map(rev => rev.user));
                    const editors = editorsSet.size;

                    let size = 0;

                    if (page.ns === 6) {
                        // Page is in the "File" namespace
                        // Fetch imageinfo to get the file size
                        const imageParams = new URLSearchParams({
                            action: 'query',
                            format: 'json',
                            titles: page.title,
                            prop: 'imageinfo',
                            iiprop: 'size|dimensions|mime|url',
                            origin: '*'
                        });

                        const imageUrl = `${apiUrl}?${imageParams.toString()}`;
                        try {
                            const imageResponse = await fetch(imageUrl);
                            const imageData = await imageResponse.json();

                            const filePage = Object.values(imageData.query.pages)[0];
                            const info = filePage.imageinfo?.[0];
                            size = info?.size || 0;
                        } catch (error) {
                            console.error(`Failed to fetch imageinfo for title: ${page.title}`, error);
                            size = 0;
                        }
                    } else {
                        // For regular pages, use page.length
                        size = page.length || 0;
                    }

                    resultData[pageTitle] = {
                        edits,
                        editors,
                        size
                    };
                }
            } catch (error) {
                console.error(`Failed to fetch data for title: ${title}`, error);
            }
        }

        return resultData;
    };

    // Function to update the details table based on the data
    const updateDetailsTable = async (data, monthsDiff) => {
        const tbody = document.querySelector('#details-table tbody');
        tbody.innerHTML = ''; 

        const domain = websiteSelect.options[websiteSelect.selectedIndex].text;
        const isNonWikiApp = domain === 'bahai.chat';
        const titlesData = {};

        data.forEach(d => {
            // Normalize wiki d.url by replacing underscores with spaces; keep bahai.chat labels intact
            const title = isNonWikiApp ? d.url : d.url.replace(/_/g, ' ');
            if (!titlesData[title]) {
                titlesData[title] = {
                    hits: 0,
                    targetUrl: d.target_url || d.url
                };
            }
            titlesData[title].hits += d.hits;
        });

        const titles = Object.keys(titlesData);

        // Fetch additional data for the titles
        const additionalData = await fetchAdditionalPageData(titles);
        const escapeHtml = (s) => String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        titles.forEach(title => {
            const info = titlesData[title];
            const pageData = additionalData[title] || { edits: 0, editors: 0, size: 0 };

            const row = document.createElement('tr');

            // Properly format the target path for the URL
            const linkTarget = info.targetUrl || title;
            const formattedTitle = isNonWikiApp
                ? (linkTarget === '/' ? '' : linkTarget.split('/').map(seg => encodeURIComponent(seg)).join('/'))
                : encodeURIComponent(title.replace(/ /g, '_'));

            // Format the size appropriately
            let sizeInBytes = pageData.size;
            let sizeDisplay;

            if (isNonWikiApp) {
                sizeDisplay = '—';
            } else if (sizeInBytes >= 1024 * 1024) {
                // Display in MB
                let sizeInMB = sizeInBytes / (1024 * 1024);
                sizeDisplay = `${Number(sizeInMB.toFixed(2)).toLocaleString()} MB`;
            } else if (sizeInBytes >= 1024) {
                // Display in KB
                let sizeInKB = sizeInBytes / 1024;
                sizeDisplay = `${Number(sizeInKB.toFixed(2)).toLocaleString()} KB`;
            } else {
                // Display in bytes
                sizeDisplay = `${sizeInBytes.toLocaleString()} bytes`;
            }

            row.innerHTML = `
                <td><a href="https://${domain}/${domain === 'bahai9.com' ? 'wiki/' : ''}${formattedTitle}" target="_blank">${escapeHtml(title)}</a></td>
                <td>${info.hits.toLocaleString()}</td>
                <td>${Number((info.hits / monthsDiff).toFixed(2)).toLocaleString()}</td>
                <td>${isNonWikiApp ? '—' : pageData.edits}</td>
                <td>${isNonWikiApp ? '—' : pageData.editors}</td>
                <td>${sizeDisplay}</td>
            `;
            tbody.appendChild(row);
        });
    };

    // Function to generate consistent colors
    const getColor = (index) => {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const colors = isDark
            ? ['#fbbf24', '#34d399', '#f472b6', '#38bdf8', '#a78bfa', '#fb923c']
            : ['#2563eb', '#d97706', '#059669', '#e11d48', '#7c3aed', '#ea580c'];
        return colors[index % colors.length];
    };

    // Add title to the selected list and update chart
    const addTitle = (title) => {
        if (!selectedTitles.includes(title)) {
            selectedTitles.push(title);
            displaySelectedTitles();
            renderChart();
            updateURL();
        }
    };

    // Remove title from the selected list and update chart
    const removeTitle = (title) => {
        selectedTitles = selectedTitles.filter(t => t !== title);
        displaySelectedTitles();
        renderChart();
        updateURL();
    };

    // Handle autocomplete for title input
    titleInput.addEventListener('input', async () => {
        const term = titleInput.value.trim();
        autocompleteList.innerHTML = '';

        if (term.length > 0) {
            const suggestions = await fetchAutocomplete(term);
            suggestions.forEach(title => {
                const item = document.createElement('li');
                item.textContent = title;
                item.addEventListener('click', () => {
                    addTitle(title);
                    titleInput.value = '';
                    autocompleteList.innerHTML = '';
                });
                autocompleteList.appendChild(item);
            });
        }
    });

    // Handle 'Enter' key press in title input
    titleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const title = titleInput.value.trim();
            if (title) {
                addTitle(title);
                titleInput.value = '';
                autocompleteList.innerHTML = '';
            }
            e.preventDefault();
        }
    });

    // Handle website change
    websiteSelect.addEventListener('change', () => {
        selectedTitles = [];
        titleInput.value = '';
        autocompleteList.innerHTML = '';
        if (chart) chart.destroy();
        displaySelectedTitles();
        document.getElementById('total-pageviews').textContent = '';
        document.getElementById('monthly-average').textContent = '';

        // Clear the details table
        const tbody = document.querySelector('#details-table tbody');
        if (tbody) {
            tbody.innerHTML = '';
        }
    });

    // Handle date range selection
    [fromMonthSelect, fromYearSelect, toMonthSelect, toYearSelect].forEach(select => {
        select.addEventListener('change', () => {
            renderChart();
        });
    });

    // Event listeners for URL update
    websiteSelect.addEventListener('change', updateURL);
    titleInput.addEventListener('blur', updateURL);
    [fromMonthSelect, fromYearSelect, toMonthSelect, toYearSelect].forEach(select => {
        select.addEventListener('change', updateURL);
    });

    window.addEventListener('popstate', () => {
        inPopstate = true;
        const hadState = applyStateFromURL();
        if (!hadState) {
            fetchAndRenderDefaultData();
        }
        inPopstate = false;
    });

    window.addEventListener('dbr:themechange', () => {
        if (selectedTitles.length > 0) {
            renderChart();
        }
    });

    // Initialize the chart with default data
    fetchAndRenderDefaultData();
});
