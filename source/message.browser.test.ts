import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { Button } from "./html";
import { Keyboard } from "./keyboard";
import { Message } from "./message";
import { resetGame } from "./testing";

function setup() {
    const container = document.createElement("div");
    const opener = document.createElement("button");
    opener.textContent = "Inventory";
    document.body.append(opener, container);
    opener.focus();
    return { container, opener };
}

afterEach(resetGame);

test("a modal message names the dialog, releases game input and restores focus on Escape", async () => {
    const controls = new Keyboard({ right: "KeyD", pause: "Escape" });
    const { container, opener } = setup();
    const button = new Button({ value: "First" });
    const close = new Button({ value: "Second" });
    await userEvent.keyboard("{d>}");
    expect(controls.isHeld("right")).toBe(true);
    const message = new Message({
        container,
        body: "Buy a shield?",
        background: true,
        closeOnEscape: true,
        buttons: [button, close],
    });
    try {
        const dialog = container.querySelector("dialog");
        expect(dialog?.matches(":modal")).toBe(true);
        expect(
            document.getElementById(
                dialog?.getAttribute("aria-labelledby") ?? "",
            )?.textContent,
        ).toBe("Buy a shield?");
        expect(document.activeElement).toBe(button.element);
        expect(controls.isHeld("right")).toBe(false);
        opener.focus();
        expect(document.activeElement).toBe(button.element);
        await userEvent.keyboard("{/d}d{Tab}");
        expect(document.activeElement).toBe(close.element);
        expect(controls.wasPressed("right")).toBe(false);
        await userEvent.keyboard("{Escape}");
        expect(controls.wasPressed("pause")).toBe(false);
        expect(message.isCleared()).toBe(true);
        expect(container.children).toHaveLength(0);
        expect(document.activeElement).toBe(opener);
        await userEvent.keyboard("d");
        expect(controls.wasPressed("right")).toBe(true);
    } finally {
        message.clear();
        opener.remove();
        container.remove();
    }
});

test("a restart button survives Escape by default, and clearing a non-modal message leaves outside focus alone", async () => {
    const { container, opener } = setup();
    const retry = new Button({
        value: "Restart",
        callback: () => gameOver.clear(),
    });
    const gameOver = new Message({
        container,
        body: "Game over",
        buttons: retry,
        background: true,
    });
    try {
        await userEvent.keyboard("{Escape}");
        expect(gameOver.isCleared()).toBe(false);
        expect(document.activeElement).toBe(retry.element);
        await userEvent.keyboard("{Enter}");
        expect(gameOver.isCleared()).toBe(true);
        expect(document.activeElement).toBe(opener);
        const help = new Message({
            container,
            body: "Controls",
            buttons: new Button({ value: "Done" }),
        });
        expect(container.querySelector("dialog")?.matches(":modal")).toBe(
            false,
        );
        expect(help.container.contains(document.activeElement)).toBe(true);
        const elsewhere = document.createElement("button");
        container.append(elsewhere);
        elsewhere.focus();
        help.clear();
        expect(document.activeElement).toBe(elsewhere);
    } finally {
        gameOver.clear();
        opener.remove();
        container.remove();
    }
});

test("a timed announcement leaves the focus on the game", async () => {
    const { container, opener } = setup();
    const notice = new Message({ container, body: "Stage seven", timeout: 5 });
    try {
        expect(notice.container.getAttribute("role")).toBe("status");
        expect(container.querySelector("dialog")).toBeNull();
        await expect
            .poll(() =>
                Array.from(
                    document.querySelectorAll('[aria-live="polite"]'),
                ).some((region) => region.textContent?.includes("Stage seven")),
            )
            .toBe(true);
        expect(document.activeElement).toBe(opener);
    } finally {
        notice.clear();
        opener.remove();
        container.remove();
    }
});
