import { showReplay } from "../example_menu";
import { Game, exampleRenderer, runOnLoad } from "../shared";

runOnLoad(function () {
    const manifest = [
        { id: "image", path: "images/ship_one_1.png" },
        { id: "sprite", path: "sprites/sprite_example.png" },
        {
            id: "scrolling_bitmap",
            path: "scrolling_bitmap/vertical_scrolling.png",
        },
    ];

    const preload = new Game.Preload({ saveGlobal: true });

    preload.addEventListener("complete", start);
    preload.loadManifest(manifest, "../assets/");
});

async function start() {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
    });

    showReplay(
        Game.getCanvas(),
        "The originals move right. Their copies travel back to the left.",
        play,
    );
}

function play() {
    const startX = 20;

    // Rectangle
    const rect = new Game.Rectangle({
        x: startX,
        y: 30,
        width: 20,
        height: 20,
        color: "green",
    });
    rect.scaleX = 1.2;
    rect.scaleY = 1.6;
    rect.rotateDegrees(45);
    rect.opacity = 0.5;

    Game.addElement(rect);

    animate(rect);

    // Circle
    const circle = new Game.Circle({
        x: startX,
        y: 85,
        radius: 15,
        color: "red",
    });
    Game.addElement(circle);

    animate(circle);

    // Text
    const text = new Game.Text({
        x: startX,
        y: 140,
        text: "Hi!",
        textAlign: "center",
        textBaseline: "middle",
    });
    text.rotateDegrees(90);

    Game.addElement(text);

    animate(text);

    // Bitmap
    const bitmap = new Game.Bitmap({
        x: startX,
        y: 195,
        image: Game.Preload.get("image"),
    });
    Game.addElement(bitmap);

    animate(bitmap);

    // Sprite
    const sprite = new Game.Sprite({
        x: startX,
        y: 250,
        image: Game.Preload.get("sprite"),
        frameWidth: 40,
        frameHeight: 40,
    });
    Game.addElement(sprite);

    animate(sprite);

    // ScrollingBitmap
    const scrolling = new Game.ScrollingBitmap({
        x: startX,
        y: 305,
        image: Game.Preload.get("scrolling_bitmap"),
        direction: Game.ScrollingBitmapArgs.Direction.top,
        step: 1,
        interval: 0.1,
    });
    Game.addElement(scrolling);

    animate(scrolling);

    // Container
    const containerRect = rect.clone();

    containerRect.x = 0;
    containerRect.y = 0;

    const container = new Game.Container({
        x: startX,
        y: 360,
        children: containerRect,
    });
    Game.addElement(container);

    animate(container);
}

function animate(element: Game.Element) {
    const duration = 2;
    const tween = new Game.Tween(element);

    tween
        .to({ x: 380 }, duration)
        .call(function () {
            const clone = element.clone();

            Game.addElement(clone);

            const cloneTween = new Game.Tween(clone);

            cloneTween.to({ x: 20 }, duration).start();
        })
        .start();
}
