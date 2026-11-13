export function applyCharacterVerticalVelocityInput(character, inputY) {
    const velocityY = Number(inputY) || 0;
    if (Math.abs(velocityY) > 0.0001) {
        character._kccVerticalVelocity = velocityY;
        character._kccVerticalVelocityDriven = true;
        character._kccGrounded = false;
    } else if (character._kccVerticalVelocityDriven) {
        character._kccVerticalVelocity = 0;
        character._kccVerticalVelocityDriven = false;
    }
}
