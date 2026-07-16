'use client';

import {useState, useEffect} from 'react';
import {
  GithubAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  onSnapshot,
  doc,
  setDoc,
  orderBy
} from 'firebase/firestore';
import {auth, db} from '@/lib/firebase';
import {
  FolderGit2,
  FileText,
  Activity,
  AlertTriangle,
  Download,
  Terminal,
  RefreshCw,
  Plus,
  LogOut,
  ShieldAlert,
  Settings,
  Layers,
  ChevronRight,
  Eye,
  Github
} from 'lucide-react';

interface Repository {
  id: string;
  owner: string;
  name: string;
  token: string;
  latestCoverage: number;
  latestCommit: string;
  updatedAt?: string;
}

interface CommitRecord {
  id: string;
  repoId: string;
  commitSha: string;
  coverage: number;
  timestamp: string;
  uploadedBy: string;
}

export default function Home() {
  // Authentication states
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [originUrl, setOriginUrl] = useState('https://you-are-covered.web.app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
    }
  }, []);

  // App states
  const [repos, setRepos] = useState<Repository[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);
  const [commits, setCommits] = useState<CommitRecord[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<CommitRecord | null>(null);
  const [newOwner, setNewOwner] = useState('');
  const [newName, setNewName] = useState('');
  const [showAddRepo, setShowAddRepo] = useState(false);
  const [isExtensionInstalled, setIsExtensionInstalled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Simulated code viewer lines
  const mockCodeLines = [
    { num: 141, text: 'void _initialize() {', coverage: 'covered' },
    { num: 142, text: '  _isActive = true;', coverage: 'covered' },
    { num: 143, text: '  _checkState();', coverage: 'partial' },
    { num: 144, text: "  throw Exception('Init failed');", coverage: 'uncovered' },
    { num: 145, text: '}', coverage: 'none' }
  ];

  // 1. Monitor Authentication State
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setRepos([]);
        setSelectedRepo(null);
        setCommits([]);
        setSelectedCommit(null);
      }
    });
    return unsubscribe;
  }, []);

  // 2. Check for Browser Extension (Option A & B signals)
  useEffect(() => {
    // Check initial dataset attribute
    const checkExtension = () => {
      const isInstalled = document.documentElement.dataset.ycExtensionInstalled === 'true';
      setIsExtensionInstalled(isInstalled);
      console.log(`[You Are Covered WebApp] Checking extension state via dataset: ${isInstalled}`);
    };

    // Run initial check and set interval for dynamic detection
    checkExtension();
    const interval = setInterval(checkExtension, 1000);

    // Listen to custom event from the extension
    const handleExtensionInstalledEvent = () => {
      console.log('[You Are Covered WebApp] Received CustomEvent: "yc-extension-installed"');
      setIsExtensionInstalled(true);
    };

    window.addEventListener('yc-extension-installed', handleExtensionInstalledEvent);

    return () => {
      clearInterval(interval);
      window.removeEventListener('yc-extension-installed', handleExtensionInstalledEvent);
    };
  }, []);

  // 3. Set up Firestore Real-time Listeners for Repos and Commits
  useEffect(() => {
    if (!user) return;

    console.log('[You Are Covered WebApp] Fetching repositories for user:', user.uid);
    const reposQuery = query(
      collection(db, 'repositories'),
      where('createdBy', '==', user.uid)
    );

    const unsubscribeRepos = onSnapshot(reposQuery, (snapshot) => {
      const reposList: Repository[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        reposList.push({
          id: docSnap.id,
          owner: data.owner,
          name: data.name,
          token: data.token,
          latestCoverage: data.latestCoverage || 0,
          latestCommit: data.latestCommit || 'N/A',
          updatedAt: data.updatedAt
        });
      });
      setRepos(reposList);
      if (reposList.length > 0 && !selectedRepo) {
        setSelectedRepo(reposList[0]);
      }
    });

    return unsubscribeRepos;
  }, [user]);

  // Fetch commits for selected Repository
  useEffect(() => {
    if (!selectedRepo) {
      setCommits([]);
      setSelectedCommit(null);
      return;
    }

    console.log('[You Are Covered WebApp] Fetching commits for repo ID:', selectedRepo.id);
    const commitsQuery = query(
      collection(db, 'commits'),
      where('repoId', '==', selectedRepo.id)
    );

    const unsubscribeCommits = onSnapshot(commitsQuery, (snapshot) => {
      const commitsList: CommitRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        commitsList.push({
          id: docSnap.id,
          repoId: data.repoId,
          commitSha: data.commitSha,
          coverage: data.coverage,
          timestamp: data.timestamp,
          uploadedBy: data.uploadedBy
        });
      });
      // Sort client-side by timestamp desc
      commitsList.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      setCommits(commitsList);
      if (commitsList.length > 0) {
        setSelectedCommit(commitsList[0]);
      } else {
        setSelectedCommit(null);
      }
    });

    return unsubscribeCommits;
  }, [selectedRepo]);

  // 4. Background token transmitter (Option A DOM elements, Option B Window Message)
  useEffect(() => {
    if (!selectedRepo) return;

    // Log the transmission mechanism silently for developers
    console.log(`[You Are Covered WebApp] [Debug communication] Transmitting active repository token to extension background context.`);
    console.log(`[You Are Covered WebApp] Option A: Active token updated in hidden element with ID "yc-active-token"`);
    console.log(`[You Are Covered WebApp] Option B: Dispatching postMessage containing active token...`);

    // Dispatch Option B window message
    window.postMessage({
      type: 'YC_ACTIVE_TOKEN',
      repo: `${selectedRepo.owner}/${selectedRepo.name}`,
      token: selectedRepo.token
    }, '*');

  }, [selectedRepo]);

  // Handlers
  const handleGithubLogin = async () => {
    setAuthError('');
    setAuthLoading(true);

    try {
      const provider = new GithubAuthProvider();
      await signInWithPopup(auth, provider);
      console.log('[You Are Covered WebApp] User logged in with GitHub successfully');
    } catch (error: any) {
      console.error('[You Are Covered WebApp] GitHub Auth Error:', error);
      let errMsg = error.message || 'Authentifizierung fehlgeschlagen.';
      if (error.code === 'auth/auth-domain-config-required') {
        errMsg = 'GitHub-Authentifizierung ist in Firebase nicht richtig konfiguriert.';
      } else if (error.code === 'auth/operation-not-allowed') {
        errMsg = 'GitHub-Anmeldung ist in deiner Firebase-Konsole nicht aktiviert. Bitte aktiviere sie in der Firebase-Konsole unter Authentication > Sign-in-Methode.';
      } else if (error.code === 'auth/popup-blocked') {
        errMsg = 'Das Anmelde-Popup wurde vom Browser blockiert. Bitte erlaube Popups für diese Webseite.';
      }
      setAuthError(errMsg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const handleAddRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newOwner.trim() || !newName.trim()) return;

    // Generate random secure token
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let randomToken = 'yc_';
    for (let i = 0; i < 32; i++) {
      randomToken += characters.charAt(Math.floor(Math.random() * characters.length));
    }

    const repoId = `${newOwner.toLowerCase()}_${newName.toLowerCase()}`.replace(/[^a-z0-9_]/g, '');

    const repoPayload = {
      owner: newOwner.trim(),
      name: newName.trim(),
      token: randomToken,
      createdBy: user.uid,
      latestCoverage: 0,
      latestCommit: 'N/A',
      createdAt: new Date().toISOString()
    };

    try {
      await setDoc(doc(db, 'repositories', repoId), repoPayload);
      setNewOwner('');
      setNewName('');
      setShowAddRepo(false);
      console.log('[You Are Covered WebApp] Created repository:', repoId);
    } catch (err) {
      console.error('[You Are Covered WebApp] Failed to create repository:', err);
    }
  };

  // Extension Source Packager (Client-side ZIP downloader/instructions helper)
  const downloadExtensionSrc = () => {
    console.log('[You Are Covered WebApp] Triggering instructions for browser-extension setup');
    alert(
      "Installationsanleitung für die Chrome-Extension:\n\n" +
      "1. Die Extension liegt lokal im Verzeichnis '/browser-extension' dieses Projekts.\n" +
      "2. Öffne Google Chrome und navigiere zu chrome://extensions/\n" +
      "3. Aktiviere oben rechts den 'Entwicklermodus' (Developer Mode).\n" +
      "4. Klicke links oben auf 'Entpackte Erweiterung laden' (Load unpacked).\n" +
      "5. Wähle den Ordner 'browser-extension' aus.\n" +
      "6. Fertig! Die Extension verbindet sich im Hintergrund automatisch mit dieser Web-App."
    );
  };

  // Page Header component
  const renderHeader = () => (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8">
      <div className="flex items-center gap-3">
        <Layers className="w-5 h-5 text-indigo-600" />
        <h2 className="font-medium text-slate-700">
          Repository:{' '}
          <span className="text-slate-900 font-semibold">
            {selectedRepo ? `${selectedRepo.owner}/${selectedRepo.name}` : 'Keines ausgewählt'}
          </span>
        </h2>
      </div>
      <div className="flex items-center gap-4">
        {selectedRepo && (
          <button
            onClick={() => {
              setRefreshing(true);
              setTimeout(() => setRefreshing(false), 800);
            }}
            className="flex items-center gap-2 px-3 py-1.5 border border-slate-200 text-slate-600 rounded text-xs font-medium hover:bg-slate-50 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        )}
        <div className="flex items-center gap-3 pl-4 border-l border-slate-200">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Profile'}
              className="w-8 h-8 rounded-full border border-slate-200 shadow-sm"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center border border-slate-200 text-xs text-indigo-600 font-bold shadow-sm">
              {(user?.displayName || user?.email || 'U').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="hidden sm:flex flex-col text-left">
            <span className="text-xs font-semibold text-slate-700 leading-none">
              {user?.displayName || 'GitHub User'}
            </span>
            <span className="text-[10px] text-slate-400">
              {user?.email || 'GitHub Account'}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="p-1.5 text-slate-400 hover:text-red-500 rounded hover:bg-slate-50 transition ml-1"
            title="Abmelden"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );

  // Authentication View
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="flex flex-col items-center mb-8">
            <div className="w-12 h-12 bg-slate-900 rounded-xl flex items-center justify-center text-white shadow-sm mb-4">
              <Layers className="w-6 h-6 text-indigo-400" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">You Are Covered</h1>
            <p className="text-slate-500 text-sm mt-1.5 text-center px-4">
              Visualisiere deine Code-Coverage direkt in deinen GitHub Pull Requests.
            </p>
          </div>

          <div className="space-y-4">
            <button
              onClick={handleGithubLogin}
              disabled={authLoading}
              className="w-full py-3 bg-slate-900 text-white rounded-lg font-medium text-sm hover:bg-slate-800 transition shadow-sm flex items-center justify-center gap-2.5 disabled:opacity-70"
            >
              <Github className="w-5 h-5 text-white" />
              {authLoading ? 'Verbindung mit GitHub...' : 'Mit GitHub einloggen'}
            </button>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-xs text-red-600 leading-relaxed text-center">
                {authError}
              </div>
            )}
          </div>

          <div className="mt-8 text-center border-t border-slate-100 pt-6">
            <p className="text-xs text-slate-400 leading-relaxed">
              Für die Anmeldung verwenden wir Firebase Authentication. Bitte stelle sicher, dass GitHub-Anmeldungen in deiner Firebase-Konsole aktiviert sind.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 overflow-hidden font-sans">
      {/* 5. Invisible DOM Bridge for Extension (Option A) */}
      {selectedRepo && (
        <div
          id="yc-active-token"
          data-token={selectedRepo.token}
          data-repo={`${selectedRepo.owner}/${selectedRepo.name}`}
          style={{ display: 'none' }}
        />
      )}

      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col z-10 shrink-0">
        <div className="p-6 flex items-center gap-3 border-b border-slate-100">
          <div className="w-8 h-8 bg-indigo-600 rounded flex items-center justify-center text-white font-bold shadow-sm">
            C
          </div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900">You Are Covered</h1>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <div>
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Meine Repositories
              </span>
              <button
                onClick={() => setShowAddRepo(!showAddRepo)}
                className="p-1 hover:bg-slate-50 text-slate-400 hover:text-indigo-600 rounded transition"
                title="Repo hinzufügen"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {showAddRepo && (
              <form onSubmit={handleAddRepository} className="p-2 border border-slate-100 rounded-lg space-y-2 mb-3 bg-slate-50">
                <input
                  type="text"
                  required
                  placeholder="Owner (z.B. acme-org)"
                  value={newOwner}
                  onChange={(e) => setNewOwner(e.target.value)}
                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Repo (z.B. flutter-app)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                />
                <div className="flex gap-1 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAddRepo(false)}
                    className="px-2 py-1 text-[10px] border border-slate-200 rounded text-slate-500 hover:bg-white"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    className="px-2 py-1 text-[10px] bg-indigo-600 text-white rounded hover:bg-indigo-700"
                  >
                    Hinzufügen
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1">
              {repos.length === 0 ? (
                <p className="text-xs text-slate-400 px-2 italic">Keine Repos gefunden.</p>
              ) : (
                repos.map((repo) => (
                  <button
                    key={repo.id}
                    onClick={() => setSelectedRepo(repo)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-left transition ${
                      selectedRepo?.id === repo.id
                        ? 'bg-indigo-50 text-indigo-700 font-medium'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FolderGit2 className="w-4 h-4 shrink-0" />
                      <span className="text-xs truncate">{repo.owner}/{repo.name}</span>
                    </div>
                    {repo.latestCoverage > 0 && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        repo.latestCoverage >= 80 ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                      }`}>
                        {repo.latestCoverage}%
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 mt-auto bg-slate-50/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className={`w-2.5 h-2.5 rounded-full ${isExtensionInstalled ? 'bg-green-500' : 'bg-amber-400'}`} />
              <div className="text-[11px] font-medium text-slate-600">
                {isExtensionInstalled ? 'Erweiterung Aktiv' : 'Keine Erweiterung'}
              </div>
            </div>
            {!isExtensionInstalled && (
              <button
                onClick={downloadExtensionSrc}
                className="text-[10px] text-indigo-600 hover:underline font-semibold"
              >
                Anleitung
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {renderHeader()}

        <main className="flex-1 overflow-y-auto p-8 space-y-6">
          {/* Big Warning box if extension is not installed */}
          {!isExtensionInstalled && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 shadow-sm flex flex-col md:flex-row gap-5 items-start">
              <div className="p-2.5 bg-amber-100 text-amber-800 rounded-lg">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="flex-1 space-y-2">
                <h3 className="text-sm font-semibold text-amber-900">
                  Browser-Erweiterung erforderlich
                </h3>
                <p className="text-xs text-amber-700 leading-relaxed max-w-3xl">
                  You Are Covered funktioniert als Web-App und Browser-Erweiterung Hand in Hand. 
                  Die Erweiterung bindet die Testergebnisse direkt in die GitHub Pull-Request-Oberfläche ein.
                  Da die Erweiterung noch in der Entwicklung ist, musst Du sie manuell als "entpackte Erweiterung" in Chrome installieren.
                </p>
                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    onClick={downloadExtensionSrc}
                    className="flex items-center gap-2 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-medium shadow-sm transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Installations-Anleitung anzeigen
                  </button>
                  <span className="text-[11px] text-amber-600 italic flex items-center">
                    Entpackter Ordner: /browser-extension
                  </span>
                </div>
              </div>
            </div>
          )}

          {selectedRepo ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left column (Instructions + Logs) */}
              <div className="lg:col-span-7 space-y-6 min-w-0">
                {/* CI Instructions Card */}
                <section className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-slate-400" />
                      CI UPLOAD INSTRUCTIONS (lcov.info)
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full font-bold">
                      Option C (Fast Firestore)
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                    Füge diesen Befehl am Ende deines CI-Workflows hinzu, nachdem die Tests mit LCOV-Coverage reportet wurden.
                  </p>

                  <div className="bg-slate-900 rounded-lg p-4 font-mono text-xs text-slate-300 leading-normal overflow-x-auto relative">
                    <span className="text-indigo-400 select-none"># Beispiel-Upload für GitHub Actions</span>
                    <p className="mt-1">flutter test --coverage</p>
                    <p className="mt-2">curl -X POST &quot;{originUrl}/api/upload?commit_sha=$GITHUB_SHA&amp;baseDir=lib&quot; \</p>
                    <p>  -H &quot;Authorization: Bearer <span className="text-green-400">{selectedRepo.token}</span>&quot; \</p>
                    <p>  -F &quot;coverage=@coverage/lcov.info&quot;</p>
                  </div>

                  <p className="text-[11px] text-slate-400 italic mt-3">
                    Hinweis: Der <span className="font-mono bg-slate-50 px-1 border border-slate-100 rounded">Authorization</span> Header dient zur sicheren Identifizierung deines Repositories.
                  </p>
                </section>

                {/* Latest Activity Table */}
                <section className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-slate-400" />
                    Upload-Verlauf
                  </h3>

                  {commits.length === 0 ? (
                    <div className="text-center py-8 border border-dashed border-slate-100 rounded-lg bg-slate-50/50">
                      <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs text-slate-500 font-medium">Bisher keine Uploads empfangen</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">Nutze die obige curl-Anleitung, um den ersten Bericht zu senden.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left text-slate-500 border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-100">
                          <tr>
                            <th className="px-4 py-3 font-semibold text-slate-700">Commit</th>
                            <th className="px-4 py-3 font-semibold text-slate-700">Abdeckung</th>
                            <th className="px-4 py-3 font-semibold text-slate-700">Zeitpunkt</th>
                            <th className="px-4 py-3 font-semibold text-slate-700 text-right">Aktion</th>
                          </tr>
                        </thead>
                        <tbody>
                          {commits.map((c) => (
                            <tr
                              key={c.id}
                              className={`border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition cursor-pointer ${
                                selectedCommit?.id === c.id ? 'bg-slate-50 font-medium' : ''
                              }`}
                              onClick={() => setSelectedCommit(c)}
                            >
                              <td className="px-4 py-3 font-mono text-slate-900 flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                                {c.commitSha.substring(0, 7)}
                              </td>
                              <td className="px-4 py-3">
                                <span className={`font-bold ${
                                  c.coverage >= 80 ? 'text-green-600' : 'text-yellow-600'
                                }`}>
                                  {c.coverage}%
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-400">
                                {new Date(c.timestamp).toLocaleString('de-DE', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  day: '2-digit',
                                  month: '2-digit'
                                })}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  className="text-[10px] text-indigo-600 hover:underline inline-flex items-center gap-0.5 font-semibold"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedCommit(c);
                                  }}
                                >
                                  Details
                                  <ChevronRight className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>

              {/* Right column (Extension Preview Card) */}
              <div className="lg:col-span-5 space-y-6">
                <section className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                      <Eye className="w-4 h-4 text-slate-400" />
                      Extension-Vorschau
                    </h3>
                    <span className="text-[9px] px-2 py-0.5 bg-green-50 text-green-700 rounded-full font-bold uppercase tracking-wide">
                      Live Simulation
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 mb-6 leading-relaxed">
                    So werden die Code-Zeilen direkt in der GitHub-Oberfläche hervorgehoben:
                  </p>

                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-900 text-[12px] font-mono leading-relaxed shadow-inner">
                    <div className="bg-slate-800 px-4 py-2 border-b border-slate-700 text-[11px] text-slate-400 flex items-center justify-between">
                      <span>lib/src/initialization.dart</span>
                      {selectedCommit && (
                        <span className="bg-slate-900 px-1.5 py-0.5 rounded text-[10px]">
                          Commit: {selectedCommit.commitSha.substring(0, 7)}
                        </span>
                      )}
                    </div>
                    <div className="py-2">
                      {mockCodeLines.map((line) => {
                        let colorClass = '';
                        let textClass = 'text-slate-300';
                        if (line.coverage === 'covered') {
                          colorClass = 'bg-green-500/20 border-l-4 border-green-500';
                          textClass = 'text-slate-200';
                        } else if (line.coverage === 'partial') {
                          colorClass = 'bg-yellow-500/20 border-l-4 border-yellow-500';
                          textClass = 'text-slate-200';
                        } else if (line.coverage === 'uncovered') {
                          colorClass = 'bg-red-500/20 border-l-4 border-red-500';
                          textClass = 'text-red-300/90';
                        } else {
                          colorClass = 'border-l-4 border-transparent';
                        }

                        return (
                          <div key={line.num} className={`flex ${colorClass} hover:bg-slate-800/40 transition`}>
                            <div className="w-10 text-right pr-3 select-none text-slate-600 py-0.5 text-[11px]">
                              {line.num}
                            </div>
                            <div className={`flex-1 pl-3 py-0.5 whitespace-pre ${textClass}`}>
                              {line.text}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-100 space-y-3">
                    <div className="flex items-center gap-3 text-xs text-slate-600">
                      <div className="w-3 h-3 bg-green-500 rounded" />
                      <span>Volle Abdeckung (Zeile ausgeführt)</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-600">
                      <div className="w-3 h-3 bg-yellow-500 rounded" />
                      <span>Teilweise Abdeckung (Zweige nicht getestet)</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-600">
                      <div className="w-3 h-3 bg-red-500 rounded" />
                      <span>Nicht abgedeckt (Code nie ausgeführt)</span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <div className="text-center py-16 bg-white border border-slate-200 rounded-xl max-w-2xl mx-auto shadow-sm">
              <FolderGit2 className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="text-base font-semibold text-slate-800">
                Willkommen bei You Are Covered!
              </h3>
              <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto leading-relaxed">
                Erstelle ein Repository über das Plus-Symbol in der Seitenleiste, um fortzufahren. 
                Sobald Du ein Repository angelegt hast, kannst Du dessen Token abrufen und Test-Berichte hochladen.
              </p>
              <button
                onClick={() => setShowAddRepo(true)}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded text-xs font-semibold hover:bg-indigo-700 transition shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Erstes Repository anlegen
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
