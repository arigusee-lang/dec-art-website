var images = [
    { "leave": "/files/textures/menu_ukr/m1.png", "enter": "/files/textures/menu_ukr/m1_hover.png" }, { "leave": "/files/textures/menu_ukr/m2.png", "enter": "/files/textures/menu_ukr/m2_hover.png" }, { "leave": "/files/textures/menu_ukr/m3.png", "enter": "/files/textures/menu_ukr/m3_hover.png" }, { "leave": "/files/textures/menu_ukr/m4.png", "enter": "/files/textures/menu_ukr/m4_hover.png" },];
$('.nav').each(function (i) {
    $(this).mouseenter(function () {
        $(this).children('a').children('img').attr({ border: 0, src: images[i].enter });;
    });
    $(this).mouseleave(function () {
        if (!$(this).hasClass('active')) {
            $(this).children('a').children('img').attr({ border: 0, src: images[i].leave });
        }
    });
});
