/** Who the code is from: the player who starts, or the one who joins. */
export type PeerCodeKind = "invite" | "answer";

const VERSION = 1;
const KINDS: readonly PeerCodeKind[] = ["invite", "answer"];
const TYPES = ["host", "srflx", "relay"];
const PREFERENCES = [126, 100, 0]; // of those types, in the order of the standard (RFC 8445)
const IPV4 = 0;
const IPV6 = 1;
const HIDDEN = 2; // a random name that a browser uses instead of a local address
const SHA256 = 32; // bytes
const LONGEST = 4000; // letters

const MISTAKE = "This code isn't complete, or has a mistake in it";

/**
 * Put what the other browser needs to connect in a code that's short enough for a chat. The browser's own description
 * of it (SDP) is several times longer, and mostly the same every time.
 */
export function encode(kind: PeerCodeKind, sdp: string) {
    const lines = sdp.split("\r\n");
    const read = (name: string) =>
        lines
            .find((line) => line.startsWith(`a=${name}:`))
            ?.slice(name.length + 3) ?? "";
    const [hash, fingerprint = ""] = read("fingerprint").split(" ");
    if (hash.toLowerCase() !== "sha-256")
        throw new Error("Expected a connection with a SHA-256 fingerprint");

    const bytes = [VERSION * KINDS.length + KINDS.indexOf(kind)];
    for (const text of [read("ice-ufrag"), read("ice-pwd")])
        bytes.push(text.length, ...Array.from(text, (c) => c.charCodeAt(0)));
    bytes.push(...fingerprint.split(":").map((byte) => parseInt(byte, 16)));
    for (const line of lines) {
        if (!line.startsWith("a=candidate:")) continue;
        const [, , protocol, , address, port, , type] = line.split(" ");
        const packed = packAddress(address);
        if (protocol.toLowerCase() !== "udp" || !packed) continue;
        if (!TYPES.includes(type)) continue;
        bytes.push(TYPES.indexOf(type) * 4 + packed.family, ...packed.bytes);
        bytes.push(Number(port) >> 8, Number(port) & 255);
    }
    bytes.push(...checksum(bytes));
    return btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
}

/** What a code stands for. The addresses are apart, so they can be tried more than once. */
export function decode(kind: PeerCodeKind, code: string) {
    const letters = code.replace(/\s+/g, "");
    if (letters.length > LONGEST || !/^[\w-]+$/.test(letters))
        throw new Error(MISTAKE);
    let binary: string;
    try {
        binary = atob(letters.replace(/-/g, "+").replace(/_/g, "/"));
    } catch {
        throw new Error(MISTAKE);
    }
    const all = Array.from(binary, (c) => c.charCodeAt(0));
    const bytes = all.slice(0, -2);
    if (!bytes.length || checksum(bytes).join() !== all.slice(-2).join())
        throw new Error(MISTAKE);

    let position = 0;
    const take = (count: number) => {
        if (position + count > bytes.length) throw new Error(MISTAKE);
        return bytes.slice(position, (position += count));
    };
    const [first] = take(1);
    const actual = KINDS[first % KINDS.length];
    if (Math.floor(first / KINDS.length) !== VERSION)
        throw new Error("This code is from another version of the game");
    if (actual !== kind)
        throw new Error(`This is an ${actual}, not an ${kind}`);

    // The other side can write anything here, so don't let it add lines of its own.
    const takeText = (shortest: number) => {
        const [length] = take(1);
        const text = String.fromCharCode(...take(length));
        if (length < shortest || !/^[A-Za-z0-9+/]+$/.test(text))
            throw new Error(MISTAKE);
        return text;
    };
    const name = takeText(4);
    const password = takeText(22);
    const fingerprint = take(SHA256).map((byte) => hex(byte, 2).toUpperCase());
    const candidates: string[] = [];
    while (position < bytes.length) {
        const [head] = take(1);
        const type = Math.floor(head / 4);
        const family = head % 4;
        if (type >= TYPES.length || family > HIDDEN) throw new Error(MISTAKE);
        const address = unpackAddress(family, take(family === IPV4 ? 4 : 16));
        const [high, low] = take(2);
        const index = candidates.length;
        const priority =
            PREFERENCES[type] * 2 ** 24 + (65535 - index) * 2 ** 8 + 255;
        candidates.push(
            `candidate:${index + 1} 1 udp ${priority} ${address} ${high * 256 + low} typ ${TYPES[type]}` +
                (type ? " raddr 0.0.0.0 rport 0" : ""),
        );
    }
    const sdp = [
        "v=0",
        "o=- 1 1 IN IP4 127.0.0.1",
        "s=-",
        "t=0 0",
        "a=group:BUNDLE 0",
        "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
        "c=IN IP4 0.0.0.0",
        `a=ice-ufrag:${name}`,
        `a=ice-pwd:${password}`,
        "a=ice-options:trickle",
        `a=fingerprint:sha-256 ${fingerprint.join(":")}`,
        `a=setup:${kind === "invite" ? "actpass" : "active"}`,
        "a=mid:0",
        "a=sctp-port:5000",
        "a=max-message-size:262144",
        "",
    ].join("\r\n");
    return { sdp, candidates };
}

function packAddress(address: string) {
    if (/^\d+(\.\d+){3}$/.test(address))
        return { family: IPV4, bytes: address.split(".").map(Number) };
    const id = /^([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.local$/i.exec(
        address,
    );
    if (id) return { family: HIDDEN, bytes: pairs(id[1].replace(/-/g, "")) };
    if (!/^[\da-f:]+$/i.test(address)) return null;
    const [start, end] = address
        .split("::")
        .map((part) => (part ? part.split(":") : []));
    const missing = 8 - start.length - (end?.length ?? 0);
    const groups = [
        ...start,
        ...Array.from({ length: Math.max(0, missing) }, () => "0"),
        ...(end ?? []),
    ];
    if (groups.length !== 8) return null;
    return {
        family: IPV6,
        bytes: pairs(groups.map((group) => group.padStart(4, "0")).join("")),
    };
}

function unpackAddress(family: number, bytes: number[]) {
    if (family === IPV4) return bytes.join(".");
    if (family === IPV6)
        return Array.from({ length: 8 }, (_, i) =>
            (bytes[i * 2] * 256 + bytes[i * 2 + 1]).toString(16),
        ).join(":");
    const id = bytes.map((byte) => hex(byte, 2)).join("");
    return `${id.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")}.local`;
}

function pairs(digits: string) {
    return (digits.match(/../g) ?? []).map((byte) => parseInt(byte, 16));
}

function hex(value: number, digits: number) {
    return value.toString(16).padStart(digits, "0");
}

/** To notice when a part of the code is missing. */
function checksum(bytes: number[]) {
    let hash = 0x811c9dc5;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
    hash ^= hash >>> 16;
    return [(hash >>> 8) & 255, hash & 255];
}
