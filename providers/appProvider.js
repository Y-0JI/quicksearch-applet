// Application search via Cinnamon AppSystem (spec §4).
// Sync in-memory index; providers produce data only (no UI).
// NOTE: zena loader mangles "../" requires -> helpers are injected, not imported.
// Module loader bridge: Cinnamon uses Extension.imports, Node tests use require().
const __loader = (function () {
    if (typeof imports !== 'undefined' && imports.ui && imports.ui.extension &&
        typeof imports.ui.extension.getCurrentExtension === 'function') {
        return imports.ui.extension.getCurrentExtension().imports.loader;
    }
    return require('../loader.js');
})();

const Gio = __loader.gi('Gio');
const GioUnix = __loader.gi('GioUnix');
const DesktopAppInfo = (GioUnix && GioUnix.DesktopAppInfo) ? GioUnix.DesktopAppInfo : Gio.DesktopAppInfo;
const Main = __loader.cinnamon('ui.main');
const Cinnamon = __loader.gi('Cinnamon');

const INTERNAL_LAUNCHER_PREFIX = "quicksearch-file-";

function _isInternalFileLauncher(id, info) {
    if (id && id.indexOf(INTERNAL_LAUNCHER_PREFIX) === 0) return true;
    if (!info) return false;
    try { if (info.has_key && info.has_key("X-QuickSearch-File")) return true; } catch (e) {}
    try { if (info.get_string && info.get_string("X-QuickSearch-File") === "true") return true; } catch (e) {}
    try { if (info.get_boolean && info.get_boolean("X-QuickSearch-File") === true) return true; } catch (e) {}
    return false;
}

function createAppProvider(helpers) {
    const makeResult = helpers.makeResult;
    const scoreResult = helpers.scoreResult;
    const limitDefault = helpers.limits && helpers.limits.app ? helpers.limits.app : 5;
    const appsys = Cinnamon.AppSystem.get_default();
    let index = null;
    let settingsApps = null;
    let installedChangedId = 0;

    // Exec may carry env prefixes ("env VAR=x cmd", "VAR=x cmd") or absolute
    // paths ("/usr/bin/cmd args"). Only the real launcher binary counts —
    // exactly "cinnamon-settings" or "cinnamon-settings-users". No module
    // names are matched here.
    function _execBase(execLine) {
        try {
            const toks = String(execLine || '').trim().split(/\s+/);
            for (let i = 0; i < toks.length; i++) {
                const tok = toks[i] || '';
                if (!tok || tok === 'env') continue;
                if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) continue;
                return tok.toLowerCase().split('/').pop();
            }
        } catch (e) {}
        return '';
    }

    // Dynamic local membership: which installed apps belong to THIS machine's
    // Cinnamon System Settings. Signals are read at runtime from each desktop
    // entry — no module names listed anywhere. A different machine yields a
    // different set automatically.
    function _isSettingsEntry(info, execLine) {
        try {
            if (info && info.get_string && String(info.get_string("X-Cinnamon-Settings-Panel") || '').trim()) return true;
        } catch (e) {}
        const base = _execBase(execLine);
        if (base === 'cinnamon-settings' || base === 'cinnamon-settings-users') return true;
        return false;
    }

    function buildIndex() {
        index = [];
        settingsApps = new Set();
        const apps = appsys.get_all();
        for (let i = 0; i < apps.length; i++) {
            const app = apps[i];
            const id = app.get_id();
            if (!id) continue;
            const info = DesktopAppInfo.new(id);
            if (_isInternalFileLauncher(id, info)) continue;
            let execLine = '';
            try { execLine = info && info.get_string ? String(info.get_string("Exec") || '') : ''; } catch (e) {}
            if (_isSettingsEntry(info, execLine)) { try { settingsApps.add(id); } catch (e) {} }
            index.push({
                app: app,
                appId: id,
                name: app.get_name() || '',
                description: app.get_description() || '',
                keywords: info ? (info.get_keywords() || []) : [],
                executable: info ? String(info.get_executable() || '').toLowerCase() : '',
                gicon: info ? info.get_icon() : null
            });
        }
    }

    function ensureIndex() {
        if (!index) {
            buildIndex();
            if (!installedChangedId) {
                try {
                    installedChangedId = appsys.connect('installed-changed', () => { index = null; settingsApps = null; });
                } catch (e) { /* non-critical */ }
            }
        }
    }

    // Local settings registry snapshot: Set of appIds discovered on THIS
    // machine. Rebuilt with the index; invalidated on installed-changed.
    function getSettingsApps() {
        ensureIndex();
        if (!settingsApps) return new Set();
        return settingsApps;
    }

    function searchApps(query, limit) {
        limit = limit || limitDefault;
        ensureIndex();
        const q = String(query).toLowerCase().trim();
        if (!q || !index) return [];

        // ponytail: O(n) scan per keystroke over ~few hundred entries is fine;
        // switch to prefix map only if profiling ever says otherwise.
        const scored = [];
        for (let i = 0; i < index.length; i++) {
            const e = index[i];
            const name = e.name.toLowerCase();
            let quality = null;
            if (name === q) quality = 'app-exact';
            else if (name.indexOf(q) === 0 || _wordStarts(name, q)) quality = 'app-prefix';
            else if (name.indexOf(q) !== -1) quality = 'app-contains';
            else if (_anyMatch(e.keywords, q)) quality = 'keyword';
            else if (e.executable && e.executable.indexOf(q) === 0) quality = 'keyword';
            else if (e.description && e.description.toLowerCase().indexOf(q) !== -1) quality = 'keyword';

            if (quality) {
                scored.push(makeResult({
                    type: 'app',
                    title: e.name,
                    description: e.description,
                    icon: e.gicon,
                    appId: e.appId,
                    score: scoreResult(quality),
                    action: () => {
                        try {
                            e.app.open_new_window(-1);
                        } catch (err) {
                            Main.notifyError(_("Quick Search"), _("Failed to launch") + " " + e.name);
                        }
                    }
                }));
            }
        }
        return scored;
    }

    function destroy() {
        index = null;
        settingsApps = null;
        if (installedChangedId) {
            try { appsys.disconnect(installedChangedId); } catch (e) {}
            installedChangedId = 0;
        }
    }

    return { searchApps, getSettingsApps, destroy };
}

function _wordStarts(name, q) {
    const idx = name.indexOf(' ' + q);
    return idx !== -1;
}

function _anyMatch(keywords, q) {
    for (let i = 0; i < keywords.length; i++) {
        if (String(keywords[i]).toLowerCase().indexOf(q) === 0) return true;
    }
    return false;
}

var __exports = { createAppProvider };
if (typeof module !== 'undefined' && module.exports) module.exports = __exports;
