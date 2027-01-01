import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { Range } from "./html";

test("a formatted slider and its thumb agree for a fractional minimum", () => {
    const slider = new Range({
        min: 0.5,
        max: 9.5,
        step: 1,
        value: 1.5,
        format: (value) => value + "s",
    });
    try {
        const input = slider.container.querySelector("input");
        const check = (value: number) => {
            expect(slider.getValue()).toBe(value);
            expect(input?.valueAsNumber).toBe(value);
            expect(input?.getAttribute("aria-valuetext")).toBe(value + "s");
            expect(input?.nextElementSibling?.textContent).toBe(value + "s");
        };
        check(1.5);
        slider.setValue(3.5);
        check(3.5);
        slider.setValue(12);
        check(9.5);
    } finally {
        slider.clear();
    }
});

// The steps start at the minimum, so the thumb can't be exactly at these values.
test.each([
    { min: -Math.PI, max: Math.PI, value: 0, text: "0.00" },
    { min: 1 / 60, max: 1, value: 0.5, text: "0.50" },
    { min: 0.1 + 0.2, max: 1, value: 0.7, text: "0.70" },
    { min: -0.125, max: 1, value: 0, text: "0.005" },
])(
    "a slider from $min shows $value with the decimals that matter",
    ({ min, max, value, text }) => {
        const slider = new Range({ min, max, value, step: 0.01 });
        try {
            expect(slider.container.textContent).toBe(text);
            expect(slider.getValue()).toBeCloseTo(value, 1);
        } finally {
            slider.clear();
        }
    },
);

test.each([
    [0.1 + 0.2, "0.3", "1.3"],
    [-0.1 - 0.2, "-0.3", "0.7"],
    [0.25 + Number.EPSILON, "0.25", "1.25"],
] as const)(
    "a calculated minimum of %d keeps its fraction with whole steps",
    (min, first, second) => {
        const slider = new Range({ min, max: 3, step: 1, value: min });
        try {
            expect(slider.getValue()).toBeCloseTo(min);
            expect(slider.container.textContent).toBe(first);
            slider.setValue(min + 1);
            expect(slider.getValue()).toBeCloseTo(min + 1);
            expect(slider.container.textContent).toBe(second);
        } finally {
            slider.clear();
        }
    },
);

test.each([2, -5, 3.6])(
    "the player can drag a slider that the game keeps setting to %d",
    async (value) => {
        const onChange = vi.fn();
        const slider = new Range({
            min: 0,
            max: 10,
            value,
            onInput: () => slider.setValue(value),
            onChange,
        });
        document.body.append(slider.container);
        try {
            const input = slider.container.querySelector("input");
            if (!input) throw new Error("There's no input.");
            const { width, height } = input.getBoundingClientRect();
            const y = height / 2;
            await userEvent.dragAndDrop(input, input, {
                sourcePosition: { x: width / 2, y },
                targetPosition: { x: width - 1, y },
            });
            expect(input.valueAsNumber).toBe(10);
            expect(slider.getValue()).toBe(10);
            expect(onChange).toHaveBeenCalledExactlyOnceWith(slider);
        } finally {
            slider.clear();
        }
    },
);
