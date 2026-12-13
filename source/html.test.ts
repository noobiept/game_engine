// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import {
    Boolean as BooleanButton,
    Button,
    HtmlContainer,
    HtmlElement,
    MultipleOptions,
    Range,
    Text,
    TwoState,
    Value,
} from "./html";

function click(element: HTMLElement) {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

describe("HtmlElement", function () {
    test("accepts several css classes in a string (separated by spaces)", function () {
        const element = new HtmlElement({ cssClass: " first  second " });

        expect(element.container.classList.contains("first")).toBe(true);
        expect(element.container.classList.contains("second")).toBe(true);
    });

    test("accepts a list of css classes, ignoring the empty ones", function () {
        const element = new HtmlElement({ cssClass: ["first", "", "a b"] });

        expect([...element.container.classList].sort()).toEqual([
            "Game-Element",
            "a",
            "b",
            "first",
        ]);
    });

    test("each pre text has its own id (the controls are labelled by it)", function () {
        const first = new HtmlElement({ preText: "First" });
        const second = new HtmlElement({ preText: "Second" });
        const firstId = first.container.querySelector(".Game-preText")?.id;
        const secondId = second.container.querySelector(".Game-preText")?.id;

        expect(firstId).toMatch(/^Game-preText-\d+$/);
        expect(secondId).toMatch(/^Game-preText-\d+$/);
        expect(firstId).not.toBe(secondId);
    });
});

describe("clear()", function () {
    test("takes the element out of the page, but keeps its html element", function () {
        const value = new Value({ value: 5, preText: "Value:" });
        document.body.appendChild(value.container);

        expect(value.isCleared()).toBe(false);

        value.clear();
        value.clear(); // a second call doesn't throw

        expect(value.isCleared()).toBe(true);
        expect(value.container).toBeInstanceOf(HTMLElement);
        expect(document.body.contains(value.container)).toBe(false);
        expect(value.container.contains(value.element)).toBe(false);
    });

    test("a cleared element isn't added to a container", function () {
        const container = new HtmlContainer();
        const cleared = new HtmlElement();
        const element = new HtmlElement();

        cleared.clear();
        container.addChild(cleared, element);

        expect(container.container.children).toHaveLength(1);
        expect(container.container.firstChild).toBe(element.container);
    });
});

describe("Value and Button", function () {
    test("Value shows its value (and the pre text)", function () {
        const value = new Value({ value: 10, preText: "Score:" });

        expect(value.element.textContent).toBe("10");
        expect(value.container.textContent).toBe("Score:10");

        value.setValue("max");

        expect(value.getValue()).toBe("max");
        expect(value.element.textContent).toBe("max");
    });

    test("Button calls its callback when clicked, unless it's inactive", function () {
        const callback = vi.fn();
        const button = new Button({ value: "Go", callback });

        click(button.container);
        expect(callback).toHaveBeenCalledWith(button);

        button.setActive(false);
        expect(button.isActive()).toBe(false);
        expect(button.container.classList.contains("Game-inactive")).toBe(true);
        expect(button.element.disabled).toBe(true);

        click(button.container);
        expect(callback).toHaveBeenCalledTimes(1);

        button.setActive(true);
        click(button.container);
        expect(callback).toHaveBeenCalledTimes(2);
        expect(button.container.classList.contains("Game-inactive")).toBe(
            false,
        );
        expect(button.element.disabled).toBe(false);
    });

    test("Button is a <button> (reached with Tab, clicked with Enter and Space), with the value as its text", function () {
        const callback = vi.fn();
        const button = new Button({ value: "Go", callback });

        expect(button.element).toBeInstanceOf(HTMLButtonElement);
        expect(button.element.type).toBe("button"); // doesn't submit a form
        expect(button.element.textContent).toBe("Go");

        // what Enter and Space do on a <button>
        button.element.click();
        expect(callback).toHaveBeenCalledTimes(1);

        // a Value shows its value in a <span>
        expect(new Value({ value: 1 }).element.tagName).toBe("SPAN");
    });

    test("Boolean switches between 'On' and 'Off'", function () {
        const callback = vi.fn();
        const button = new BooleanButton({ value: true, callback });

        expect(button.element.textContent).toBe("On");

        click(button.container);

        expect(button.getValue()).toBe(false);
        expect(button.element.textContent).toBe("Off");
        expect(callback).toHaveBeenCalledTimes(1);
    });

    test("Boolean shows its own texts, or the ones of all the buttons (to translate them)", function () {
        const own = new BooleanButton({
            value: true,
            onText: "Yes",
            offText: "No",
        });

        expect(own.element.textContent).toBe("Yes");
        click(own.container);
        expect(own.element.textContent).toBe("No");

        const texts = BooleanButton.texts;

        try {
            BooleanButton.texts = { on: "Ligado", off: "Desligado" };

            const translated = new BooleanButton({ value: false });

            expect(translated.element.textContent).toBe("Desligado");
            click(translated.container);
            expect(translated.element.textContent).toBe("Ligado");
        } finally {
            BooleanButton.texts = texts;
        }
    });

    test("Boolean is a switch for screen readers, named after its pre text", function () {
        const button = new BooleanButton({ value: true, preText: "Sound" });
        const preText = button.container.querySelector(".Game-preText");

        expect(button.element.getAttribute("role")).toBe("switch");
        expect(button.element.getAttribute("aria-checked")).toBe("true");
        expect(button.element.getAttribute("aria-labelledby")).toBe(
            preText?.id,
        );

        click(button.element);
        expect(button.element.getAttribute("aria-checked")).toBe("false");

        // without a pre text, it's named after its text
        expect(
            new BooleanButton({ value: false }).element.hasAttribute(
                "aria-labelledby",
            ),
        ).toBe(false);
    });

    test("TwoState switches between its two values and callbacks", function () {
        const callback = vi.fn();
        const callback2 = vi.fn();
        const button = new TwoState({
            value: "Start",
            value2: "Stop",
            callback,
            callback2,
        });

        expect(button.getValue()).toBe("Start");

        click(button.container);
        expect(button.getValue()).toBe("Stop");
        expect(callback).toHaveBeenCalledTimes(1);

        click(button.container);
        expect(button.getValue()).toBe("Start");
        expect(callback2).toHaveBeenCalledTimes(1);
    });
});

describe("MultipleOptions", function () {
    test("selects the clicked option, and calls the callback", function () {
        const callback = vi.fn();
        const options = new MultipleOptions({
            options: ["easy", "normal", "hard"],
            callback,
        });
        const elements = options.container.children;

        expect(options.getValue()).toBe("easy");

        click(elements[2] as HTMLElement);
        expect(options.getValue()).toBe("hard");
        expect(callback).toHaveBeenCalledWith(options, 2, elements[2]);
        expect(elements[2].classList.contains("Game-selected")).toBe(true);
        expect(elements[0].classList.contains("Game-selected")).toBe(false);

        // clicking the selected one does nothing
        click(elements[2] as HTMLElement);
        expect(callback).toHaveBeenCalledTimes(1);

        options.select(1);
        expect(options.getValue()).toBe("normal");
    });

    test("the options are <button>s, in a group named after the pre text, and the selected one is pressed", function () {
        const options = new MultipleOptions({
            options: ["easy", "hard"],
            preText: "Difficulty",
        });
        const preText = options.container.querySelector(".Game-preText");
        const [easy, hard] = Array.from(
            options.container.querySelectorAll("button"),
        );

        expect(options.container.getAttribute("role")).toBe("group");
        expect(options.container.getAttribute("aria-labelledby")).toBe(
            preText?.id,
        );
        expect(easy.type).toBe("button");
        expect(easy.getAttribute("aria-pressed")).toBe("true");
        expect(hard.getAttribute("aria-pressed")).toBe("false");

        hard.click();
        expect(easy.getAttribute("aria-pressed")).toBe("false");
        expect(hard.getAttribute("aria-pressed")).toBe("true");

        // disabled while inactive
        options.setActive(false);
        expect(easy.disabled && hard.disabled).toBe(true);

        options.setActive(true);
        expect(easy.disabled || hard.disabled).toBe(false);
    });
});

describe("Range", function () {
    function parts(range: Range) {
        const [input, label] = Array.from(range.container.children);

        return { input: input as HTMLInputElement, label };
    }

    test("shows its value, also when it starts at 0", function () {
        const range = new Range({ min: 0, max: 10, value: 0 });

        expect(parts(range).label.textContent).toBe("0");
        expect(range.getValue()).toBe(0);
    });

    test("shows the value with the step's decimals", function () {
        const range = new Range({ min: 0, max: 2, value: 1.5, step: 0.25 });
        const { input, label } = parts(range);

        expect(label.textContent).toBe("1.50");
        expect(input.step).toBe("0.25");
    });

    test("updates the label while dragging, and the value (and calls onChange) when changed", function () {
        const onChange = vi.fn();
        const range = new Range({ min: 0, max: 10, value: 5, onChange });
        const { input, label } = parts(range);

        input.value = "7";
        input.dispatchEvent(new Event("input"));
        expect(label.textContent).toBe("7");
        expect(range.getValue()).toBe(5);

        input.dispatchEvent(new Event("change"));
        expect(range.getValue()).toBe(7);
        expect(onChange).toHaveBeenCalledWith(range);
    });

    test("previews the live value without committing it and respects the slider's event lifecycle", function () {
        const onInput = vi.fn();
        const onChange = vi.fn();
        const range = new Range({
            min: 0,
            max: 2,
            value: 1,
            step: 0.25,
            onInput,
            onChange,
        });
        const { input, label } = parts(range);

        input.value = "1.25";
        input.dispatchEvent(new Event("input"));
        expect(onInput).toHaveBeenCalledWith(range, 1.25);
        expect(label.textContent).toBe("1.25");
        expect(range.getValue()).toBe(1);
        expect(onChange).not.toHaveBeenCalled();

        input.dispatchEvent(new Event("change"));
        expect(range.getValue()).toBe(1.25);
        expect(onChange).toHaveBeenCalledWith(range);
        range.setValue(2);
        range.setActive(false);
        input.dispatchEvent(new Event("input"));
        range.setActive(true);
        range.clear();
        input.dispatchEvent(new Event("input"));
        expect(onInput).toHaveBeenCalledTimes(1);
    });

    test("the slider is named after the pre text, and disabled while inactive", function () {
        const range = new Range({
            min: 0,
            max: 10,
            value: 5,
            preText: "Volume",
        });
        const preText = range.container.querySelector(".Game-preText");
        const input = range.container.querySelector(
            "input",
        ) as HTMLInputElement;

        expect(input.getAttribute("aria-labelledby")).toBe(preText?.id);

        range.setActive(false);
        expect(input.disabled).toBe(true);

        range.setActive(true);
        expect(input.disabled).toBe(false);
    });
});

describe("Text", function () {
    test("calls the callback when 'enter' is pressed, or the button is clicked", function () {
        const callback = vi.fn();
        const text = new Text({
            placeholder: "Your name",
            buttonText: "Ok",
            callback,
        });
        const input = text.container.querySelector("input") as HTMLInputElement;

        expect(input.placeholder).toBe("Your name");

        text.setValue("Ana");
        expect(text.getValue()).toBe("Ana");

        input.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
        expect(callback).not.toHaveBeenCalled();

        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        expect(callback).toHaveBeenCalledWith(text);

        click(text.container.querySelector(".Game-Button") as HTMLElement);
        expect(callback).toHaveBeenCalledTimes(2);
    });

    test("the Enter that picks a word in an input method doesn't call the callback, nor its auto-repeat", function () {
        const callback = vi.fn();
        const text = new Text({ callback });
        const input = text.container.querySelector("input") as HTMLInputElement;

        // still composing (Chrome, Firefox), or the composition's key (Safari)
        input.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", isComposing: true }),
        );
        input.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", keyCode: 229 }),
        );
        input.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", repeat: true }),
        );
        expect(callback).not.toHaveBeenCalled();

        // the key up of a composition's Enter isn't composing anymore
        input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
        expect(callback).not.toHaveBeenCalled();

        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        expect(callback).toHaveBeenCalledTimes(1);
    });

    test("the Enter that calls the callback doesn't go on to click a button that the callback moves the focus to", function () {
        const next = document.createElement("button");
        const text = new Text({ callback: () => next.focus() });
        const input = text.container.querySelector("input") as HTMLInputElement;

        document.body.append(text.container, next);

        // its default action is the `keypress` that goes to where the focus is then (which jsdom doesn't send)
        const enter = new KeyboardEvent("keydown", {
            key: "Enter",
            cancelable: true,
        });
        input.dispatchEvent(enter);
        expect(document.activeElement).toBe(next);
        expect(enter.defaultPrevented).toBe(true);

        // an Enter that doesn't call it keeps its default action (picking a word in an input method)
        const composing = new KeyboardEvent("keydown", {
            key: "Enter",
            isComposing: true,
            cancelable: true,
        });
        input.dispatchEvent(composing);
        expect(composing.defaultPrevented).toBe(false);

        text.container.remove();
        next.remove();
    });

    test("the input is named after the pre text, and it's disabled while inactive (and its button too)", function () {
        const callback = vi.fn();
        const text = new Text({ preText: "Name", buttonText: "Ok", callback });
        const preText = text.container.querySelector(".Game-preText");
        const input = text.container.querySelector("input") as HTMLInputElement;
        const button = text.container.querySelector(
            "button",
        ) as HTMLButtonElement;

        expect(input.getAttribute("aria-labelledby")).toBe(preText?.id);

        text.setActive(false);
        expect(input.disabled).toBe(true);
        expect(button.disabled).toBe(true);
        expect(button.parentElement?.classList.contains("Game-inactive")).toBe(
            true,
        );

        click(button.parentElement as HTMLElement);
        expect(callback).not.toHaveBeenCalled();

        // active again, a click calls the callback once
        text.setActive(true);
        expect(input.disabled || button.disabled).toBe(false);

        button.click();
        expect(callback).toHaveBeenCalledTimes(1);
    });
});

describe("HtmlContainer", function () {
    test("adds, removes (clearing them) and removes all the children", function () {
        const container = new HtmlContainer();
        const first = new Value({ value: 1 });
        const second = new Value({ value: 2 });
        const other = document.createElement("p");

        container.addChild(first, second);
        container.container.appendChild(other);
        expect(container.container.children).toHaveLength(3);

        container.removeChild(first);
        expect(first.isCleared()).toBe(true);
        expect(container.container.children).toHaveLength(2);

        // also removes the html that wasn't added through it
        container.removeAllChildren();
        expect(second.isCleared()).toBe(true);
        expect(container.container.children).toHaveLength(0);
    });
});
