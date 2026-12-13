import { showExampleMenu } from "../example_menu";
import { Game, exampleRenderer, runOnLoad } from "../shared";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 320,
        height: 180,
        renderer: exampleRenderer,
        label: "Blue and red tiles light up when the pointer enters them.",
    });

    const canvas = Game.getCanvas().getHtmlCanvasElement();
    canvas.classList.add("Interactive");
    canvas.addEventListener("mouseenter", () =>
        Game.activateMouseMoveEvents(32),
    );
    // Leaving the canvas in one fast movement should still trigger mouseout.
    canvas.addEventListener("mouseleave", () => Game.disableMouseMoveEvents());

    const entered = new Game.Html.Value({
        cssClass: "ExampleEvent",
        preText: "mouseover",
        value: "—",
    });
    const exited = new Game.Html.Value({
        cssClass: "ExampleEvent",
        preText: "mouseout",
        value: "—",
    });
    showExampleMenu(
        "Move across the tiles. Watch the last event of each kind below.",
        entered,
        exited,
    );

    function tile(x: number, name: string, idle: string, active: string) {
        const box = new Game.Rectangle({
            x,
            y: 90,
            width: 132,
            height: 116,
            color: idle,
        });
        const label = new Game.Text({
            x,
            y: 90,
            text: name,
            textAlign: "center",
            textBaseline: "middle",
            fontSize: 18,
            fontFamily: "system-ui",
            color: "white",
        });
        box.addEventListener("mouseover", () => {
            box.color = active;
            label.color = "#101622";
            entered.setValue(name);
        });
        box.addEventListener("mouseout", () => {
            box.color = idle;
            label.color = "white";
            exited.setValue(name);
        });
        Game.addElement([box, label]);
    }

    tile(90, "Blue", "#21497a", "#77beff");
    tile(230, "Red", "#7c3142", "#ff9595");
});
