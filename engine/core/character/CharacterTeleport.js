export function syncCharacterKinematicPose(body, position, rotation, isPlaying) {
    if (!body) return;

    // A position set by gameplay logic is a teleport. The next character
    // controller update reads translation(), so the body must move now.
    body.setTranslation(position, true);
    body.setRotation(rotation, true);

    if (isPlaying) {
        body.setNextKinematicTranslation?.(position);
        body.setNextKinematicRotation?.(rotation);
    }
}
