/**
 * Move the focus to the nearest button in a direction (`x` to the right or `y` down, 1 or -1), or to the first one
 * when none has it yet.
 */
export function moveFocus(area: HTMLElement, x = 0, y = 0) {
    const buttons = [...area.querySelectorAll("button")].filter(
        (button) => button.getClientRects().length && !button.disabled,
    );
    const current = buttons.find((button) => button === document.activeElement);
    if (!current) {
        buttons[0]?.focus();
        return;
    }
    const from = place(current, x, y);
    let nearest: HTMLButtonElement | undefined;
    let least = Infinity;
    for (const button of buttons) {
        const to = place(button, x, y);
        if ((to.start + to.end) / 2 <= from.end) continue;
        const ahead = Math.max(0, to.start - from.end);
        const aside = Math.max(0, to.low - from.high, from.low - to.high);
        if (aside > ahead) continue;
        // One that's straight ahead comes first, then the best aligned one of a row.
        const offset = Math.abs(to.low + to.high - from.low - from.high) / 2;
        const distance = ahead + (aside && 10_000) + offset / 100;
        if (distance < least) {
            nearest = button;
            least = distance;
        }
    }
    nearest?.focus();
}

/** Where a button starts and ends along a direction, and its two sides across it. */
function place(button: HTMLElement, x: number, y: number) {
    const { left, right, top, bottom } = button.getBoundingClientRect();
    const [start, end] = x ? [left, right] : [top, bottom];
    const [low, high] = x ? [top, bottom] : [left, right];
    return x + y > 0
        ? { start, end, low, high }
        : { start: -end, end: -start, low, high };
}
