import { Game } from "../shared";

type SquareArgs = Partial<
    Omit<Game.RectangleArgs, "width" | "height" | "color">
>;

export class Square extends Game.Rectangle {
    static SIZE = 20;

    constructor(args: SquareArgs = {}) {
        super({
            ...args,
            width: Square.SIZE - 2,
            height: Square.SIZE - 2,
            color: "#79ebce",
        });

        Game.addElement(this);
    }
}
