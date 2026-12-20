$(document).ready(function () {
    // Highlight vertical menu items based on current URL
    var currentPath = window.location.pathname;
    // Check accordion menu items
    $('.topmenu ul li a').each(function () {
        var href = $(this).attr('href');
        if (href && currentPath.indexOf(href) !== -1) {
            $(this).parent('li').addClass('current');
        }
    });
    // Check accordion headers
    $('.accordion h3 a').each(function () {
        var href = $(this).attr('href');
        if (href && currentPath.indexOf(href) !== -1) {
            $(this).parent('h3').addClass('active');
        }
    });
    // Highlight horizontal menu items
    $('.nav a').each(function () {
        var href = $(this).attr('href');
        if (href && currentPath.indexOf(href) !== -1) {
            $(this).parent('li').addClass('active');
        }
    });
});
