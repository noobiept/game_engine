import { Game } from "../shared";

type UnitArgs = Omit<Game.RectangleArgs, "width" | "height" | "color">;

export class Unit extends Game.Rectangle {
    weapon: Game.Weapon;

    constructor(args: UnitArgs) {
        super({
            ...args,
            width: 20,
            height: 20,
            color: "green",
        });

        this.logicEnabled = true;
        this.weapon = new Game.Weapon({
            element: this,
            bulletContainer: Game.getCanvas(),
        });
    }

    override logic(deltaTime: number) {
        this.weapon.logic(deltaTime);
    }
}
