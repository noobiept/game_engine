/** Whether a shockwave with these values moves anything. */
export function movesPicture(
    radius: number,
    thickness: number,
    strength: number,
) {
    return (
        radius >= 0 &&
        thickness > 0 &&
        strength !== 0 &&
        Number.isFinite(radius + thickness + strength)
    );
}

/**
 * How far a shockwave moves what's at a distance from its center: by its strength at the ring's radius, fading to
 * nothing half its thickness away. It never moves by more than half the distance, so nothing crosses the center. The
 * WebGPU shader (`SHOCKWAVE_SHADER`) calculates the same.
 */
export function shiftAt(
    distance: number,
    radius: number,
    half: number,
    strength: number,
) {
    const fromRing = (distance - radius) / half;
    const fade = Math.max(1 - fromRing * fromRing, 0);
    const most = distance / 2;

    return Math.min(Math.max(strength * fade * fade, -most), most);
}
