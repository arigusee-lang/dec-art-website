var images_accord_lft = [
    { "id": "351", "leave": "", "enter": "" }, { "id": "333", "leave": "", "enter": "" }, { "id": "334", "leave": "", "enter": "" }, { "id": "335", "leave": "", "enter": "" }, { "id": "336", "leave": "", "enter": "" }, { "id": "360", "leave": "", "enter": "" },];
$('.accordion h3').each(function (i) {
    $(this).mouseenter(function () {
        $(this).children('a').children('img').attr({ border: 0, src: images_accord_lft[i].enter });;
    });
    $(this).mouseleave(function () {
        if (!$(this).hasClass('active')) {
            $(this).children('a').children('img').attr({ border: 0, src: images_accord_lft[i].leave });
        }
    });
});
