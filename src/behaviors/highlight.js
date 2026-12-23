window.decArtHighlight = function () {
    // Highlight vertical menu items based on current URL
    var currentPath = window.location.pathname;
    // Check accordion menu items
    $('.topmenu ul li a').each(function () {
        var href = $(this).attr('href');
        $(this).parent('li').toggleClass('current', !!href && new URL(href, document.baseURI).pathname === currentPath);
    });
    // Check accordion headers
    $('.accordion h3 a').each(function () {
        var href = $(this).attr('href');
        $(this).parent('h3').toggleClass('active', !!href && new URL(href, document.baseURI).pathname === currentPath);
    });
};
$(document).ready(window.decArtHighlight);
