// ==UserScript==
// @name         AmazonBlackTheme
// @namespace    https://github.com/scamorza/AmazonBlackTheme
// @version      1.0
// @description  Dark theme for Amazon, powered by Dark Reader, without inverting images.
// @updateURL    https://github.com/scamorza/AmazonBlackTheme/raw/master/amazondm.user.js
// @downloadURL  https://github.com/scamorza/AmazonBlackTheme/raw/master/amazondm.user.js
// @author       scamorza
// @include      /^https:\/\/www\.amazon\.(?:com(?:\.(?:au|be|br|mx|tr))?|co\.(?:jp|uk|za)|ae|ca|cn|de|eg|es|fr|ie|in|it|nl|pl|sa|se|sg)\//
// @require      https://unpkg.com/darkreader@4.9.135/darkreader.js
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      media-amazon.com
// @connect      ssl-images-amazon.com
// @connect      self
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    const storageKey = 'darkModeEnabled';
    const themeKey = 'themeSettings';

    // Defaults; user changes are saved separately with amazondm.theme()
    const defaultTheme = {
        brightness: 100,
        contrast: 95,
        grayscale: 0,
        sepia: 0,
        darkSchemeBackgroundColor: '#181a1b',
        darkSchemeTextColor: '#e8e6e3',
        scrollbarColor: '',
        selectionColor: 'auto',
        textStroke: 0,
        imageBrightness: 90,
    };

    const numberRule = (min, max) => ({
        expected: `a number from ${min} to ${max}`,
        isValid: (value) => typeof value === 'number' && value >= min && value <= max,
    });

    const colorRule = (...keywords) => ({
        expected: ['a color like #181a1b', ...keywords.map((keyword) => `'${keyword}'`)].join(' or '),
        isValid: (value) => typeof value === 'string'
            && (keywords.includes(value) || /^#[0-9a-f]{6}$/i.test(value)),
    });

    const themeRules = {
        brightness: numberRule(50, 150),
        contrast: numberRule(50, 150),
        grayscale: numberRule(0, 100),
        sepia: numberRule(0, 100),
        darkSchemeBackgroundColor: colorRule(),
        darkSchemeTextColor: colorRule(),
        scrollbarColor: colorRule('', 'auto'),
        selectionColor: colorRule('auto'),
        textStroke: numberRule(0, 1),
        imageBrightness: numberRule(0, 100),
    };

    function isValidSetting(key, value) {
        return Object.hasOwn(themeRules, key) && themeRules[key].isValid(value);
    }

    // Skips saved settings that are invalid or no longer supported
    function loadSavedTheme() {
        const saved = GM_getValue(themeKey, {});
        return Object.fromEntries(
            Object.entries(saved ?? {}).filter(([key, value]) => isValidSetting(key, value))
        );
    }

    let theme = { ...defaultTheme, ...loadSavedTheme() };

    function enableTheme() {
        const { imageBrightness, ...options } = theme;
        DarkReader.enable(options, {
            css: `img { filter: brightness(${imageBrightness}%); }`,
        });
    }

    // Lets Dark Reader read CSS hosted on other domains
    DarkReader.setFetchMethod((url) => new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: 'GET',
            url,
            responseType: 'blob',
            onload: (r) => resolve(new Response(r.response, { status: r.status })),
            onerror: reject,
            ontimeout: reject,
        });
    }));

    // On by default; remembers the choice made with the button
    let enabled = GM_getValue(storageKey, true);

    // Apply early, before the page is drawn, to avoid a white flash
    function applyInitialState() {
        if (enabled) {
            enableTheme();
        }
    }

    if (document.documentElement) {
        applyInitialState();
    } else {
        // At document-start, even <html> may not exist yet
        new MutationObserver((_, observer) => {
            if (document.documentElement) {
                observer.disconnect();
                applyInitialState();
            }
        }).observe(document, { childList: true });
    }

    function configureTheme(changes) {
        if (changes === undefined) {
            return { ...theme };
        }

        if (changes === null) {
            GM_setValue(themeKey, {});
        } else {
            if (typeof changes !== 'object' || Array.isArray(changes)) {
                console.warn('[AmazonBlackTheme] Expected an object, for example: amazondm.theme({ contrast: 100 })');
                return undefined;
            }

            const updates = { ...changes };
            const errors = Object.keys(updates)
                .filter((key) => !isValidSetting(key, updates[key]))
                .map((key) => (Object.hasOwn(themeRules, key)
                    ? `${key}: expected ${themeRules[key].expected}`
                    : `${key}: unknown setting`));
            if (errors.length > 0) {
                console.warn(`[AmazonBlackTheme] Nothing was saved:\n${errors.join('\n')}`);
                return undefined;
            }

            GM_setValue(themeKey, { ...loadSavedTheme(), ...updates });
        }

        theme = { ...defaultTheme, ...loadSavedTheme() };
        if (enabled) {
            // A full restart is needed: Dark Reader only refreshes part of the styles on color changes
            DarkReader.disable();
            enableTheme();
        }
        return { ...theme };
    }

    function showHelp() {
        const settings = Object.keys(defaultTheme).map((key) => (
            `  ${key}: ${themeRules[key].expected} (default: ${JSON.stringify(defaultTheme[key])})`
        ));
        console.log([
            'amazondm.theme({ contrast: 100 })  apply and save',
            'amazondm.theme()                   show current settings',
            'amazondm.theme(null)               restore defaults',
            '',
            'Settings:',
            ...settings,
        ].join('\n'));
    }

    unsafeWindow.amazondm = { theme: configureTheme, help: showHelp };

    function createButton() {
        const button = document.createElement('button');
        button.id = 'darkModeToggle';
        button.type = 'button';

        const style = document.createElement('style');
        style.textContent = `
            #darkModeToggle {
                position: fixed;
                top: 15px;
                right: 0;
                z-index: 2147483647;
                width: 44px;
                height: 40px;
                padding: 0;
                border: 0;
                border-radius: 8px 0 0 8px;
                background: #37475a;
                font-size: 18px;
                cursor: pointer;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
                transform: translateX(30px);
                transition: transform 0.25s ease;
            }
            #darkModeToggle:hover,
            #darkModeToggle:focus-visible {
                transform: translateX(0);
            }
        `;

        function render() {
            button.textContent = enabled ? '💡' : '🌙';
            button.title = enabled ? 'Light mode' : 'Dark mode';
        }

        button.addEventListener('click', () => {
            enabled = !enabled;
            GM_setValue(storageKey, enabled);
            if (enabled) {
                enableTheme();
            } else {
                DarkReader.disable();
            }
            render();
        });

        render();
        document.documentElement.append(style, button);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createButton);
    } else {
        createButton();
    }
})();
