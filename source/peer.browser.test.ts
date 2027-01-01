/// <reference types="vite/client" />
import { afterEach, expect, test, vi } from "vitest";
import { server } from "vitest/browser";
import { canConnect } from "../tests/connection";
import { Peer } from "./peer";

// A VPN on this computer can stop the browser from connecting to itself, whatever the engine does. On CI the tests that
// need the network always run, as nobody would notice that they're skipped. Only WebKit has to try it there as well: on
// Linux it may not find the other player, as it can't look up the hidden addresses.
const online =
    (Boolean(import.meta.env.CI) && server.browser !== "webkit") ||
    (await canConnect());
const testOnline = test.runIf(online);

if (!online) {
    console.warn(
        "Skipped the online play tests that need the network: this browser can't connect to itself on this computer. Is a VPN on?",
    );
}

const peers: Peer[] = [];
afterEach(() => {
    for (const peer of peers.splice(0)) peer.close();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

function create() {
    const peer = new Peer();
    const events: string[] = [];
    peers.push(peer);
    peer.addEventListener("open", () => events.push("open"));
    peer.addEventListener("close", () => events.push("close"));
    peer.addEventListener("message", ({ message, reliable }) =>
        events.push(`${reliable ? "reliable" : "fast"} ${message}`),
    );
    return { peer, events };
}

async function connect() {
    const [host, guest] = [create(), create()];
    const answer = await guest.peer.join(await host.peer.invite());
    await host.peer.accept(answer);
    await vi.waitFor(() => {
        expect(host.peer.connected && guest.peer.connected).toBe(true);
    }, 5000);
    return { host, guest };
}

testOnline("two players connect with an invite and an answer", async () => {
    const { host, guest } = await connect();
    expect(host.peer.send("hi")).toBe(true);
    expect(guest.peer.send("hello", true)).toBe(true);
    await vi.waitFor(() => {
        expect(guest.events).toEqual(["open", "fast hi"]);
        expect(host.events).toEqual(["open", "reliable hello"]);
    });
});

testOnline("both notice when one leaves, once", async () => {
    const { host, guest } = await connect();
    guest.peer.close();
    guest.peer.close();
    await vi.waitFor(() => expect(host.events).toEqual(["open", "close"]));
    expect(guest.events).toEqual(["open", "close"]);
    expect(host.peer.connected).toBe(false);
    expect(host.peer.send("still there?")).toBe(false);
});

test("nothing is sent before there's a connection", async () => {
    const { peer } = create();
    expect(peer.connected).toBe(false);
    expect(peer.send("hi")).toBe(false);
    await peer.invite();
    expect(peer.send("hi", true)).toBe(false);
});

testOnline("a wrong code can be corrected", async () => {
    const [host, guest] = [create(), create()];
    const invite = await host.peer.invite();
    await expect(guest.peer.join("hello")).rejects.toThrow("code");
    await expect(guest.peer.join(invite.slice(0, -5))).rejects.toThrow("code");
    const answer = await guest.peer.join(invite);
    await expect(host.peer.accept(invite)).rejects.toThrow("not an answer");
    await host.peer.accept(answer);
    await vi.waitFor(() => expect(host.events).toEqual(["open"]), 5000);
});

test("rejects steps in the wrong order", async () => {
    const [one, two] = [create(), create()];
    const invite = await one.peer.invite();
    await expect(one.peer.join(invite)).rejects.toThrow("already");
    await expect(one.peer.invite()).rejects.toThrow("already");
    await expect(two.peer.accept("x")).rejects.toThrow("invite()");
    two.peer.close();
    await expect(two.peer.invite()).rejects.toThrow("closed");
});

testOnline("keeps the way open while the answer is on its way", async () => {
    const [host, guest] = [create(), create()];
    const invite = await host.peer.invite();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const add = vi.spyOn(RTCPeerConnection.prototype, "addIceCandidate");
    await guest.peer.join(invite);
    const before = add.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    vi.advanceTimersByTime(60000);
    const names = add.mock.calls.map(
        ([candidate]) => candidate?.candidate?.split(" ")[0],
    );
    // A browser gives up on an address after about 15 s, and ignores the same one after that.
    expect(names.length).toBeGreaterThanOrEqual(before * 10);
    expect(new Set(names).size).toBe(names.length);
    guest.peer.close();
    vi.advanceTimersByTime(60000);
    expect(add).toHaveBeenCalledTimes(names.length);
});

test("gives up when there's no way to the other player", async () => {
    const [host, gone] = [create(), create()];
    const answer = await gone.peer.join(await host.peer.invite());
    gone.peer.close();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await host.peer.accept(answer);
    vi.advanceTimersByTime(19000);
    expect(host.events).toEqual([]);
    vi.advanceTimersByTime(2000);
    expect(host.events).toEqual(["close"]);
});
