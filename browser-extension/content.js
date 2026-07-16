"use strict";
// You Are Covered - Chrome Extension Content Script
console.log('[You Are Covered Extension] Content script successfully loaded.');
const currentOrigin = window.location.origin;
// Helper to determine if we are on the companion web-app
function isWebAppPage() {
    return (currentOrigin.includes('localhost') ||
        currentOrigin.includes('run.app') ||
        currentOrigin.includes('you-are-covered'));
}
if (isWebAppPage()) {
    console.log('[You Are Covered Extension] Running inside the You Are Covered Web App page.');
    // Signal back to the web app that the extension is active
    const signalInstalled = () => {
        document.documentElement.dataset.ycExtensionInstalled = 'true';
        window.dispatchEvent(new CustomEvent('yc-extension-installed'));
    };
    // Signal immediately and also on intervals/loads
    signalInstalled();
    setInterval(signalInstalled, 1000);
    // OPTION A: Periodically scan for the hidden active token element
    setInterval(() => {
        const tokenEl = document.getElementById('yc-active-token');
        if (tokenEl) {
            const token = tokenEl.getAttribute('data-token');
            const repo = tokenEl.getAttribute('data-repo');
            if (token && repo) {
                chrome.storage.local.get(['tokens'], (result) => {
                    const tokens = result.tokens || {};
                    if (tokens[repo.toLowerCase()] !== token) {
                        tokens[repo.toLowerCase()] = token;
                        // Also store the active companion host so we know where to fetch the API from!
                        chrome.storage.local.set({
                            tokens,
                            lastActiveRepo: repo.toLowerCase(),
                            companionHost: window.location.origin
                        }, () => {
                            console.log(`[You Are Covered Extension] [Option A] Automatically grabbed and saved upload token for repo: ${repo}`);
                        });
                    }
                });
            }
        }
    }, 1000);
    // OPTION B: Listen for message transmissions from the web app
    window.addEventListener('message', (event) => {
        // Security check - only accept messages from our page
        if (event.source !== window)
            return;
        if (event.data && event.data.type === 'YC_ACTIVE_TOKEN') {
            const { repo, token } = event.data;
            if (repo && token) {
                chrome.storage.local.get(['tokens'], (result) => {
                    const tokens = result.tokens || {};
                    if (tokens[repo.toLowerCase()] !== token) {
                        tokens[repo.toLowerCase()] = token;
                        chrome.storage.local.set({
                            tokens,
                            lastActiveRepo: repo.toLowerCase(),
                            companionHost: window.location.origin
                        }, () => {
                            console.log(`[You Are Covered Extension] [Option B] Received token via postMessage for: ${repo}`);
                        });
                    }
                });
            }
        }
    });
}
else if (currentOrigin.includes('github.com')) {
    console.log('[You Are Covered Extension] Running inside GitHub.');
    // Extract repo from GitHub URL, e.g. github.com/owner/repo
    const pathParts = window.location.pathname.split('/');
    if (pathParts.length >= 3) {
        const owner = pathParts[1];
        const repoName = pathParts[2];
        const currentRepoKey = `${owner}/${repoName}`.toLowerCase();
        console.log(`[You Are Covered Extension] Detected repository context: ${currentRepoKey}`);
        // Try to get token from storage
        chrome.storage.local.get(['tokens', 'companionHost'], (result) => {
            const tokens = result.tokens || {};
            const token = tokens[currentRepoKey];
            const host = result.companionHost || 'https://you-are-covered.web.app';
            if (!token) {
                console.log(`[You Are Covered Extension] No auth token found for ${currentRepoKey}. Please sign in to the web app.`);
                return;
            }
            console.log(`[You Are Covered Extension] Found token for ${currentRepoKey}. Registering DOM observer for code highlighting...`);
            // Let's run initial highlight and set up an observer for dynamic page loads (SPAs)
            highlightGitHubCode(currentRepoKey, token, host);
            let lastPath = window.location.pathname;
            setInterval(() => {
                if (window.location.pathname !== lastPath) {
                    lastPath = window.location.pathname;
                    console.log('[You Are Covered Extension] Path changed, re-applying coverage highlights...');
                    highlightGitHubCode(currentRepoKey, token, host);
                }
            }, 2000);
        });
    }
}
// core highlighting routine
async function highlightGitHubCode(repo, token, host) {
    // Find files elements in the DOM
    // On GitHub, code diffs or file viewer lines can be identified by classes.
    // Let's identify the file path of current view
    // On a single file view: the path is available in the URL or page headers.
    // In a PR diff view: there are multiple file blocks with headers.
    const fileBlocks = document.querySelectorAll('.js-file');
    if (fileBlocks.length === 0) {
        // Single file view backup
        const fileHeader = document.querySelector('.final-path');
        if (fileHeader) {
            const filePath = fileHeader.textContent || '';
            if (filePath) {
                console.log(`[You Are Covered Extension] Single file view: ${filePath}`);
                await highlightFileBlock(document.body, repo, token, host, filePath);
            }
        }
        return;
    }
    console.log(`[You Are Covered Extension] Found ${fileBlocks.length} file blocks on page.`);
    for (const block of Array.from(fileBlocks)) {
        const fileHeaderEl = block.querySelector('.link-gray-dark, [data-path]');
        let filePath = '';
        if (fileHeaderEl) {
            filePath = fileHeaderEl.getAttribute('data-path') || fileHeaderEl.textContent?.trim() || '';
        }
        if (filePath) {
            console.log(`[You Are Covered Extension] File block path: ${filePath}`);
            await highlightFileBlock(block, repo, token, host, filePath);
        }
    }
}
async function highlightFileBlock(container, repo, token, host, file) {
    try {
        // Call our Web App API to get coverage data
        const apiEndpoint = `${host}/api/coverage?repo=${encodeURIComponent(repo)}&file=${encodeURIComponent(file)}`;
        console.log(`[You Are Covered Extension] Fetching coverage details from: ${apiEndpoint}`);
        const res = await fetch(apiEndpoint, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        if (!res.ok) {
            console.log(`[You Are Covered Extension] No coverage found for file: ${file} (HTTP ${res.status})`);
            return;
        }
        const data = await res.json();
        if (!data.hasCoverage || !data.lines) {
            console.log(`[You Are Covered Extension] Coverage unavailable for ${file}`);
            return;
        }
        console.log(`[You Are Covered Extension] Highlight data loaded for ${file}. Highlighting lines...`);
        // Highlight the lines in the DOM
        // GitHub diff lines have row numbers. We find rows and check the line numbers.
        const rows = container.querySelectorAll('tr');
        rows.forEach((row) => {
            // Find the line number
            let lineNumText = '';
            // In diff view: td with class .blob-num-addition or .blob-num-deletion or data-line-number
            const numTd = row.querySelector('.blob-num-addition, .blob-num-deletion, [data-line-number]');
            if (numTd) {
                lineNumText = numTd.getAttribute('data-line-number') || numTd.textContent?.trim() || '';
            }
            if (lineNumText) {
                const lineNum = parseInt(lineNumText, 10);
                if (!isNaN(lineNum) && data.lines[lineNum.toString()] !== undefined) {
                    const hitCount = data.lines[lineNum.toString()];
                    // Apply highlights to the code cells (td with .blob-code)
                    const codeTd = row.querySelector('.blob-code-inner, .blob-code');
                    if (codeTd) {
                        const htmlCodeTd = codeTd;
                        if (hitCount > 0) {
                            htmlCodeTd.style.backgroundColor = 'rgba(34, 197, 94, 0.15)'; // green (covered)
                            htmlCodeTd.style.borderLeft = '3px solid rgb(34, 197, 94)';
                        }
                        else {
                            htmlCodeTd.style.backgroundColor = 'rgba(239, 68, 68, 0.15)'; // red (uncovered)
                            htmlCodeTd.style.borderLeft = '3px solid rgb(239, 68, 68)';
                        }
                    }
                }
            }
        });
    }
    catch (error) {
        console.error(`[You Are Covered Extension] Failed to highlight file ${file}:`, error);
    }
}
