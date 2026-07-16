"use strict";
// You Are Covered - Chrome Extension Popup Script
console.log('[You Are Covered Extension] Popup script initializing...');
document.addEventListener('DOMContentLoaded', () => {
    const activeState = document.getElementById('active-state');
    const inactiveState = document.getElementById('inactive-state');
    const activeRepoText = document.getElementById('active-repo');
    const btnLogin = document.getElementById('btn-login');
    const btnInstructions = document.getElementById('btn-instructions');
    let companionHost = 'https://you-are-covered.web.app';
    // Check storage for registered tokens
    chrome.storage.local.get(['tokens', 'lastActiveRepo', 'companionHost'], (result) => {
        const tokens = result.tokens || {};
        const lastActiveRepo = result.lastActiveRepo || '';
        if (result.companionHost) {
            companionHost = result.companionHost;
        }
        console.log('[You Are Covered Extension] Storage retrieved:', { tokens, lastActiveRepo, companionHost });
        // Try to find the active GitHub repository from the current active tab
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const activeTab = tabs[0];
            let currentRepoKey = '';
            if (activeTab && activeTab.url) {
                const url = new URL(activeTab.url);
                if (url.hostname === 'github.com') {
                    const pathParts = url.pathname.split('/');
                    if (pathParts.length >= 3) {
                        const owner = pathParts[1];
                        const repoName = pathParts[2];
                        currentRepoKey = `${owner}/${repoName}`.toLowerCase();
                    }
                }
            }
            // Determine which repo to show
            const repoToShow = currentRepoKey || lastActiveRepo;
            const tokenExists = repoToShow && tokens[repoToShow];
            console.log(`[You Are Covered Extension] Repo Context: "${currentRepoKey}", Active Token Exists: ${!!tokenExists}`);
            if (tokenExists) {
                if (activeState)
                    activeState.style.display = 'block';
                if (inactiveState)
                    inactiveState.style.display = 'none';
                if (activeRepoText)
                    activeRepoText.textContent = repoToShow;
            }
            else {
                if (activeState)
                    activeState.style.display = 'none';
                if (inactiveState)
                    inactiveState.style.display = 'block';
            }
        });
    });
    // Action listeners
    if (btnLogin) {
        btnLogin.addEventListener('click', () => {
            console.log(`[You Are Covered Extension] Navigating user to web-app: ${companionHost}`);
            chrome.tabs.create({ url: companionHost });
        });
    }
    if (btnInstructions) {
        btnInstructions.addEventListener('click', () => {
            alert("You Are Covered - Kurzanleitung:\n\n" +
                "1. Logge dich in der Web-App ein und lege dein Repo an.\n" +
                "2. Konfiguriere deinen CI-Workflow so, dass er die lcov.info Datei nach jedem Build per curl an die Web-App sendet.\n" +
                "3. Lade die Web-App im Browser – die Erweiterung holt sich den Token im Hintergrund automatisch!\n" +
                "4. Besuche deine Pull Requests oder Dateien auf GitHub. Abgedeckte Zeilen werden automatisch grün, nicht abgedeckte rot hervorgehoben!");
        });
    }
});
