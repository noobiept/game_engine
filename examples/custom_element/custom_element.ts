import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Star } from "./custom_element_star";
import { Unit } from "./custom_element_unit";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
    });

    // collision categories
    const categories = {
        target: 1,
        unit: 2,
    };

    // example 1 -- add a star (custom Circle)
    const star1 = new Star({
        x: 300,
        y: 200,
        fillColor: "red",
        strokeColor: "black",
        outerRadius: 10,
        innerRadius: 4,
        spikes: 5,
        category: categories.target,
    });
    star1.addEventListener("click", function () {
        // a new color for the star (which draws it again)
        const hue = Math.floor(Math.random() * 360);

        star1.setColors(`hsl(${hue}, 90%, 55%)`, "black");
    });
    Game.addElement(star1);

    // example 2 - it plays well with other classes (Weapon/Bullet in this example)
    const unit = new Unit({
        x: 100,
        y: 200,
        category: categories.unit,
        collidesWith: categories.target,
    });

    unit.addEventListener("collision", function (data) {
        if (data.bullet) {
            data.bullet.destroy();
        }

        console.log("Hit!");
    });
    Game.addElement(unit);

    // the weapon will shoot a star shaped bullet
    const star2 = new Star({
        fillColor: "white",
        strokeColor: "black",
        outerRadius: 5,
        innerRadius: 2,
        spikes: 8,
    });
    const starBullet = new Game.Bullet({
        movementSpeed: 100,
        children: star2,
    });
    const id = unit.weapon.addBulletType(starBullet);

    // fire at a given interval
    unit.weapon.forceFire(star1, id, 1);
});
