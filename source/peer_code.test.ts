import { describe, expect, test } from "vitest";
import { decode, encode } from "./peer_code";

const FINGERPRINT = Array.from({ length: 32 }, (_, i) =>
    (i * 7).toString(16).padStart(2, "0").toUpperCase(),
).join(":");

const chrome = `v=0
o=- 7361277036810251274 2 IN IP4 127.0.0.1
s=-
t=0 0
a=group:BUNDLE 0
a=extmap-allow-mixed
a=msid-semantic: WMS
m=application 9 UDP/DTLS/SCTP webrtc-datachannel
c=IN IP4 0.0.0.0
a=candidate:3605676545 1 udp 2113937151 49cff4e8-1b33-4ccc-84ca-b3bc7fe55b11.local 58937 typ host generation 0 network-cost 999
a=candidate:842163049 1 udp 1677729535 203.0.113.7 46154 typ srflx raddr 0.0.0.0 rport 0 generation 0 network-cost 999
a=candidate:842163050 1 tcp 1518280447 192.168.1.5 9 typ host tcptype active generation 0
a=ice-ufrag:s7+u
a=ice-pwd:GwLNOyvvH+4NEe/r/Q5ntlso
a=ice-options:trickle
a=fingerprint:sha-256 ${FINGERPRINT}
a=setup:actpass
a=mid:0
a=sctp-port:5000
a=max-message-size:262144
`.replace(/\n/g, "\r\n");

const firefox = `v=0
o=mozilla...THIS_IS_SDPARTA-99.0 4611731400430051336 0 IN IP4 0.0.0.0
s=-
t=0 0
a=sendrecv
a=fingerprint:sha-256 ${FINGERPRINT}
a=group:BUNDLE 0
a=ice-options:trickle
a=msid-semantic:WMS *
m=application 54321 UDP/DTLS/SCTP webrtc-datachannel
c=IN IP4 192.168.1.5
a=candidate:0 1 UDP 2122252543 192.168.1.5 54321 typ host
a=candidate:1 1 UDP 2122187007 2001:db8::8a2e:370:7334 54322 typ host
a=candidate:2 1 UDP 8331263 198.51.100.9 3478 typ relay raddr 198.51.100.9 rport 3478
a=sendrecv
a=end-of-candidates
a=ice-pwd:0123456789abcdef0123456789abcdef
a=ice-ufrag:89abcdef
a=mid:0
a=setup:active
a=sctp-port:5000
a=max-message-size:1073741823
`.replace(/\n/g, "\r\n");

const endpoints = (candidates: string[]) =>
    candidates.map((candidate) => {
        const [, , , , address, port, , type] = candidate.split(" ");
        return `${type} ${address} ${port}`;
    });

describe("a code", () => {
    test("has what the other browser needs", () => {
        const code = encode("invite", chrome);
        const { sdp, candidates } = decode("invite", code);
        for (const line of [
            "a=ice-ufrag:s7+u",
            "a=ice-pwd:GwLNOyvvH+4NEe/r/Q5ntlso",
            `a=fingerprint:sha-256 ${FINGERPRINT}`,
            "a=setup:actpass",
        ])
            expect(sdp.split("\r\n")).toContain(line);
        // Without the TCP one, which can't be used for this.
        expect(endpoints(candidates)).toEqual([
            "host 49cff4e8-1b33-4ccc-84ca-b3bc7fe55b11.local 58937",
            "srflx 203.0.113.7 46154",
        ]);
    });

    test("works for other browsers, IPv6 and relays", () => {
        const { sdp, candidates } = decode("answer", encode("answer", firefox));
        expect(sdp).toContain("a=ice-pwd:0123456789abcdef0123456789abcdef\r\n");
        expect(sdp).toContain("a=setup:active\r\n");
        expect(endpoints(candidates)).toEqual([
            "host 192.168.1.5 54321",
            "host 2001:db8:0:0:0:8a2e:370:7334 54322",
            "relay 198.51.100.9 3478",
        ]);
    });

    test("is short, and fine in a link", () => {
        const code = encode("invite", chrome);
        expect(code).toMatch(/^[\w-]+$/);
        expect(code.length).toBeLessThan(140);
    });

    test("can have spaces and line breaks around and in it", () => {
        const code = encode("invite", chrome);
        const wrapped = ` ${code.slice(0, 40)}\n${code.slice(40)}\r\n`;
        expect(decode("invite", wrapped)).toEqual(decode("invite", code));
    });
});

describe("a wrong code", () => {
    const code = encode("invite", chrome);

    test("is rejected when a part is missing or different", () => {
        for (let i = 0; i < code.length; i++) {
            expect(() => decode("invite", code.slice(0, i))).toThrow("code");
            const other = code[i] === "A" ? "B" : "A";
            // The last letter can have bits that don't matter.
            if (i < code.length - 1)
                expect(() =>
                    decode(
                        "invite",
                        code.slice(0, i) + other + code.slice(i + 1),
                    ),
                ).toThrow("code");
        }
    });

    test("is rejected with its reason when it's the other kind", () => {
        expect(() => decode("answer", code)).toThrow(
            "an invite, not an answer",
        );
        expect(() => decode("invite", encode("answer", firefox))).toThrow(
            "an answer, not an invite",
        );
    });

    test("can't add lines to the description of the connection", () => {
        const evil = chrome.replace("a=ice-ufrag:s7+u", "a=ice-ufrag:s7\nu");
        expect(() => decode("invite", encode("invite", evil))).toThrow();
    });

    test.each(["", "hello", "🥋", "https://example.com", "A".repeat(9999)])(
        "%j is rejected",
        (text) => {
            expect(() => decode("invite", text)).toThrow("code");
        },
    );
});
