/* Progressive navigation: every URL remains a complete, directly accessible HTML page. */
(() => {
    'use strict';
    const config = document.currentScript;
    // Cloudflare Pages serves .html files at extensionless canonical URLs.
    const routePath = pathname => pathname.replace(/\.html$/, '');
    const routes = new Set(config.dataset.routes.split(' ').map(routePath));
    const supported = pathname => routes.has(routePath(pathname));
    const samePage = (a, b) => routePath(a.pathname) === routePath(b.pathname) && a.search === b.search;
    if (window !== window.top || !supported(location.pathname) || !history.pushState) return;

    const $ = window.jQuery;
    const find = (selector, root = document) => root.querySelector(selector);
    const assets = {
        ad: '/js/plugins/ad_gallery/js/jquery.ad-gallery.js',
        piro: '/js/plugins/galleryPirobox/js/pirobox.js'
    };
    let displayed = new URL(location.href);
    let pending;
    let sequence = 0;
    let key = Date.now() + '-' + sequence++;
    const positions = new Map();
    const loadedScripts = new Map();
    let sidebarMarkup;
    let footerMarkup;

    // Relative assets must keep their original meaning while pushState changes the URL.
    function absolute(value, base) {
        const trimmed = value.trim();
        if (!trimmed || trimmed.startsWith('#') || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(trimmed)) return value;
        try { return new URL(trimmed, base).href; } catch { return value; }
    }
    function cssUrls(css, base) {
        return css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi,
            (_, double, single, bare) => `url("${absolute(double ?? single ?? bare, base)}")`);
    }
    function normalize(root, base) {
        const selector = '[href], [src], [action], [poster], [style], style';
        const nodes = [...root.querySelectorAll(selector)];
        if (root.matches?.(selector)) nodes.unshift(root);
        for (const node of nodes) {
            if (node.tagName === 'SCRIPT') continue;
            for (const attribute of ['href', 'src', 'action', 'poster']) {
                if (node.hasAttribute(attribute)) {
                    const value = node.getAttribute(attribute);
                    const next = absolute(value, base);
                    if (next !== value) node.setAttribute(attribute, next);
                }
            }
            if (node.hasAttribute('style')) node.setAttribute('style', cssUrls(node.getAttribute('style'), base));
            if (node.tagName === 'STYLE') {
                const css = cssUrls(node.textContent, base);
                // CSSOM-injected styles may have empty textContent but active rules.
                if (css !== node.textContent) node.textContent = css;
            }
        }
    }

    const markup = node => node?.outerHTML.replace(/>\s+</g, '><');

    function replaceBlock(current, next) {
        // Native replacement is atomic; never temporarily collapse the page height.
        current.replaceWith(document.importNode(next, true));
        $(current).remove(); // Release the legacy jQuery data and handlers.
    }

    function syncHeadStyles(doc) {
        // Only synchronize styles delivered in the HTML. Slider/gallery plugins
        // insert their own stylesheets at runtime; they belong to the live shell.
        const current = [...document.head.querySelectorAll('style[data-dec-page-style]')];
        const incoming = [...doc.head.querySelectorAll('style[data-dec-page-style]')];
        for (let index = 0; index < incoming.length; index++) {
            const target = incoming[index];
            const existing = current[index];
            if (!existing) {
                document.head.insertBefore(document.importNode(target, true), find('link[rel="stylesheet"]', document.head));
                continue;
            }
            if (!window.CSSStyleSheet?.prototype.replaceSync || !existing.sheet) {
                if (existing.textContent !== target.textContent) existing.textContent = target.textContent;
                continue;
            }
            const parsed = new CSSStyleSheet();
            parsed.replaceSync(target.textContent);
            const oldRules = Array.from(existing.sheet.cssRules, rule => rule.cssText);
            const newRules = Array.from(parsed.cssRules, rule => rule.cssText);
            if (oldRules.length === newRules.length && oldRules.every((rule, i) => rule === newRules[i])) continue;

            // Preserve the longest ordered list of unchanged CSS rules, including the shell background.
            const lengths = Array.from({length: oldRules.length + 1}, () => new Uint16Array(newRules.length + 1));
            for (let i = oldRules.length - 1; i >= 0; i--) {
                for (let j = newRules.length - 1; j >= 0; j--) {
                    lengths[i][j] = oldRules[i] === newRules[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
                }
            }
            let i = 0, j = 0, position = 0;
            while (i < oldRules.length || j < newRules.length) {
                if (i < oldRules.length && j < newRules.length && oldRules[i] === newRules[j]) {
                    i++; j++; position++;
                } else if (i < oldRules.length && (j === newRules.length || lengths[i + 1][j] >= lengths[i][j + 1])) {
                    existing.sheet.deleteRule(position);
                    i++;
                } else {
                    existing.sheet.insertRule(newRules[j++], position++);
                }
            }
        }
        current.slice(incoming.length).forEach(style => style.remove());
    }

    function galleryType(doc) {
        if (find('.ad-gallery', doc)) return 'ad';
        if (find('.pirobox-gallery-block', doc)) return 'piro';
        return null;
    }
    function loadGallery(type) {
        if (!type || (type === 'ad' ? $.fn.adGallery : $.fn.piroBox)) return Promise.resolve();
        if (!loadedScripts.has(type)) {
            loadedScripts.set(type, new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = assets[type];
                script.onload = resolve;
                script.onerror = () => { script.remove(); loadedScripts.delete(type); reject(new Error('Gallery unavailable')); };
                document.head.append(script);
            }));
        }
        return loadedScripts.get(type);
    }
    function initGallery(type) {
        if (type === 'ad') {
            const galleries = $('.ad-gallery').adGallery({width: 640, height: 480, effect: 'resize', animation_speed: 500});
            window.decArtGalleryCleanup = () => galleries.forEach(gallery => gallery.destroy());
        } else if (type === 'piro') {
            window.decArtGalleryCleanup = $().piroBox({my_speed: 400, bg_alpha: 0.1, slideShow: true, slideSpeed: 5});
        }
    }

    function rememberPosition() { positions.set(key, [scrollX, scrollY]); }
    function scrollToPage(url, restored) {
        if (restored) { window.scrollTo(...restored); return; }
        let target;
        if (url.hash) {
            try { target = document.getElementById(decodeURIComponent(url.hash.slice(1))); } catch { /* Invalid fragment. */ }
        }
        target ||= find('#myslidemenu');
        if (target && Math.abs(target.getBoundingClientRect().top) >= 1) window.scrollTo(scrollX, target.getBoundingClientRect().top + scrollY);
    }

    function updatePage(doc, url, type, fromHistory, restored) {
        const nextMain = find('#main', doc);
        const nextFooter = find('#hFooter', doc);
        const nextNav = find('#myslidemenu', doc);
        const nav = find('#myslidemenu');
        // All supported templates have these pieces and the same rotating banner.
        if (!nextMain || !nextFooter || !nextNav || !nav || !find('#slider', doc)) throw new Error('Unsupported layout');
        // Do not execute arbitrary scripts from fetched HTML. Gallery code is initialized explicitly.
        for (const fragment of [nextMain, nextFooter]) fragment.querySelectorAll('script').forEach(node => node.remove());
        normalize(doc.head, url);
        for (const fragment of [nextMain, nextFooter, nextNav]) normalize(fragment, url);

        window.decArtGalleryCleanup?.();
        window.decArtGalleryCleanup = null;
        if (!fromHistory) {
            rememberPosition();
            key = Date.now() + '-' + sequence++;
            history.pushState({decArtKey: key}, '', url);
        }
        // Keep the existing stylesheet and any matching rules mounted across transitions.
        syncHeadStyles(doc);
        for (const name of ['description', 'keywords']) {
            const current = find(`meta[name="${name}"]`, document.head);
            const next = find(`meta[name="${name}"]`, doc.head);
            if (current) current.remove();
            if (next) document.head.append(document.importNode(next, true));
        }
        document.title = doc.title;
        const oldLinks = nav.querySelectorAll('a');
        const newLinks = nextNav.querySelectorAll('a');
        oldLinks.forEach((link, index) => {
            const next = newLinks[index];
            if (link.href !== next.href) link.href = next.href;
            if (next.hasAttribute('aria-current') && !link.hasAttribute('aria-current')) link.setAttribute('aria-current', 'page');
            else if (!next.hasAttribute('aria-current') && link.hasAttribute('aria-current')) link.removeAttribute('aria-current');
        });
        const nextSidebar = find('#col1', nextMain);
        const nextContent = find('#col3', nextMain);
        const currentSidebar = find('#col1');
        const currentContent = find('#col3');
        const nextSidebarMarkup = markup(nextSidebar);
        const nextFooterMarkup = markup(nextFooter);
        let sidebarChanged = nextSidebarMarkup !== sidebarMarkup;
        if (currentSidebar && currentContent && nextSidebar && nextContent) {
            replaceBlock(currentContent, nextContent);
            if (sidebarChanged) replaceBlock(currentSidebar, nextSidebar);
        } else {
            replaceBlock(find('#main'), nextMain);
            sidebarChanged = true;
        }
        if (nextFooterMarkup !== footerMarkup) replaceBlock(find('#hFooter'), nextFooter);
        sidebarMarkup = nextSidebarMarkup;
        footerMarkup = nextFooterMarkup;
        displayed = url;
        if (sidebarChanged) window.decArtBindAccordion?.();
        window.decArtHighlight?.();
        initGallery(type);
        scrollToPage(url, restored);
        rememberPosition();
    }

    async function navigate(url, fromHistory = false, restored) {
        pending?.abort();
        if (samePage(url, displayed) && (fromHistory || samePage(location, displayed))) {
            displayed = url;
            scrollToPage(url, restored);
            rememberPosition();
            return;
        }
        const controller = new AbortController();
        pending = controller;
        try {
            const response = await fetch(url.href, {signal: controller.signal, credentials: 'same-origin'});
            if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('Page unavailable');
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            const type = galleryType(doc);
            await loadGallery(type);
            if (controller.signal.aborted) return;
            const canonical = new URL(response.url || url.href);
            canonical.hash = url.hash;
            if (canonical.origin !== location.origin || !supported(canonical.pathname)) throw new Error('Unsupported redirect');
            updatePage(doc, canonical, type, fromHistory, restored);
        } catch (error) {
            if (!controller.signal.aborted) {
                // Native navigation is the recovery path if a request or layout fails.
                if (fromHistory) location.reload();
                else location.assign(url.href);
            }
        } finally {
            if (pending === controller) pending = null;
        }
    }

    // Leave the actual links in place for modified clicks, new tabs and JS-disabled browsers.
    normalize(document, displayed);
    sidebarMarkup = markup(find('#col1'));
    footerMarkup = markup(find('#hFooter'));
    history.scrollRestoration = 'manual';
    history.replaceState({decArtKey: key}, '', location.href);
    rememberPosition();
    window.addEventListener('scroll', () => {
        if (!pending || samePage(location, displayed)) rememberPosition();
    }, {passive: true});
    document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const zoomButton = event.target.closest?.('.contact-map-zoom button[data-map-zoom]');
        if (zoomButton) {
            const map = zoomButton.closest('.contact-map');
            const frame = map.querySelector('iframe');
            const url = new URL(frame.src);
            const zoom = Math.max(1, Math.min(20, Number(url.searchParams.get('z') || 17) + Number(zoomButton.dataset.mapZoom)));
            url.searchParams.set('z', String(zoom));
            frame.src = url.href;
            map.querySelector('[data-map-zoom="1"]').disabled = zoom === 20;
            map.querySelector('[data-map-zoom="-1"]').disabled = zoom === 1;
            return;
        }
        const anchor = event.target.closest?.('a[href]') || event.target.closest?.('.accordion h3, .topmenu li')?.querySelector('a[href]');
        if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
        const url = new URL(anchor.href, displayed);
        if (url.origin !== location.origin || !supported(url.pathname)) return;
        if (samePage(url, displayed) && !anchor.closest('#myslidemenu') && !pending) return;
        event.preventDefault();
        event.stopPropagation();
        navigate(url);
    }, true);
    window.addEventListener('popstate', event => {
        const url = new URL(location.href);
        if (!supported(url.pathname)) { location.reload(); return; }
        key = event.state?.decArtKey || Date.now() + '-' + sequence++;
        navigate(url, true, positions.get(key));
    });
})();
