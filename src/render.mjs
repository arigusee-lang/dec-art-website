import { read, baseStyles } from './template.mjs';

function fill(template, slots) {
    return template.replace(/^<!-- slot:(\w+) -->\n/gm, (_, name) => {
        if (!Object.hasOwn(slots, name)) throw new Error(`Missing template slot: ${name}`);
        return slots[name];
    });
}

function navigationFor(slug) {
    const navigation = read('fragments/navigation.html');

    return navigation.replace(
        /<li class="nav "><a class="sub_href" href="([a-z_]+)\.html"[\s\S]*?<\/li>/g,
        (item, destination) => {
            if (destination !== slug) return item;

            const active = item.replace('class="nav "', 'class="nav active"').replace(/(m\d)\.png/, '$1_hover.png');

            // Keep the active item's existing line wrapping on each page.
            if (slug === 'nashi_uslugi') {
                return active
                    .replace(' width="221"\n                            alt=', '\n                            width="221" alt=')
                    .replace('m2_hover.png" alt=', 'm2_hover.png"\n                            alt=');
            }

            if (slug === 'fotogalereya') {
                return active
                    .replace(' width="229"\n                            alt=', '\n                            width="229" alt=')
                    .replace('</a></li>', '</a>\n                </li>');
            }

            return active;
        }
    );
}

export function renderMenu(slug, content) {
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

    const footer = fill(read('fragments/footer.html'), {
        footerStyles: read('styles/footer.css'),
    });

    return fill(layout, {
        head,
        header: read('fragments/header.html'),
        navigation: navigationFor(slug),
        sidebar: read('fragments/sidebar.html'),
        content,
        footer,
    });
}
