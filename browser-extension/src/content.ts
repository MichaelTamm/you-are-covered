// You Are Covered - Chrome Extension Content Script
console.log('[You Are Covered Browser Extension] Content script successfully loaded.');

const currentOrigin = window.location.origin;

// Helper to determine if we are on the companion web-app
function isWebAppPage(): boolean {
  return (
    currentOrigin.includes('localhost') ||
    currentOrigin.includes('run.app') ||
    currentOrigin.includes('you-are-covered')
  );
}

if (isWebAppPage()) {
  console.log('[You Are Covered Browser Extension] Running inside the You Are Covered Web App page.');

  // Signal back to the web app that the browser extension is active ...
  const signalInstalled = () => {
    document.documentElement.dataset.youAreCoveredBrowserExtensionInstalled = "true";
    window.dispatchEvent(new CustomEvent('you-are-covered-browser-extension-installed'));
  };

  // Signal immediately and also on intervals/loads
  signalInstalled();
  setInterval(signalInstalled, 1019);

  // Periodically scan for the hidden active token element
  setInterval(() => {
    const tokenElement = document.getElementById('you-are-covered-active-token');
    if (tokenElement) {
      const token = tokenElement.getAttribute('data-token');
      const repo = tokenElement.getAttribute('data-repo');
      if (token && repo) {
        chrome.storage.local.get(['tokens'], (result) => {
          const tokens = (result.tokens || {}) as { [repo: string]: string };
          if (tokens[repo] !== token) {
            tokens[repo] = token;
            // Also store the active companion host so we know where to fetch the API from!
            chrome.storage.local.set({ 
              tokens,
              lastActiveRepo: repo,
              companionHost: window.location.origin
            }, () => {
              console.log(`[You Are Covered Browser Extension] Grabbed token for repo ${repo} from`, tokenElement);
            });
          }
        });
      }
    }
  }, 1087);

  // Listen for message transmissions from the web app
  window.addEventListener('message', (event) => {
    // Security check - only accept messages from our page
    if (event.source !== window) return;

    if (event.data && event.data.type === 'YOU_ARE_COVERED_ACTIVE_TOKEN') {
      const { repo, token } = event.data;
      if (repo && token) {
        chrome.storage.local.get(['tokens'], (result) => {
          const tokens = (result.tokens || {}) as { [repo: string]: string };
          if (tokens[repo] !== token) {
            tokens[repo] = token;
            chrome.storage.local.set({
              tokens,
              lastActiveRepo: repo,
              companionHost: window.location.origin
            }, () => {
              console.log(`[You Are Covered Browser Extension] Received token via postMessage for: ${repo}`);
            });
          }
        });
      }
    }
  });

} else if (currentOrigin.includes('github.com')) {
  console.log('[You Are Covered Browser Extension] Running inside GitHub.');

  // Extract repo from GitHub URL, e.g. github.com/owner/repo
  const pathParts = window.location.pathname.split('/');
  if (pathParts.length >= 3) {
    const owner = pathParts[1];
    const repoName = pathParts[2];
    const currentRepoKey = `${owner}/${repoName}`.toLowerCase();

    console.log(`[You Are Covered Browser Extension] Detected repository context: ${currentRepoKey}`);

    // Try to get token from storage
    chrome.storage.local.get(['tokens', 'companionHost'], (result) => {
      const tokens = result.tokens || {};
      const token = tokens[currentRepoKey];
      const host = result.companionHost || 'https://you-are-covered.web.app';

      if (!token) {
        console.log(`[You Are Covered Browser Extension] No auth token found for ${currentRepoKey}. Please sign in to the web app.`);
        return;
      }

      console.log(`[You Are Covered Browser Extension] Found token for ${currentRepoKey}. Registering DOM observer for code highlighting...`);
      
      // Let's run initial highlight and set up an observer for dynamic page loads (SPAs)
      highlightGitHubCode(currentRepoKey, token, host);

      let lastPath = window.location.pathname;
      setInterval(() => {
        if (window.location.pathname !== lastPath) {
          lastPath = window.location.pathname;
          console.log('[You Are Covered Browser Extension] Path changed, re-applying coverage highlights...');
          highlightGitHubCode(currentRepoKey, token, host);
        }
      }, 2000);
    });
  }
}

// core highlighting routine
async function highlightGitHubCode(repo: string, token: string, host: string) {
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
        console.log(`[You Are Covered Browser Extension] Single file view: ${filePath}`);
        await highlightFileBlock(document.body, repo, token, host, filePath);
      }
    }
    return;
  }

  console.log(`[You Are Covered Browser Extension] Found ${fileBlocks.length} file blocks on page.`);
  for (const block of Array.from(fileBlocks)) {
    const fileHeaderEl = block.querySelector('.link-gray-dark, [data-path]');
    let filePath = '';
    if (fileHeaderEl) {
      filePath = fileHeaderEl.getAttribute('data-path') || fileHeaderEl.textContent?.trim() || '';
    }

    if (filePath) {
      console.log(`[You Are Covered Browser Extension] File block path: ${filePath}`);
      await highlightFileBlock(block as HTMLElement, repo, token, host, filePath);
    }
  }
}

async function highlightFileBlock(container: HTMLElement, repo: string, token: string, host: string, file: string) {
  try {
    // Call our Web App API to get coverage data
    const apiEndpoint = `${host}/api/coverage?repo=${encodeURIComponent(repo)}&file=${encodeURIComponent(file)}`;
    console.log(`[You Are Covered Browser Extension] Fetching coverage details from: ${apiEndpoint}`);

    const res = await fetch(apiEndpoint, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!res.ok) {
      console.log(`[You Are Covered Browser Extension] No coverage found for file: ${file} (HTTP ${res.status})`);
      return;
    }

    const data = await res.json();
    if (!data.hasCoverage || !data.lines) {
      console.log(`[You Are Covered Browser Extension] Coverage unavailable for ${file}`);
      return;
    }

    console.log(`[You Are Covered Browser Extension] Highlight data loaded for ${file}. Highlighting lines...`);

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
            const htmlCodeTd = codeTd as HTMLElement;
            if (hitCount > 0) {
              htmlCodeTd.style.backgroundColor = 'rgba(34, 197, 94, 0.15)'; // green (covered)
              htmlCodeTd.style.borderLeft = '3px solid rgb(34, 197, 94)';
            } else {
              htmlCodeTd.style.backgroundColor = 'rgba(239, 68, 68, 0.15)'; // red (uncovered)
              htmlCodeTd.style.borderLeft = '3px solid rgb(239, 68, 68)';
            }
          }
        }
      }
    });

  } catch (error) {
    console.error(`[You Are Covered Browser Extension] Failed to highlight file ${file}:`, error);
  }
}
