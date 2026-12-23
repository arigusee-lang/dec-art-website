import { read, baseStyles, navigationFor } from './template.mjs';

function fill(template, slots) {
    return template.replace(/^<!-- slot:(\w+) -->\n/gm, (_, name) => {
        if (!Object.hasOwn(slots, name)) throw new Error(`Missing template slot: ${name}`);
        return slots[name];
    });
}

export function renderMenu(route, content) {
    const { slug } = route;
    const isServices = slug === 'nashi_uslugi';
    let layout = read('layout.html');

    // These differences are present in the original inline CSS and markup.
    if (isServices) {
        layout = layout.replace('                    <div id="ie_clearing">', '                     <div id="ie_clearing">');
    }

    const head = fill(read('fragments/head.html'), {
        metadata: read(`../content/meta/${slug}.html`),
        baseStyles: baseStyles(isServices),
    });

    const footer = read('fragments/footer.html');

    return fill(layout, {
        head,
        header: read('fragments/header.html'),
        navigation: navigationFor(route),
        sidebar: read('fragments/sidebar.html'),
        content,
        footer,
    });
}
