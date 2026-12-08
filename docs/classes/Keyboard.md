[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Keyboard

# Class: Keyboard\<Action\>

Defined in: [source/keyboard.ts:73](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L73)

Keyboard controls: name the game's actions and bind keys to them when the game starts, then the game code only asks
about the actions (`isHeld( 'left' )`), not about the keys.

- The keys are `KeyboardEvent.code` values: the key's position on the keyboard (`KeyW`, `ArrowLeft`, `Space`,
  `Digit1`), named after a US keyboard. They're the same with any keyboard layout (`KeyW` is the key labeled Z on a
  French keyboard, where players expect it), and they don't change with `Shift` (so a key can't get stuck held).
- `wasPressed()`/`wasReleased()` are true for one update of the game loop, even when the key was pressed and released
  between two updates (a quick tap isn't lost). A key held down doesn't count as pressed again (no auto-repeat).
- The keys are let go when the window loses the focus (their `keyup` goes to another window), when the game loop
  pauses, and when `Cmd` is released (on macOS, the browsers don't send the other keys' `keyup` while it's held).
  Keys pressed while the loop is paused don't count as pressed when it resumes.
- Keys typed in a form field (an `<input>`, `<textarea>`, `<select>` or an editable element) are ignored. So are the
  keys that go to a `<dialog>`, and all of them while a modal one is open, so Enter and Space click its buttons and
  Escape closes it (like with the utilities' `Dialog`, which moves the focus to its buttons). Enter and Space also
  click a button that the player went to with the keyboard (and Enter follows a link), but not one that was
  clicked: it keeps the focus, and the game still gets them. Take the focus away from a button that starts the
  game (hide the menu, or call its `blur()`), or they keep clicking it.
- The bound keys don't do their default browser action (the arrows and space scroll the page), see `preventDefault`.
  With `Ctrl`, `Cmd` or `Alt` held they do, so the browser's shortcuts keep working (`Cmd + R` reloads the page).

The action names are checked by TypeScript (`isHeld( 'lefft' )` doesn't compile). Several objects can be used at
the same time (a player on WASD, another one on the arrows).

Basic Usage:

    const controls = new Game.Keyboard({
        left: [ 'ArrowLeft', 'KeyA' ],
        right: [ 'ArrowRight', 'KeyD' ],
        fire: 'Space',
    });

    Game.addToGameLoop( function( deltaTime ) {
        if ( controls.isHeld( 'left' ) ) {
            player.x -= 100 * deltaTime;
        }

        if ( controls.wasPressed( 'fire' ) ) {
            player.fire();
        }
    });

    controls.setKeys( 'fire', [ 'Space', 'Enter' ] ); // change the keys (an options screen, for example)

## Type Parameters

### Action

`Action` _extends_ `string`

## Constructors

### Constructor

> **new Keyboard**\<`Action`\>(`actions`, `options?`): `Keyboard`\<`Action`\>

Defined in: [source/keyboard.ts:81](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L81)

#### Parameters

##### actions

`Record`\<`Action`, [`KeyboardKeys`](../type-aliases/KeyboardKeys.md)\>

The keys of each action (`KeyboardEvent.code` values).

##### options?

[`KeyboardOptions`](../interfaces/KeyboardOptions.md)

`preventDefault` (default `true`): the bound keys don't do their default browser action.

#### Returns

`Keyboard`\<`Action`\>

## Properties

### \_bindings

> `protected` **\_bindings**: `Map`\<`Action`, `string`[]\>

Defined in: [source/keyboard.ts:74](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L74)

---

### \_prevent\_default

> `protected` **\_prevent\_default**: `boolean`

Defined in: [source/keyboard.ts:75](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L75)

## Methods

### \_preventsDefault()

> **\_preventsDefault**(`code`): `boolean`

Defined in: [source/keyboard.ts:188](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L188)

If the default browser action of a key should be prevented (when it's bound to an action of this object).

#### Parameters

##### code

`string`

#### Returns

`boolean`

---

### \_some()

> `protected` **\_some**(`action`, `keys`): `boolean`

Defined in: [source/keyboard.ts:179](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L179)

#### Parameters

##### action

`Action`

##### keys

`Set`\<`string`\>

#### Returns

`boolean`

---

### destroy()

> **destroy**(): `void`

Defined in: [source/keyboard.ts:175](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L175)

Stop using this object: its keys aren't kept from their default browser action anymore.

#### Returns

`void`

---

### getKeys()

> **getKeys**(`action`): `string`[]

Defined in: [source/keyboard.ts:155](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L155)

The keys of an action (to show them in the game's help, for example).

#### Parameters

##### action

`Action`

#### Returns

`string`[]

---

### getPresses()

> **getPresses**(): `Action`[]

Defined in: [source/keyboard.ts:126](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L126)

The actions pressed since the last update, in the order of the presses, once per press (a key pressed twice is
there twice). For games where every press is an action (a move in a turn-based game), so the presses within one
update (a slow device, a stalled frame) aren't lost or reordered, which `wasPressed()` can't tell.

    for ( const action of controls.getPresses() ) {
        move( action );
    }

#### Returns

`Action`[]

---

### hasKey()

> **hasKey**(`code`): `boolean`

Defined in: [source/keyboard.ts:162](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L162)

Tells if a key is bound to any of the actions.

#### Parameters

##### code

`string`

#### Returns

`boolean`

---

### isHeld()

> **isHeld**(`action`): `boolean`

Defined in: [source/keyboard.ts:99](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L99)

If any of the keys of the action is held down.

#### Parameters

##### action

`Action`

#### Returns

`boolean`

---

### setKeys()

> **setKeys**(`action`, `keys`): `void`

Defined in: [source/keyboard.ts:145](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L145)

Change the keys of an action.

#### Parameters

##### action

`Action`

##### keys

[`KeyboardKeys`](../type-aliases/KeyboardKeys.md)

One key, or several (`KeyboardEvent.code` values).

#### Returns

`void`

---

### wasPressed()

> **wasPressed**(`action`): `boolean`

Defined in: [source/keyboard.ts:106](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L106)

If any of the keys of the action was pressed since the last update (it can be released already).

#### Parameters

##### action

`Action`

#### Returns

`boolean`

---

### wasReleased()

> **wasReleased**(`action`): `boolean`

Defined in: [source/keyboard.ts:113](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/keyboard.ts#L113)

If any of the keys of the action was released since the last update.

#### Parameters

##### action

`Action`

#### Returns

`boolean`
