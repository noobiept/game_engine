/**
 * Whether the browser can connect to itself, without the engine. A VPN on the same computer can stop it.
 *
 * `scripts/test-site.mjs` also runs it in a page, so it can't use anything from outside of it.
 */
export async function canConnect() {
    const host = new RTCPeerConnection();
    const guest = new RTCPeerConnection();
    const sendAddresses = (from: RTCPeerConnection, to: RTCPeerConnection) => {
        from.onicecandidate = ({ candidate }) => {
            // one that comes too late doesn't matter
            if (candidate) to.addIceCandidate(candidate).catch(() => {});
        };
    };

    sendAddresses(host, guest);
    sendAddresses(guest, host);

    try {
        host.createDataChannel("test");
        const offer = await host.createOffer();
        await host.setLocalDescription(offer);
        await guest.setRemoteDescription(offer);
        const answer = await guest.createAnswer();
        await guest.setLocalDescription(answer);
        await host.setRemoteDescription(answer);

        return await new Promise<boolean>((resolve) => {
            host.onconnectionstatechange = () => {
                if (host.connectionState === "connected") resolve(true);
                if (host.connectionState === "failed") resolve(false);
            };
            setTimeout(resolve, 5000, false);
        });
    } finally {
        host.close();
        guest.close();
    }
}
