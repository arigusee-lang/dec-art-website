$(document).ready(function () {
    // Menu links use a native fragment so the browser opens at the menu.
    // Keep the legacy behavior only for direct visits without a fragment.
    if (!location.hash && location.pathname != "/" && location.pathname != "/index.html") {
        $('html, body').animate({
            scrollTop: $("#myslidemenu").offset().top
        }, 500);
    }
});
