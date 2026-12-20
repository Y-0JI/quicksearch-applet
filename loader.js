// loader.js — module loading bridge for both runtimes:
//   Cinnamon (GJS): uses Extension.getCurrentExtension().imports (no require()).
//   Node tests:     uses require() relative to the applet root (this file).
// Every runtime module exports one top-level `var __exports = {...}` because the
// GJS legacy importer only publishes `var` and `function` declarations. The guarded
// module.exports line keeps the Node test API unchanged.

function _isGjs() {
    return typeof imports !== 'undefined' &&
        !!imports.ui && !!imports.ui.extension &&
        typeof imports.ui.extension.getCurrentExtension === 'function';
}

function _gjsNode(path) {
    var Me = imports.ui.extension.getCurrentExtension();
    if (!Me || !Me.imports) throw new Error('loader: no current extension for ' + path);
    var parts = String(path).replace(/\.js$/, '').split('/').filter(function (p) {
        return p && p !== '.' && p !== '..';
    });
    var node = Me.imports;
    for (var i = 0; i < parts.length; i++) node = node[parts[i]];
    if (node && node.__exports !== undefined) return node.__exports;
    return node;
}

function isGjs() {
    return _isGjs();
}

// Load a local module by path from the applet root, e.g. 'ai/aiFactory.js'.
function load(path) {
    if (_isGjs()) return _gjsNode(path);
    // Node tests: resolve relative to the applet root (this file). The './' form
    // keeps Node module mocks (Module._load / Module.prototype.require) matching.
    var rel = String(path).replace(/^\.\//, '');
    return require('./' + rel);
}

// GI module, e.g. gi('Gio') -> imports.gi.Gio (Cinnamon) or require('gi.Gio') (Node mock).
function gi(name) {
    if (_isGjs()) {
        try { return imports.gi[name] || null; } catch (e) { return null; }
    }
    if (typeof require === 'function') {
        try { return require('gi.' + name); } catch (e) { return null; }
    }
    return null;
}

// Cinnamon module, e.g. cinnamon('ui.main') -> imports.ui.main or require('ui.main') (Node mock).
function cinnamon(name) {
    if (_isGjs()) {
        try {
            var node = imports;
            var parts = String(name).split('.');
            for (var i = 0; i < parts.length; i++) node = node[parts[i]];
            return node || null;
        } catch (e) { return null; }
    }
    if (typeof require === 'function') {
        try { return require(name); } catch (e) { return null; }
    }
    return null;
}

// Node-only built-in module (http, https, node:crypto, ...). Always null in Cinnamon.
function node(name) {
    if (_isGjs()) return null;
    if (typeof require === 'function') {
        try { return require(name); } catch (e) { return null; }
    }
    return null;
}

var __exports = { isGjs: isGjs, load: load, gi: gi, cinnamon: cinnamon, node: node };
if (typeof module !== 'undefined' && module.exports) module.exports = __exports;
