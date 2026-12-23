$(document).ready(function(){
                        var galleries = $(".ad-gallery").adGallery({"width":640,"height":480,"effect":"resize","animation_speed":500});
                        window.decArtGalleryCleanup = function () { galleries.forEach(function (gallery) { gallery.destroy(); }); };
                    });
