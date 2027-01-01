import { Dialog } from "@drk4/utilities";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { Keyboard } from "./keyboard";
import { resetGame } from "./testing";
import { TAB } from "../tests/browsers";

test("a key released over a control that stops propagation is let go", async () => {
    const controls = new Keyboard({ right: "KeyD" });
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.addEventListener("keyup", (event) => event.stopPropagation());
    try {
        await userEvent.keyboard("{d>}");
        expect(controls.isHeld("right")).toBe(true);
        button.focus();
        await userEvent.keyboard("{/d}");
        expect(controls.isHeld("right")).toBe(false);
        expect(controls.wasReleased("right")).toBe(true);
    } finally {
        button.remove();
        resetGame();
    }
});

test.each(["click", "Tab"])(
    "a button reached by %s keeps its keyboard behavior after a chain of dialogs",
    async (method) => {
        const controls = new Keyboard({ fire: "Space" });
        const before = document.createElement("button");
        const start = document.createElement("button");
        start.textContent = "New game";
        document.body.append(before, start);
        const next = document.createElement("button");
        next.textContent = "Next";
        const first = new Dialog({
            title: "First",
            body: "Step one",
            modal: true,
            buttons: [next],
        });
        const second = new Dialog({
            title: "Second",
            body: "Step two",
            modal: true,
        });
        let clicks = 0;
        let focused: Element | null = null;
        start.onclick = () => {
            focused = document.activeElement; // Safari doesn't focus a button that's clicked
            if (++clicks === 1) first.open();
        };
        next.onclick = () => {
            second.open();
            first.close();
        };
        try {
            if (method === "click") {
                await userEvent.click(start);
            } else {
                before.focus();
                await userEvent.keyboard(TAB + "{Enter}");
            }
            await userEvent.click(next);
            expect(second.isOpened()).toBe(true);
            await userEvent.keyboard("{Enter}");
            expect(document.activeElement).toBe(focused);
            await userEvent.keyboard(" ");
            expect(controls.wasPressed("fire")).toBe(method === "click");
            expect(clicks).toBe(method === "click" ? 1 : 2);
        } finally {
            second.close();
            first.close();
            start.remove();
            before.remove();
            resetGame();
        }
    },
);
