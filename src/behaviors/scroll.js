$(document).ready(function () {
    if (location.pathname != "/" && location.pathname != "/index.html") {
        $('html, body').animate({
            scrollTop: $("#myslidemenu").offset().top
        }, 500);
    }
});
