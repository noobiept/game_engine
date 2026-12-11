/**
 * Which way a text goes from its position: `"start"` and `"end"` follow the page's direction (`document.dir`), the
 * start of a line being its left side, or its right side on a right-to-left page (`<html dir="rtl">`, in Arabic or
 * Hebrew). The renderers draw the texts with it, and a `Text`'s box follows it, so they're in the same place.
 */
export function resolveTextAlign(
    textAlign: CanvasTextAlign,
): "left" | "center" | "right" {
    if (textAlign === "start" || textAlign === "end") {
        const rightToLeft =
            typeof document !== "undefined" && document.dir === "rtl";

        return (textAlign === "start") !== rightToLeft ? "left" : "right";
    }

    return textAlign;
}
