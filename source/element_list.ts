import type { Element } from "./element.js";

/**
 * Take the given elements out of a list of children (in place, keeping the order of the others), going through it
 * once (instead of searching it for each element, which takes long with many children).
 *
 * @return The elements that were in the list.
 */
export function takeOut(children: Element[], elements: ReadonlySet<Element>) {
    const removed: Element[] = [];
    let kept = 0;

    for (let a = 0; a < children.length; a++) {
        const child = children[a];

        if (elements.has(child)) {
            removed.push(child);
        } else {
            children[kept++] = child;
        }
    }

    children.length = kept;

    return removed;
}
