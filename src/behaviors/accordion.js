window.decArtBindAccordion = function () {
    $(".accordion h3").click(function (event) {
        if (!$(event.target).closest('a').length) {
            var link = $(this).find('a')[0];
            if (link) link.click();
        }
    });
    $(".accordion h3").hover(function () {
        $(this).find('a').css('color', '#fff');
    }, function () {
        $(this).find('a').css('color', '');
    });
    $('.topmenu ul li').click(function (event) {
        document.cookie = 'data=' + 0 + ';path=/';
        var id = $(this).find('a').attr('id');
        document.cookie = 'element=' + id + ';path=/';
        if (!$(event.target).closest('a').length) {
            var link = $(this).find('a')[0];
            if (link) link.click();
        }
    });
    $('.sub_href').click(function () {
        document.cookie = 'data=' + 0 + ';path=/';
        document.cookie = 'element=' + 0 + ';path=/';
    });
    $(".accordion h3").click(function () {
        document.cookie = 'element=' + 0 + ';path=/';
        var acc_class = $(this).attr('class');
        if (acc_class != "exception ") {
            document.cookie = 'data=' + $(this).attr("id") + ';path=/';
            $(this).toggleClass("active");
            $(this).siblings("h3").removeClass("active");
        } else {
            document.cookie = 'data=' + $(this).attr("id") + ';path=/';
        }
    });
    $('.topmenu ul li').mouseenter(function () {
        $(this).find('ul:first').stop(true, true).slideDown();
    });
    $('.topmenu ul li ').mouseleave(function () {
        $(this).find('ul:first').stop(true, true).slideUp('fast');
    });
};
$(document).ready(window.decArtBindAccordion);
