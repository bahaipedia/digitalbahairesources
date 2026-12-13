/* Shareable URL state sync (?website=bahai.chat&server=...&year=2026&month=12&metric=...) */
document.addEventListener('DOMContentLoaded', () => {
    const websiteSelect = document.getElementById('website-select');
    const serverSelect = document.getElementById('server-select');
    const yearSelect = document.getElementById('year-select');
    const monthSelect = document.getElementById('month-select');
    const metricSelect = document.getElementById('metric-select');

    const defaults = {
        website: websiteSelect.value,
        server: serverSelect.value,
        year: yearSelect.value,
        month: monthSelect.value,
        metric: metricSelect ? metricSelect.value : 'unique_visitors'
    };

    const selectByLabelOrValue = (selectEl, rawVal, fallbackVal) => {
        if (!selectEl) return;
        if (!rawVal) {
            selectEl.value = fallbackVal;
            return;
        }
        const needle = String(rawVal).trim().toLowerCase();
        for (const opt of selectEl.options) {
            if (opt.value.toLowerCase() === needle || opt.text.trim().toLowerCase() === needle) {
                selectEl.value = opt.value;
                return;
            }
        }
        selectEl.value = fallbackVal;
    };

    const selectNumericOption = (selectEl, rawVal, fallbackVal) => {
        if (!rawVal) {
            selectEl.value = fallbackVal;
            return;
        }
        const norm = String(parseInt(rawVal, 10));
        for (const opt of selectEl.options) {
            if (opt.value === String(rawVal) || opt.value === norm) {
                selectEl.value = opt.value;
                return;
            }
        }
        selectEl.value = fallbackVal;
    };

    const applyUrlToControls = () => {
        const params = new URLSearchParams(window.location.search);
        selectByLabelOrValue(
            websiteSelect,
            params.get('website') || params.get('website_id'),
            defaults.website
        );
        selectByLabelOrValue(
            serverSelect,
            params.get('server') || params.get('server_id'),
            defaults.server
        );
        selectNumericOption(yearSelect, params.get('year'), defaults.year);
        selectNumericOption(monthSelect, params.get('month'), defaults.month);
        if (metricSelect) {
            selectByLabelOrValue(metricSelect, params.get('metric'), defaults.metric);
        }
    };

    let inPopstate = false;
    const syncOverviewQuery = () => {
        if (inPopstate) return;
        const next = new URLSearchParams();
        if (websiteSelect.value !== 'all') {
            next.set('website', websiteSelect.options[websiteSelect.selectedIndex].text.trim());
        }
        if (serverSelect.value !== 'all') {
            next.set('server', serverSelect.options[serverSelect.selectedIndex].text.trim());
        }
        next.set('year', yearSelect.value);
        next.set('month', monthSelect.value);
        if (metricSelect && metricSelect.value !== 'unique_visitors') {
            next.set('metric', metricSelect.value);
        }
        const qs = next.toString();
        const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
        if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
            window.history.pushState({}, '', nextUrl);
        }
    };

    applyUrlToControls();

    [websiteSelect, serverSelect, yearSelect, monthSelect, metricSelect]
        .filter(Boolean)
        .forEach(sel => sel.addEventListener('change', syncOverviewQuery));

    window.addEventListener('popstate', () => {
        inPopstate = true;
        applyUrlToControls();
        window.dispatchEvent(new Event('traffic-overview:refresh'));
        inPopstate = false;
    });
});

/* Build the dynamic headers */
document.addEventListener('DOMContentLoaded', () => {
    const monthSelect = document.getElementById('month-select');
    const yearSelect = document.getElementById('year-select');
    const summarySection = document.getElementById('traffic-summary');
    const summaryHeading = document.getElementById('traffic-summary-heading');
    const monthNames = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"
    ];

    const isCurrentMonthSelected = () => {
        if (!summarySection) return false;
        return (
            String(yearSelect.value) === String(summarySection.dataset.currentYear) &&
            String(monthSelect.value) === String(summarySection.dataset.currentMonth)
        );
    };

    const updateHeaders = () => {
        const selectedMonth = monthSelect.value;
        const selectedYear = yearSelect.value;

        if (summaryHeading) {
            if (isCurrentMonthSelected()) {
                summaryHeading.textContent = 'Summary for the Last 30 Days';
            } else {
                summaryHeading.textContent = `Summary for ${monthNames[selectedMonth - 1]}, ${selectedYear}`;
            }
        }

        // Update all header-month elements
        document.querySelectorAll('.header-month').forEach(element => {
            const section = element.dataset.section; // Identify the section
            if (section) {
                element.textContent = monthNames[selectedMonth - 1];
            }
        });

        // Update all header-year elements
        document.querySelectorAll('.header-year').forEach(element => {
            const section = element.dataset.section; // Identify the section
            if (section) {
                element.textContent = selectedYear;
            }
        });
    };

    // Attach event listeners
    monthSelect.addEventListener('change', updateHeaders);
    yearSelect.addEventListener('change', updateHeaders);
    window.addEventListener('traffic-overview:refresh', updateHeaders);

    // Initial update on page load
    updateHeaders();
});

/* Build Summary table */
document.addEventListener('DOMContentLoaded', () => {
    const websiteSelect = document.getElementById('website-select');
    const serverSelect = document.getElementById('server-select');
    const yearSelect = document.getElementById('year-select');
    const monthSelect = document.getElementById('month-select');
    const summarySection = document.getElementById('traffic-summary');
    const theadRow = document.getElementById('traffic-summary-thead-row');
    const tableBody = document.querySelector('#traffic-summary table tbody') || document.querySelector('table tbody');

    const isCurrentMonthSelected = () => {
        if (!summarySection) return false;
        return (
            String(yearSelect.value) === String(summarySection.dataset.currentYear) &&
            String(monthSelect.value) === String(summarySection.dataset.currentMonth)
        );
    };

    const syncSummaryColumns = (rolling30d) => {
        if (!theadRow) return;
        if (rolling30d) {
            theadRow.innerHTML = `
                <th class="header-number-visits">Number of Visits</th>
                <th class="header-pages">Pages</th>
                <th class="header-hits">Hits</th>
                <th class="header-bandwidth">Bandwidth</th>
            `;
        } else {
            theadRow.innerHTML = `
                <th class="header-unique-visitors">Unique Visitors</th>
                <th class="header-number-visits">Number of Visits</th>
                <th class="header-pages">Pages</th>
                <th class="header-hits">Hits</th>
                <th class="header-bandwidth">Bandwidth</th>
            `;
        }
    };

    const fetchData = async () => {
        const rolling30d = isCurrentMonthSelected();
        const colCount = rolling30d ? 4 : 5;
        syncSummaryColumns(rolling30d);

        const params = new URLSearchParams({
            website_id: websiteSelect.value !== 'all' ? websiteSelect.value : null,
            server_id: serverSelect.value !== 'all' ? serverSelect.value : null
        });
        if (rolling30d) {
            params.set('window', '30d');
        } else {
            params.set('year', yearSelect.value);
            params.set('month', monthSelect.value);
        }

        try {
            const response = await fetch(`/api/traffic-stats?${params}`);
            const data = await response.json();

            // Check if data is valid
            if (data && Object.keys(data).length > 0) {
                const uniqueCell = rolling30d
                    ? ''
                    : `<td>${Number(data.unique_visitors)?.toLocaleString() || 'N/A'}</td>`;
                tableBody.innerHTML = `
                    <tr>
                        ${uniqueCell}
                        <td>${Number(data.total_visits)?.toLocaleString() || 0}</td>
                        <td>${Number(data.total_pages)?.toLocaleString() || 0}</td>
                        <td>${Number(data.total_hits)?.toLocaleString() || 0}</td>
                        <td>${(Number(data.total_bandwidth) / 1024 / 1024 / 1024).toFixed(2).toLocaleString()} GB</td>
                    </tr>
                `;
            } else {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="${colCount}">No data available for the selected filters.</td>
                    </tr>
                `;
            }
        } catch (err) {
            console.error('Error fetching data:', err);
            tableBody.innerHTML = `
                <tr>
                    <td colspan="${colCount}">Error loading data. Please try again later.</td>
                </tr>
            `;
        }
    };

    // Add event listeners to dropdowns
    [websiteSelect, serverSelect, yearSelect, monthSelect].forEach(select => {
        select.addEventListener('change', fetchData);
    });
    window.addEventListener('traffic-overview:refresh', fetchData);

    // Fetch data on page load
    fetchData();
});

/* Build monthly traffic table */
document.addEventListener('DOMContentLoaded', () => {
    const websiteSelect = document.getElementById('website-select');
    const serverSelect = document.getElementById('server-select');
    const yearSelect = document.getElementById('year-select');
    const monthlyTableBody = document.querySelector('#monthly-history .monthly-history-table tbody');

    const fetchMonthlyHistory = async () => {
        const year = yearSelect.value;
        const websiteParam = websiteSelect.value !== 'all' ? websiteSelect.value : null;
        const serverParam = serverSelect.value !== 'all' ? serverSelect.value : null;

        try {
            const response = await fetch(
                `/api/monthly-history?year=${year}&website_id=${websiteParam}&server_id=${serverParam}`
            );
            const { monthly, totals } = await response.json();

            if (monthly && monthly.length > 0) {
                const rows = monthly.map(row => `
                    <tr>
                        <td>${new Date(year, row.month - 1).toLocaleString('default', { month: 'short', year: 'numeric' })}</td>
                        <td>${Number(row.unique_visitors).toLocaleString()}</td>
                        <td>${Number(row.total_visits).toLocaleString()}</td>
                        <td>${Number(row.total_pages).toLocaleString()}</td>
                        <td>${Number(row.total_hits).toLocaleString()}</td>
                        <td>${(Number(row.total_bandwidth) / 1024 / 1024 / 1024).toFixed(2)} GB</td>
                    </tr>
                `).join('');

                const totalRow = `
                    <tr class="totals-row">
                        <td>Total</td>
                        <td>${Number(totals.unique_visitors).toLocaleString()}</td>
                        <td>${Number(totals.total_visits).toLocaleString()}</td>
                        <td>${Number(totals.total_pages).toLocaleString()}</td>
                        <td>${Number(totals.total_hits).toLocaleString()}</td>
                        <td>${(Number(totals.total_bandwidth) / 1024 / 1024 / 1024).toFixed(2)} GB</td>
                    </tr>
                `;

                monthlyTableBody.innerHTML = rows + totalRow;
            } else {
                monthlyTableBody.innerHTML = `
                    <tr>
                        <td colspan="6">No data available for the selected filters.</td>
                    </tr>
                `;
            }
        } catch (err) {
            console.error('Error fetching monthly history:', err);
            monthlyTableBody.innerHTML = `
                <tr>
                    <td colspan="6">Error loading data. Please try again later.</td>
                </tr>
            `;
        }
    };

    // Fetch monthly history on changes to website, server, and year
    websiteSelect.addEventListener('change', fetchMonthlyHistory);
    serverSelect.addEventListener('change', fetchMonthlyHistory);
    yearSelect.addEventListener('change', fetchMonthlyHistory);
    window.addEventListener('traffic-overview:refresh', fetchMonthlyHistory);

    // Initial fetch
    fetchMonthlyHistory();
});

/* Build daily traffic table */
document.addEventListener('DOMContentLoaded', () => {
    const websiteSelect = document.getElementById('website-select');
    const serverSelect = document.getElementById('server-select');
    const yearSelect = document.getElementById('year-select');
    const monthSelect = document.getElementById('month-select');
    const dailyTableBody = document.querySelector('#daily-history .daily-history-table tbody');

    const fetchDailyHistory = async () => {
        const year = yearSelect.value;
        const month = monthSelect.value;
        const websiteParam = websiteSelect.value !== 'all' ? websiteSelect.value : null;
        const serverParam = serverSelect.value !== 'all' ? serverSelect.value : null;

        try {
            const response = await fetch(
                `/api/daily-history?year=${year}&month=${month}&website_id=${websiteParam}&server_id=${serverParam}`
            );
            const { daily, totals } = await response.json();

            if (daily && daily.length > 0) {
                const rows = daily.map(row => `
                    <tr>
                        <td>${row.day}</td>
                        <td>${Number(row.number_of_visits).toLocaleString()}</td>
                        <td>${Number(row.pages).toLocaleString()}</td>
                        <td>${Number(row.hits).toLocaleString()}</td>
                        <td>${(Number(row.bandwidth) / 1024 / 1024 / 1024).toFixed(2)} GB</td>
                    </tr>
                `).join('');

                const totalRow = `
                    <tr class="totals-row">
                        <td>Total</td>
                        <td>${Number(totals.number_of_visits).toLocaleString()}</td>
                        <td>${Number(totals.pages).toLocaleString()}</td>
                        <td>${Number(totals.hits).toLocaleString()}</td>
                        <td>${(Number(totals.bandwidth) / 1024 / 1024 / 1024).toFixed(2)} GB</td>
                    </tr>
                `;

                dailyTableBody.innerHTML = rows + totalRow;
            } else {
                dailyTableBody.innerHTML = `
                    <tr>
                        <td colspan="6">No data available for the selected filters.</td>
                    </tr>
                `;
            }
        } catch (err) {
            console.error('Error fetching daily history:', err);
            dailyTableBody.innerHTML = `
                <tr>
                    <td colspan="6">Error loading data. Please try again later.</td>
                </tr>
            `;
        }
    };

    // Attach event listeners to dropdowns
    [websiteSelect, serverSelect, yearSelect, monthSelect].forEach(select => {
        select.addEventListener('change', fetchDailyHistory);
    });
    window.addEventListener('traffic-overview:refresh', fetchDailyHistory);

    // Fetch data on page load
    fetchDailyHistory();
});

/* Build traffic pie charts */
document.addEventListener('DOMContentLoaded', () => {
    const metricSelect = document.getElementById('metric-select');
    const websiteChartCanvas = document.getElementById('website-chart');
    const serverChartCanvas = document.getElementById('server-chart');

    let websiteChart;
    let serverChart;

    // Fetch chart data and update charts
    const fetchChartData = async () => {
        const metric = metricSelect.value; // Get selected metric
        const params = new URLSearchParams({ metric });

        try {
            const response = await fetch(`/api/chart-data?${params}`);
            const data = await response.json();

            // Update the charts with live data
            websiteChart = updateChart(websiteChart, websiteChartCanvas, data.website, `Top 5 Websites`);
            serverChart = updateChart(serverChart, serverChartCanvas, data.server, `Servers`);
        } catch (err) {
            console.error('Error fetching chart data:', err);
        }
    };

    // Update a chart with the provided data
    const updateChart = (chart, canvas, chartData, title) => {
        if (chart) chart.destroy(); // Destroy existing chart

        if (!chartData || chartData.length === 0) {
            canvas.parentElement.innerHTML = `<p>No data available for ${title}</p>`;
            return null;
        }

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#e2e8f0' : '#0f172a';
        const mutedColor = isDark ? '#94a3b8' : '#475569';
        const borderColor = isDark ? '#131b2e' : '#ffffff';

        return new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: chartData.map(item => item.label), 
                datasets: [{
                    data: chartData.map(item => Number(item.value) || 0),
                    backgroundColor: ['#1d4ed8', '#0ea5e9', '#6366f1', '#14b8a6', '#f59e0b', '#94a3b8'],
                    borderColor: borderColor,
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true, 
                maintainAspectRatio: false,
                cutout: '62%',
                plugins: {
                    legend: {
                        position: 'right',
                        labels: { color: mutedColor, boxWidth: 12, padding: 14, font: { family: 'Inter, sans-serif', size: 12 } }
                    },
                    title: {
                        display: true,
                        text: title,
                        color: textColor,
                        font: { family: 'Plus Jakarta Sans, Inter, sans-serif', size: 14, weight: '700' },
                        padding: { bottom: 12 }
                    }
                },
                layout: {
                    padding: 8
                }
            }
        });
    };

    // Event listener for metric dropdown change
    metricSelect.addEventListener('change', fetchChartData);
    window.addEventListener('traffic-overview:refresh', fetchChartData);
    window.addEventListener('dbr:themechange', fetchChartData);

    // Initial Fetch
    fetchChartData();
});
