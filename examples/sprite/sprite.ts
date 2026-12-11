import { Game, exampleRenderer, runOnLoad } from "../shared";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
    });

    const manifest = [
        { id: "sprite", path: "sprite_example.png" },
        { id: "sprite2", path: "sprite_example2.png" },
    ];

    const preload = new Game.Preload({ saveGlobal: true });

    preload.addEventListener("complete", start);
    preload.loadManifest(manifest, "../assets/sprites/");
});

function start() {
    const image = Game.Preload.get("sprite");

    const sprite = new Game.Sprite({
        x: 20,
        y: 20,
        image: image,
        frameWidth: 40,
        frameHeight: 40,
    });

    sprite.setFrame(1);

    const sprite2 = new Game.Sprite({
        x: 150,
        y: 150,
        image: image,
        frameWidth: 40,
        frameHeight: 40,
        interval: 0.1,
        animations: {
            main: [0, 1, 2, 3],
            half: [0, 2],
        },
    });
    sprite2.play("main");

    const sprite3 = new Game.Sprite({
        x: 380,
        y: 380,
        image: image,
        frameWidth: 40,
        frameHeight: 40,
        interval: 0.1,
        animations: {
            half: [0, 2],
        },
    });
    sprite3.play("half");

    const sprite4 = new Game.Sprite({
        x: 250,
        y: 250,
        image: Game.Preload.get("sprite2"),
        frameWidth: 40,
        frameHeight: 40,
        interval: 0.1,
        animations: {
            main: [0, 1, 2, 3, 4, 5],
        },
    });
    sprite4.play("main");

    Game.getCanvas().addChild(sprite, sprite2, sprite3, sprite4);
}
