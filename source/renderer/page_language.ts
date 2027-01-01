/**
 * The language of the page (`<html lang="ja">`). The browsers can choose a font by it.
 */
export function pageLanguage() {
    return typeof document === "undefined" ? "" : document.documentElement.lang;
}

/**
 * Give the page's language to a canvas that isn't on the page. Without it, a text can have another font there than on
 * the game's canvas: in Safari with `monospace`, or in any browser on a page in Japanese.
 */
export function followPageLanguage(canvas: HTMLCanvasElement) {
    const lang = pageLanguage();

    if (canvas.lang !== lang) {
        canvas.lang = lang;
    }
}
