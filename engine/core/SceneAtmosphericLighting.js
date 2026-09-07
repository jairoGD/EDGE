// Atmospheric color evaluation follows the inexpensive Preetham daylight model used by Three.js Sky.
// Paper: https://doi.org/10.1145/311535.311545
// Three.js reference: https://github.com/mrdoob/three.js/blob/r182/examples/jsm/objects/Sky.js

export const DEFAULT_SCENE_LIGHTING_SETTINGS = Object.freeze({
    method: 'default',
    timeOfDay: 12,
    azimuth: 0,
    horizonHeight: 0,
    intensity: 0.6,
    turbidity: 3,
    rayleigh: 2,
    tint: 0xffffff,
    sunriseColor: 0xffb06a,
    sunsetColor: 0xff754d,
    daySkyColor: 0x73b5ff,
    nightSkyColor: 0x07132f,
    directionalLightUUID: '',
    sunEnabled: true,
    sunColor: 0xfff1cf,
    sunSize: 2,
    sunTexturePath: '',
    moonEnabled: true,
    moonColor: 0xc8d8ff,
    moonSize: 2.5,
    moonGlow: 0.35,
    moonTexturePath: '',
    starsEnabled: true,
    starsColor: 0xdde8ff,
    starsSeed: 1,
    starsAmount: 0.45,
    starsBrightness: 1,
    starsSize: 1,
    starsSizeVariation: 0.65,
    starsDistributionVariation: 0.55
});

function clampNumber(value, fallback, min, max) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, Math.min(max, numeric));
}

function normalizeColor(value, fallback) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.max(0, Math.min(0xffffff, Math.floor(value)));
    }
    if (typeof value === 'string') {
        const normalized = value.trim();
        const hex = normalized.match(/^(?:#|0x)([0-9a-f]{6})$/i);
        if (hex) return Number.parseInt(hex[1], 16);
        const numeric = Number(normalized);
        if (Number.isFinite(numeric)) return Math.max(0, Math.min(0xffffff, Math.floor(numeric)));
    }
    return fallback;
}

function normalizeTexturePath(value) {
    return String(value || '').trim().replace(/\\/g, '/');
}

export function createDefaultSceneLightingSettings() {
    return { ...DEFAULT_SCENE_LIGHTING_SETTINGS };
}

export function normalizeSceneLightingSettings(source = {}) {
    const defaults = DEFAULT_SCENE_LIGHTING_SETTINGS;
    return {
        method: String(source.method || '').trim().toLowerCase() === 'atmospheric' ? 'atmospheric' : 'default',
        timeOfDay: clampNumber(source.timeOfDay, defaults.timeOfDay, 0, 24),
        azimuth: clampNumber(source.azimuth, defaults.azimuth, -36000, 36000),
        horizonHeight: clampNumber(source.horizonHeight, defaults.horizonHeight, -45, 45),
        intensity: clampNumber(source.intensity, defaults.intensity, 0, 4),
        turbidity: clampNumber(source.turbidity, defaults.turbidity, 1, 20),
        rayleigh: clampNumber(source.rayleigh, defaults.rayleigh, 0, 4),
        tint: normalizeColor(source.tint, defaults.tint),
        sunriseColor: normalizeColor(source.sunriseColor, defaults.sunriseColor),
        sunsetColor: normalizeColor(source.sunsetColor, defaults.sunsetColor),
        daySkyColor: normalizeColor(source.daySkyColor, defaults.daySkyColor),
        nightSkyColor: normalizeColor(source.nightSkyColor, defaults.nightSkyColor),
        directionalLightUUID: String(source.directionalLightUUID || '').trim(),
        sunEnabled: source.sunEnabled !== false,
        sunColor: normalizeColor(source.sunColor, defaults.sunColor),
        sunSize: clampNumber(source.sunSize, defaults.sunSize, 0.1, 20),
        sunTexturePath: normalizeTexturePath(source.sunTexturePath),
        moonEnabled: source.moonEnabled !== false,
        moonColor: normalizeColor(source.moonColor, defaults.moonColor),
        moonSize: clampNumber(source.moonSize, defaults.moonSize, 0.1, 20),
        moonGlow: clampNumber(source.moonGlow, defaults.moonGlow, 0, 2),
        moonTexturePath: normalizeTexturePath(source.moonTexturePath),
        starsEnabled: source.starsEnabled !== false,
        starsColor: normalizeColor(source.starsColor, defaults.starsColor),
        starsSeed: clampNumber(source.starsSeed, defaults.starsSeed, 0, 100000),
        starsAmount: clampNumber(source.starsAmount, defaults.starsAmount, 0, 1),
        starsBrightness: clampNumber(source.starsBrightness, defaults.starsBrightness, 0, 5),
        starsSize: clampNumber(source.starsSize, defaults.starsSize, 0.25, 3),
        starsSizeVariation: clampNumber(source.starsSizeVariation, defaults.starsSizeVariation, 0, 1),
        starsDistributionVariation: clampNumber(source.starsDistributionVariation, defaults.starsDistributionVariation, 0, 1)
    };
}

export function getAtmosphericCelestialDirections(source = {}) {
    const settings = normalizeSceneLightingSettings(source);
    const solarAngle = ((settings.timeOfDay - 6) / 24) * Math.PI * 2;
    const azimuth = settings.azimuth * Math.PI / 180;
    const horizontal = Math.cos(solarAngle);
    const sun = {
        x: horizontal * Math.sin(azimuth),
        y: Math.sin(solarAngle),
        z: horizontal * Math.cos(azimuth)
    };
    return {
        sun,
        moon: { x: -sun.x, y: -sun.y, z: -sun.z }
    };
}

export function computeAtmosphericCelestialVisibility(source = {}) {
    const settings = normalizeSceneLightingSettings(source);
    const directions = getAtmosphericCelestialDirections(settings);
    const horizonY = Math.sin(settings.horizonHeight * Math.PI / 180);
    const evaluateBody = (direction, angularSize, enabled) => {
        if (!enabled) return 0;
        const fadeDegrees = Math.max(4, Math.min(12, angularSize * 1.5));
        const fadeHeight = Math.sin(fadeDegrees * Math.PI / 180);
        const radiusHeight = Math.sin(Math.max(0.1, angularSize * 0.5) * Math.PI / 180);
        const horizonFade = smoothstep(-radiusHeight, fadeHeight, direction.y - horizonY);
        const hemisphereFade = smoothstep(0, fadeHeight, direction.y);
        return clamp(horizonFade * hemisphereFade);
    };
    return {
        sun: evaluateBody(directions.sun, settings.sunSize, settings.sunEnabled),
        moon: evaluateBody(directions.moon, settings.moonSize, settings.moonEnabled)
    };
}

function clamp(value, min = 0, max = 1) {
    return Math.max(min, Math.min(max, value));
}

function smoothstep(min, max, value) {
    const t = clamp((value - min) / Math.max(0.000001, max - min));
    return t * t * (3 - 2 * t);
}

function multiply3(a, b) {
    return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

function evaluatePreethamSky(direction, sun, settings) {
    const totalRayleigh = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
    const mieConst = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
    const cutoffAngle = 1.6110731556870734;
    const steepness = 1.5;
    const sunZenithCos = clamp(sun.y, -1, 1);
    const sunEnergy = 1000 * Math.max(0, 1 - Math.exp(-((cutoffAngle - Math.acos(sunZenithCos)) / steepness)));
    const sunFade = 1 - clamp(1 - Math.exp(sun.y), 0, 1);
    const rayleighCoefficient = Math.max(0, settings.rayleigh - (1 - sunFade));
    const betaR = totalRayleigh.map((value) => value * rayleighCoefficient);
    const mieScale = 0.434 * ((0.2 * settings.turbidity) * 1e-17) * 0.005;
    const betaM = mieConst.map((value) => value * mieScale);

    const zenithAngle = Math.acos(Math.max(0, direction.y));
    const zenithDegrees = zenithAngle * 180 / Math.PI;
    const inverse = 1 / (Math.cos(zenithAngle) + 0.15 * Math.pow(Math.max(0.001, 93.885 - zenithDegrees), -1.253));
    const sR = 8400 * inverse;
    const sM = 1250 * inverse;
    const extinction = betaR.map((value, index) => Math.exp(-(value * sR + betaM[index] * sM)));

    const cosTheta = clamp(direction.x * sun.x + direction.y * sun.y + direction.z * sun.z, -1, 1);
    const phaseInput = cosTheta * 0.5 + 0.5;
    const rayleighPhase = 0.05968310365946075 * (1 + phaseInput * phaseInput);
    const g = 0.8;
    const g2 = g * g;
    const hgPhase = 0.07957747154594767 * ((1 - g2) / Math.pow(Math.max(0.000001, 1 - 2 * g * cosTheta + g2), 1.5));

    const scatter = betaR.map((value, index) => {
        const denominator = Math.max(1e-12, value + betaM[index]);
        return ((value * rayleighPhase + betaM[index] * hgPhase) / denominator);
    });
    let lin = scatter.map((value, index) => Math.pow(Math.max(0, sunEnergy * value * (1 - extinction[index])), 1.5));
    const horizonMix = clamp(Math.pow(1 - sun.y, 5), 0, 1);
    const forward = scatter.map((value, index) => Math.sqrt(Math.max(0, sunEnergy * value * extinction[index])));
    lin = lin.map((value, index) => value * (1 + (forward[index] - 1) * horizonMix));

    const texColor = lin.map((value, index) => (value + 0.1 * extinction[index]) * 0.04);
    texColor[1] += 0.0003;
    texColor[2] += 0.00075;
    const gamma = 1 / (1.2 + 1.2 * sunFade);
    return texColor.map((value) => Math.pow(Math.max(0, value), gamma));
}

function hexToLinearRgb(hex) {
    const srgb = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    return srgb.map((value) => value <= 0.04045
        ? value / 12.92
        : Math.pow((value + 0.055) / 1.055, 2.4));
}

function evaluatePreethamSolarTransmittance(sun, settings) {
    const betaRayleighBase = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
    const mieConst = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
    const sunFade = 1 - clamp(1 - Math.exp(sun.y), 0, 1);
    const rayleighCoefficient = Math.max(0, settings.rayleigh - (1 - sunFade));
    const betaR = betaRayleighBase.map((value) => value * rayleighCoefficient);
    const mieScale = 0.434 * ((0.2 * settings.turbidity) * 1e-17) * 0.005;
    const betaM = mieConst.map((value) => value * mieScale);
    const zenithAngle = Math.acos(clamp(Math.max(0.001, sun.y), 0, 1));
    const zenithDegrees = zenithAngle * 180 / Math.PI;
    const airMass = 1 / (Math.cos(zenithAngle) + 0.15 * Math.pow(Math.max(0.001, 93.885 - zenithDegrees), -1.253));
    const transmittance = betaR.map((value, index) => Math.exp(-(value * 8400 * airMass + betaM[index] * 1250 * airMass)));
    const maximum = Math.max(transmittance[0], transmittance[1], transmittance[2], 0.000001);
    return transmittance.map((value) => value / maximum);
}

export function computeAtmosphericAmbient(source = {}) {
    const settings = normalizeSceneLightingSettings(source);
    const { sun } = getAtmosphericCelestialDirections(settings);
    const horizonY = Math.sin(settings.horizonHeight * Math.PI / 180);
    const effectiveSunHeight = sun.y - horizonY;
    const accumulated = [0, 0, 0];
    let totalWeight = 0;
    const sampleCount = 16;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let index = 0; index < sampleCount; index += 1) {
        const y = (index + 0.5) / sampleCount;
        const radius = Math.sqrt(Math.max(0, 1 - y * y));
        const phi = index * goldenAngle;
        const direction = { x: Math.cos(phi) * radius, y, z: Math.sin(phi) * radius };
        const sample = evaluatePreethamSky(direction, sun, settings);
        accumulated[0] += sample[0];
        accumulated[1] += sample[1];
        accumulated[2] += sample[2];
        totalWeight += 1;
    }

    const horizontalLength = Math.hypot(sun.x, sun.z);
    if (horizontalLength > 0.0001) {
        const sunwardElevation = Math.sin(12 * Math.PI / 180);
        const sunwardHorizontal = Math.sqrt(1 - sunwardElevation * sunwardElevation);
        const sunward = {
            x: (sun.x / horizontalLength) * sunwardHorizontal,
            y: sunwardElevation,
            z: (sun.z / horizontalLength) * sunwardHorizontal
        };
        const sample = evaluatePreethamSky(sunward, sun, settings);
        const weight = 3;
        accumulated[0] += sample[0] * weight;
        accumulated[1] += sample[1] * weight;
        accumulated[2] += sample[2] * weight;
        totalWeight += weight;
    }

    const average = accumulated.map((value) => value / Math.max(1, totalWeight));
    const maxChannel = Math.max(average[0], average[1], average[2], 0.000001);
    const tint = hexToLinearRgb(settings.tint).map((value) => 1 + (value - 1) * 0.20);
    const normalizedColor = multiply3(average.map((value) => value / maxChannel), tint);
    const colorMax = Math.max(normalizedColor[0], normalizedColor[1], normalizedColor[2], 0.000001);
    let color = normalizedColor.map((value) => clamp(value / colorMax, 0, 1));

    const civilTwilight = Math.sin(-6 * Math.PI / 180);
    const daylight = smoothstep(civilTwilight, Math.sin(25 * Math.PI / 180), effectiveSunHeight);
    const twilightPresence = smoothstep(civilTwilight, Math.sin(2 * Math.PI / 180), effectiveSunHeight);
    const lowSun = 1 - smoothstep(0, Math.sin(20 * Math.PI / 180), Math.max(0, effectiveSunHeight));
    const twilightMix = twilightPresence * lowSun;
    const isMorning = settings.timeOfDay < 12;
    const twilightColor = hexToLinearRgb(isMorning ? settings.sunriseColor : settings.sunsetColor);
    const twilightMax = Math.max(twilightColor[0], twilightColor[1], twilightColor[2], 0.000001);
    const normalizedTwilightColor = twilightColor.map((value) => value / twilightMax);
    const solarTransmittance = evaluatePreethamSolarTransmittance(sun, settings);
    const physicalTwilight = color.map((value, index) => value + (solarTransmittance[index] - value) * twilightMix * 0.35);
    color = physicalTwilight.map((value, index) => value + (normalizedTwilightColor[index] - value) * twilightMix * 0.82);

    const daySource = hexToLinearRgb(settings.daySkyColor);
    const dayMax = Math.max(daySource[0], daySource[1], daySource[2], 0.000001);
    const dayColor = daySource.map((value) => value / dayMax);
    const highDayMix = daylight * (1 - lowSun) * 0.62;
    color = color.map((value, index) => value + (dayColor[index] - value) * highDayMix);

    const nightMix = 1 - smoothstep(civilTwilight, 0, effectiveSunHeight);
    const nightSource = hexToLinearRgb(settings.nightSkyColor);
    const nightMax = Math.max(nightSource[0], nightSource[1], nightSource[2], 0.000001);
    const nightColor = nightSource.map((value) => value / nightMax);
    color = color.map((value, index) => value + (nightColor[index] - value) * nightMix);
    const finalColorMax = Math.max(color[0], color[1], color[2], 0.000001);
    color = color.map((value) => clamp(value / finalColorMax, 0, 1));

    const moonAboveHorizon = settings.moonEnabled ? smoothstep(0, 0.25, -sun.y - horizonY) : 0;
    const brightness = clamp(0.018 + daylight * 0.982 + moonAboveHorizon * 0.06, 0.018, 1);
    const directionalLightFactor = settings.sunEnabled && effectiveSunHeight > 0.000001
        ? smoothstep(0, Math.sin(12 * Math.PI / 180), effectiveSunHeight)
        : 0;
    return {
        color,
        intensity: settings.intensity * brightness,
        daylight,
        directionalLightFactor,
        sunDirection: sun,
        moonDirection: { x: -sun.x, y: -sun.y, z: -sun.z }
    };
}

function mixRgb(a, b, amount) {
    const t = clamp(amount);
    return a.map((value, index) => value + (b[index] - value) * t);
}

function scaleRgb(color, scale) {
    return color.map((value) => clamp(value * scale));
}

export function computeAtmosphericCloudAppearance(source = {}, cloudSource = {}) {
    const settings = normalizeSceneLightingSettings(source);
    const { sun, moon } = getAtmosphericCelestialDirections(settings);
    const horizonY = Math.sin(settings.horizonHeight * Math.PI / 180);
    const effectiveSunHeight = sun.y - horizonY;
    const effectiveMoonHeight = moon.y - horizonY;
    const tint = hexToLinearRgb(settings.tint).map((value) => 1 + (value - 1) * 0.12);
    const daySky = hexToLinearRgb(settings.daySkyColor);
    const nightSky = hexToLinearRgb(settings.nightSkyColor);
    const moonColor = hexToLinearRgb(settings.moonColor);
    const sceneTwilightColor = hexToLinearRgb(settings.timeOfDay < 12 ? settings.sunriseColor : settings.sunsetColor);
    const cloudSunriseColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericSunriseColor, 0xffd2ad));
    const cloudSunsetColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericSunsetColor, 0xff9a78));
    const cloudDayColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericDayColor, 0xffffff));
    const cloudNightColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericNightColor, 0x263653));
    const cloudSunriseShadowColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericSunriseShadowColor, 0x9c7168));
    const cloudSunsetShadowColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericSunsetShadowColor, 0x874f53));
    const cloudDayShadowColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericDayShadowColor, 0x9aa9bf));
    const cloudNightShadowColor = hexToLinearRgb(normalizeColor(cloudSource.atmosphericNightShadowColor, 0x10182a));
    const cloudTwilightColor = settings.timeOfDay < 12 ? cloudSunriseColor : cloudSunsetColor;
    const cloudTwilightShadowColor = settings.timeOfDay < 12 ? cloudSunriseShadowColor : cloudSunsetShadowColor;

    const civilTwilight = Math.sin(-6 * Math.PI / 180);
    const daylight = smoothstep(civilTwilight, Math.sin(22 * Math.PI / 180), effectiveSunHeight);
    const twilight = smoothstep(Math.sin(-8 * Math.PI / 180), Math.sin(1 * Math.PI / 180), effectiveSunHeight)
        * (1 - smoothstep(Math.sin(1 * Math.PI / 180), Math.sin(24 * Math.PI / 180), effectiveSunHeight));
    const moonVisibility = settings.moonEnabled ? smoothstep(0, 0.35, effectiveMoonHeight) : 0;

    const daylightCloudBase = cloudDayColor;
    const daylightShadowBase = mixRgb(cloudDayShadowColor, daySky, 0.08);
    const daylightCloud = multiply3(daylightCloudBase, tint);
    const daylightShadow = multiply3(daylightShadowBase, tint);
    const moonlitCloud = multiply3(mixRgb(cloudNightColor, moonColor, moonVisibility * 0.18), tint);
    const moonlitShadow = multiply3(
        mixRgb(mixRgb(cloudNightShadowColor, nightSky, 0.08), scaleRgb(moonColor, 0.25), moonVisibility * 0.10),
        tint
    );
    const twilightCloud = multiply3(mixRgb(cloudTwilightColor, sceneTwilightColor, 0.14), tint);
    const twilightShadow = multiply3(mixRgb(cloudTwilightShadowColor, sceneTwilightColor, 0.08), tint);

    let color = mixRgb(moonlitCloud, daylightCloud, daylight);
    let shadowColor = mixRgb(moonlitShadow, daylightShadow, daylight);
    color = mixRgb(color, twilightCloud, twilight * 0.82);
    shadowColor = mixRgb(shadowColor, twilightShadow, twilight * 0.72);

    const nightOpacity = 0.18 + moonVisibility * 0.12;
    let opacity = nightOpacity + (0.82 - nightOpacity) * daylight;
    opacity += (0.58 - opacity) * twilight * 0.72;

    return {
        color: color.map((value) => clamp(value)),
        shadowColor: shadowColor.map((value) => clamp(value)),
        opacity: clamp(opacity),
        daylight,
        twilight,
        moonVisibility
    };
}

const ATMOSPHERIC_SKY_VERTEX_SHADER = `
uniform vec3 uSunDirection;
uniform float uRayleigh;
uniform float uTurbidity;

varying vec3 vSkyDirection;
varying vec3 vSunDirection;
varying float vSunFade;
varying float vSunEnergy;
varying vec3 vBetaR;
varying vec3 vBetaM;

const float SKY_E = 2.71828182845904523536;
const vec3 SKY_TOTAL_RAYLEIGH = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 SKY_MIE_CONST = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);

float skySunIntensity(float zenithAngleCos) {
    const float cutoffAngle = 1.6110731556870734;
    const float steepness = 1.5;
    const float energy = 1000.0;
    zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0);
    return energy * max(0.0, 1.0 - pow(SKY_E, -((cutoffAngle - acos(zenithAngleCos)) / steepness)));
}

vec3 skyTotalMie(float turbidity) {
    float c = (0.2 * turbidity) * 10E-18;
    return 0.434 * c * SKY_MIE_CONST;
}

void main() {
    vSkyDirection = normalize(position);
    vSunDirection = normalize(uSunDirection);
    vSunEnergy = skySunIntensity(dot(vSunDirection, vec3(0.0, 1.0, 0.0)));
    vSunFade = 1.0 - clamp(1.0 - exp(vSunDirection.y), 0.0, 1.0);
    float rayleighCoefficient = max(0.0, uRayleigh - (1.0 - vSunFade));
    vBetaR = SKY_TOTAL_RAYLEIGH * rayleighCoefficient;
    vBetaM = skyTotalMie(uTurbidity) * 0.005;

    vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    clipPosition.z = clipPosition.w;
    gl_Position = clipPosition;
}
`;

const ATMOSPHERIC_SKY_FRAGMENT_SHADER = `
uniform vec3 uTint;
uniform vec3 uMoonColor;
uniform vec3 uSunriseColor;
uniform vec3 uSunsetColor;
uniform vec3 uDaySkyColor;
uniform vec3 uNightSkyColor;
uniform vec3 uStarsColor;
uniform float uMorning;
uniform float uHorizonHeight;
uniform float uStarsEnabled;
uniform float uStarsSeed;
uniform float uStarsAmount;
uniform float uStarsBrightness;
uniform float uStarsSize;
uniform float uStarsSizeVariation;
uniform float uStarsDistributionVariation;

varying vec3 vSkyDirection;
varying vec3 vSunDirection;
varying float vSunFade;
varying float vSunEnergy;
varying vec3 vBetaR;
varying vec3 vBetaM;

const float SKY_PI = 3.14159265358979323846;
const float SKY_RAYLEIGH_ZENITH_LENGTH = 8.4E3;
const float SKY_MIE_ZENITH_LENGTH = 1.25E3;
const float SKY_THREE_OVER_SIXTEEN_PI = 0.05968310365946075;
const float SKY_ONE_OVER_FOUR_PI = 0.07957747154594767;

float skyRayleighPhase(float cosTheta) {
    return SKY_THREE_OVER_SIXTEEN_PI * (1.0 + pow(cosTheta, 2.0));
}

float skyHenyeyGreensteinPhase(float cosTheta, float g) {
    float g2 = g * g;
    float inverse = 1.0 / pow(max(0.000001, 1.0 - 2.0 * g * cosTheta + g2), 1.5);
    return SKY_ONE_OVER_FOUR_PI * ((1.0 - g2) * inverse);
}

float starHash(vec3 value) {
    value = fract(value * 0.1031);
    value += dot(value, value.yzx + 33.33);
    return fract((value.x + value.y) * value.z);
}

vec3 starCubeFace(vec3 direction) {
    vec3 axis = abs(direction);
    vec2 faceUv;
    float faceIndex;
    if (axis.x >= axis.y && axis.x >= axis.z) {
        faceUv = direction.x > 0.0 ? vec2(-direction.z, direction.y) / axis.x : vec2(direction.z, direction.y) / axis.x;
        faceIndex = direction.x > 0.0 ? 0.0 : 1.0;
    } else if (axis.y >= axis.z) {
        faceUv = direction.y > 0.0 ? vec2(direction.x, -direction.z) / axis.y : vec2(direction.x, direction.z) / axis.y;
        faceIndex = direction.y > 0.0 ? 2.0 : 3.0;
    } else {
        faceUv = direction.z > 0.0 ? vec2(direction.x, direction.y) / axis.z : vec2(-direction.x, direction.y) / axis.z;
        faceIndex = direction.z > 0.0 ? 4.0 : 5.0;
    }
    return vec3(faceUv * 0.5 + 0.5, faceIndex);
}

float starDistributionNoise(vec3 cubeFace) {
    vec2 position = cubeFace.xy * 7.0;
    vec2 cell = floor(position);
    vec2 blend = fract(position);
    blend = blend * blend * (3.0 - 2.0 * blend);
    float faceSeed = cubeFace.z * 53.0 + uStarsSeed * 0.71;
    float bottomLeft = starHash(vec3(cell, faceSeed));
    float bottomRight = starHash(vec3(cell + vec2(1.0, 0.0), faceSeed));
    float topLeft = starHash(vec3(cell + vec2(0.0, 1.0), faceSeed));
    float topRight = starHash(vec3(cell + vec2(1.0), faceSeed));
    return mix(mix(bottomLeft, bottomRight, blend.x), mix(topLeft, topRight, blend.x), blend.y);
}

float proceduralStars(vec3 direction) {
    const float STAR_GRID_SIZE = 96.0;
    vec3 cubeFace = starCubeFace(direction);
    vec2 gridPosition = cubeFace.xy * STAR_GRID_SIZE;
    vec2 cell = floor(gridPosition);
    vec2 localPosition = fract(gridPosition) - 0.5;
    vec3 seededCell = vec3(
        cell + vec2(uStarsSeed * 13.17, uStarsSeed * 7.91),
        cubeFace.z + uStarsSeed * 0.37
    );
    float distribution = starDistributionNoise(cubeFace);
    float clusteredWeight = 0.12 + 3.1 * distribution * distribution;
    float distributionWeight = mix(1.0, clusteredWeight, uStarsDistributionVariation);
    float starProbability = min(0.48, 0.12 * uStarsAmount * distributionWeight);
    float existence = step(1.0 - starProbability, starHash(seededCell));
    vec2 offset = vec2(
        starHash(seededCell + vec3(17.0, 3.0, 11.0)),
        starHash(seededCell + vec3(5.0, 19.0, 23.0))
    ) - 0.5;
    offset *= 0.62;
    float sizeRandom = starHash(seededCell + vec3(29.0, 31.0, 37.0));
    float sizeMultiplier = mix(1.0 - 0.78 * uStarsSizeVariation, 1.0 + 1.35 * uStarsSizeVariation, sizeRandom);
    float radius = max(0.018, 0.075 * uStarsSize * sizeMultiplier);
    float star = 1.0 - smoothstep(radius * 0.28, radius, length(localPosition - offset));
    float intensityVariation = mix(0.45, 1.35, starHash(seededCell + vec3(41.0, 43.0, 47.0)));
    return existence * star * intensityVariation;
}

void main() {
    vec3 direction = normalize(vec3(vSkyDirection.x, vSkyDirection.y - uHorizonHeight, vSkyDirection.z));
    float effectiveSunHeight = vSunDirection.y - uHorizonHeight;
    float zenithAngle = acos(max(0.0, dot(vec3(0.0, 1.0, 0.0), direction)));
    float inverse = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / SKY_PI), -1.253));
    float sR = SKY_RAYLEIGH_ZENITH_LENGTH * inverse;
    float sM = SKY_MIE_ZENITH_LENGTH * inverse;
    vec3 extinction = exp(-(vBetaR * sR + vBetaM * sM));

    float cosTheta = dot(direction, vSunDirection);
    float rayleighPhase = skyRayleighPhase(cosTheta * 0.5 + 0.5);
    vec3 betaRTheta = vBetaR * rayleighPhase;
    float miePhase = skyHenyeyGreensteinPhase(cosTheta, 0.8);
    vec3 betaMTheta = vBetaM * miePhase;
    vec3 scatteringRatio = (betaRTheta + betaMTheta) / max(vBetaR + vBetaM, vec3(0.0000001));
    vec3 incoming = pow(max(vec3(0.0), vSunEnergy * scatteringRatio * (1.0 - extinction)), vec3(1.5));
    incoming *= mix(
        vec3(1.0),
        pow(max(vec3(0.0), vSunEnergy * scatteringRatio * extinction), vec3(0.5)),
        clamp(pow(1.0 - vSunDirection.y, 5.0), 0.0, 1.0)
    );

    float skyHeight = pow(max(direction.y, 0.0), 0.45);
    vec3 nightBase = uNightSkyColor * mix(0.32, 1.0, skyHeight);
    nightBase = mix(nightBase, uMoonColor * 0.07, skyHeight * smoothstep(0.0, 0.35, -vSunDirection.y - uHorizonHeight) * 0.18);
    vec3 lowOrderLight = vec3(0.1) * extinction;
    vec3 skyColor = (incoming + lowOrderLight) * 0.04 + vec3(0.0, 0.0003, 0.00075);
    skyColor = pow(max(skyColor, vec3(0.0)), vec3(1.0 / (1.2 + 1.2 * vSunFade)));
    float daylight = smoothstep(-0.104528, 0.104528, effectiveSunHeight);
    vec3 dayPalette = uDaySkyColor * mix(0.46, 1.0, skyHeight);
    float highDay = smoothstep(0.173648, 0.5, effectiveSunHeight);
    skyColor = mix(skyColor, dayPalette, highDay * 0.62);

    vec3 twilightColor = mix(uSunsetColor, uSunriseColor, uMorning);
    float twilightAltitude = smoothstep(-0.104528, 0.034899, effectiveSunHeight)
        * (1.0 - smoothstep(0.034899, 0.342020, effectiveSunHeight));
    vec2 sunHorizon = normalize(vSunDirection.xz + vec2(0.000001));
    vec2 viewHorizon = normalize(direction.xz + vec2(0.000001));
    float towardSun = pow(max(0.0, dot(sunHorizon, viewHorizon)) * 0.5 + 0.5, 3.0);
    float twilightBlend = twilightAltitude * mix(0.38, 0.84, towardSun) * (1.0 - skyHeight * 0.52);
    skyColor = mix(skyColor, twilightColor, twilightBlend);
    vec3 subtleTint = mix(vec3(1.0), uTint, 0.20);
    skyColor = mix(nightBase, skyColor, daylight) * subtleTint;

    float starNight = 1.0 - smoothstep(-0.18, -0.02, effectiveSunHeight);
    float starHorizon = smoothstep(uHorizonHeight + 0.015, uHorizonHeight + 0.09, normalize(vSkyDirection).y);
    float stars = 0.0;
    if (uStarsEnabled > 0.5 && starNight > 0.001) {
        stars = proceduralStars(normalize(vSkyDirection)) * starNight * starHorizon;
    }
    skyColor += uStarsColor * stars * uStarsBrightness;

    gl_FragColor = vec4(skyColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

export class SceneAtmosphericSkyLayer {
    constructor(THREERef) {
        this.THREE = THREERef;
        this.mesh = null;
        this._cameraWorldPosition = THREERef && typeof THREERef.Vector3 === 'function' ? new THREERef.Vector3() : null;
    }

    _createMesh() {
        const THREERef = this.THREE;
        if (!THREERef || typeof THREERef.BoxGeometry !== 'function' || typeof THREERef.ShaderMaterial !== 'function') return null;
        const defaults = DEFAULT_SCENE_LIGHTING_SETTINGS;
        const material = new THREERef.ShaderMaterial({
            name: 'EDGE Preetham Atmospheric Sky',
            uniforms: {
                uSunDirection: { value: new THREERef.Vector3(0, 1, 0) },
                uRayleigh: { value: defaults.rayleigh },
                uTurbidity: { value: defaults.turbidity },
                uTint: { value: new THREERef.Color(defaults.tint) },
                uMoonColor: { value: new THREERef.Color(defaults.moonColor) },
                uSunriseColor: { value: new THREERef.Color(defaults.sunriseColor) },
                uSunsetColor: { value: new THREERef.Color(defaults.sunsetColor) },
                uDaySkyColor: { value: new THREERef.Color(defaults.daySkyColor) },
                uNightSkyColor: { value: new THREERef.Color(defaults.nightSkyColor) },
                uStarsColor: { value: new THREERef.Color(defaults.starsColor) },
                uMorning: { value: 1 },
                uHorizonHeight: { value: 0 },
                uStarsEnabled: { value: defaults.starsEnabled ? 1 : 0 },
                uStarsSeed: { value: defaults.starsSeed },
                uStarsAmount: { value: defaults.starsAmount },
                uStarsBrightness: { value: defaults.starsBrightness },
                uStarsSize: { value: defaults.starsSize },
                uStarsSizeVariation: { value: defaults.starsSizeVariation },
                uStarsDistributionVariation: { value: defaults.starsDistributionVariation }
            },
            vertexShader: ATMOSPHERIC_SKY_VERTEX_SHADER,
            fragmentShader: ATMOSPHERIC_SKY_FRAGMENT_SHADER,
            side: THREERef.BackSide,
            depthTest: true,
            depthWrite: false,
            fog: false,
            toneMapped: true
        });
        material.allowOverride = false;
        const mesh = new THREERef.Mesh(new THREERef.BoxGeometry(1, 1, 1), material);
        mesh.name = 'EDGE Preetham Atmospheric Sky';
        mesh.frustumCulled = false;
        mesh.renderOrder = -12000;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (mesh.layers && typeof mesh.layers.enableAll === 'function') mesh.layers.enableAll();
        mesh.userData._sceneAtmosphericSkyLayer = true;
        mesh.userData._sceneSystemVisual = true;
        mesh.userData._shadowOptimizationIgnore = true;
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
            if (camera && typeof camera.getWorldPosition === 'function' && this._cameraWorldPosition) {
                camera.getWorldPosition(this._cameraWorldPosition);
                mesh.position.copy(this._cameraWorldPosition);
                mesh.updateMatrixWorld(true);
            }
        };
        this.mesh = mesh;
        return mesh;
    }

    apply(scene, source = {}) {
        const settings = normalizeSceneLightingSettings(source);
        const mesh = this.mesh || this._createMesh();
        if (!mesh) return null;
        if (scene && mesh.parent !== scene && typeof scene.add === 'function') scene.add(mesh);
        const { sun } = getAtmosphericCelestialDirections(settings);
        const uniforms = mesh.material.uniforms;
        uniforms.uSunDirection.value.set(sun.x, sun.y, sun.z);
        uniforms.uRayleigh.value = settings.rayleigh;
        uniforms.uTurbidity.value = settings.turbidity;
        uniforms.uTint.value.setHex(settings.tint);
        uniforms.uMoonColor.value.setHex(settings.moonColor);
        uniforms.uSunriseColor.value.setHex(settings.sunriseColor);
        uniforms.uSunsetColor.value.setHex(settings.sunsetColor);
        uniforms.uDaySkyColor.value.setHex(settings.daySkyColor);
        uniforms.uNightSkyColor.value.setHex(settings.nightSkyColor);
        uniforms.uStarsColor.value.setHex(settings.starsColor);
        uniforms.uMorning.value = settings.timeOfDay < 12 ? 1 : 0;
        uniforms.uHorizonHeight.value = Math.sin(settings.horizonHeight * Math.PI / 180);
        uniforms.uStarsEnabled.value = settings.starsEnabled ? 1 : 0;
        uniforms.uStarsSeed.value = settings.starsSeed;
        uniforms.uStarsAmount.value = settings.starsAmount;
        uniforms.uStarsBrightness.value = settings.starsBrightness;
        uniforms.uStarsSize.value = settings.starsSize;
        uniforms.uStarsSizeVariation.value = settings.starsSizeVariation;
        uniforms.uStarsDistributionVariation.value = settings.starsDistributionVariation;
        if (mesh.layers && typeof mesh.layers.enableAll === 'function') mesh.layers.enableAll();
        mesh.visible = true;
        return mesh;
    }

    dispose() {
        const mesh = this.mesh;
        if (!mesh) return;
        if (mesh.parent && typeof mesh.parent.remove === 'function') mesh.parent.remove(mesh);
        mesh.geometry?.dispose?.();
        mesh.material?.dispose?.();
        mesh.onBeforeRender = null;
        this.mesh = null;
    }
}

const CELESTIAL_VERTEX_SHADER = `
varying vec3 vCelestialDirection;

void main() {
    vCelestialDirection = normalize(position);
    vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    clipPosition.z = clipPosition.w;
    gl_Position = clipPosition;
}
`;

const CELESTIAL_FRAGMENT_SHADER = `
uniform vec3 uSunDirection;
uniform vec3 uMoonDirection;
uniform vec3 uSunColor;
uniform vec3 uMoonColor;
uniform float uSunEnabled;
uniform float uMoonEnabled;
uniform float uSunVisibility;
uniform float uMoonVisibility;
uniform float uSunSize;
uniform float uMoonSize;
uniform float uMoonGlow;
uniform float uHorizonHeight;
uniform float uSunHasTexture;
uniform float uMoonHasTexture;
uniform sampler2D uSunTexture;
uniform sampler2D uMoonTexture;

varying vec3 vCelestialDirection;

vec2 celestialCoordinates(vec3 direction, vec3 bodyDirection, float angularSize) {
    vec3 reference = abs(bodyDirection.y) > 0.98 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 right = normalize(cross(reference, bodyDirection));
    vec3 bodyUp = normalize(cross(bodyDirection, right));
    float radius = max(sin(radians(angularSize) * 0.5), 0.0001);
    return vec2(dot(direction, right), dot(direction, bodyUp)) / radius;
}

float proceduralMoonDetail(vec2 point) {
    float broad = sin(point.x * 13.0 + point.y * 7.0) * sin(point.y * 19.0 - point.x * 5.0);
    float fine = sin(point.x * 41.0 - point.y * 29.0) * 0.5;
    return 0.86 + 0.09 * broad + 0.05 * fine;
}

void main() {
    vec3 direction = normalize(vCelestialDirection);
    float horizonVisibility = smoothstep(uHorizonHeight, uHorizonHeight + 0.006, direction.y);
    vec3 premultipliedColor = vec3(0.0);
    float alpha = 0.0;

    vec3 sunDirection = normalize(uSunDirection);
    if (uSunEnabled > 0.5 && uSunVisibility > 0.001 && dot(direction, sunDirection) > 0.0) {
        vec2 point = celestialCoordinates(direction, sunDirection, uSunSize);
        float radius = length(point);
        float disc = 1.0 - smoothstep(0.90, 1.0, radius);
        float bodyVisibility = uSunVisibility * horizonVisibility;
        float halo = (1.0 - smoothstep(1.0, 3.2, radius)) * 0.22 * bodyVisibility;
        vec4 source = vec4(uSunColor, disc);
        if (uSunHasTexture > 0.5) {
            source = vec4(0.0);
            if (max(abs(point.x), abs(point.y)) <= 1.0) {
                source = texture2D(uSunTexture, point * 0.5 + 0.5);
                source.rgb *= uSunColor;
            }
        }
        source.a *= bodyVisibility;
        float sunAlpha = max(source.a, halo);
        premultipliedColor += source.rgb * source.a + uSunColor * halo * (1.0 - source.a);
        alpha = max(alpha, sunAlpha);
    }

    vec3 moonDirection = normalize(uMoonDirection);
    if (uMoonEnabled > 0.5 && uMoonVisibility > 0.001 && dot(direction, moonDirection) > 0.0) {
        vec2 point = celestialCoordinates(direction, moonDirection, uMoonSize);
        float radius = length(point);
        float disc = 1.0 - smoothstep(0.92, 1.0, radius);
        float bodyVisibility = uMoonVisibility * horizonVisibility;
        float halo = (1.0 - smoothstep(1.0, 5.0, radius)) * uMoonGlow * bodyVisibility;
        vec4 source = vec4(uMoonColor * proceduralMoonDetail(point), disc);
        if (uMoonHasTexture > 0.5) {
            source = vec4(0.0);
            if (max(abs(point.x), abs(point.y)) <= 1.0) {
                source = texture2D(uMoonTexture, point * 0.5 + 0.5);
                source.rgb *= uMoonColor;
            }
        }
        source.a *= bodyVisibility;
        float moonAlpha = clamp(max(source.a, halo), 0.0, 1.0);
        vec3 moonPremultiplied = source.rgb * source.a + uMoonColor * halo * (1.0 - source.a);
        premultipliedColor = premultipliedColor * (1.0 - moonAlpha) + moonPremultiplied;
        alpha = alpha + (1.0 - alpha) * moonAlpha;
    }

    if (alpha <= 0.001) discard;
    gl_FragColor = vec4(premultipliedColor / max(alpha, 0.0001), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

export class SceneCelestialLayer {
    constructor(THREERef, options = {}) {
        this.THREE = THREERef;
        this.resolveTextureUrl = typeof options.resolveTextureUrl === 'function'
            ? options.resolveTextureUrl
            : (path) => path;
        this.mesh = null;
        this.settings = createDefaultSceneLightingSettings();
        this._cameraWorldPosition = THREERef && typeof THREERef.Vector3 === 'function' ? new THREERef.Vector3() : null;
        this._fallbackTexture = null;
        this._textures = {
            sun: { path: '', texture: null, token: 0, loading: false },
            moon: { path: '', texture: null, token: 0, loading: false }
        };
    }

    _createFallbackTexture() {
        if (this._fallbackTexture) return this._fallbackTexture;
        const data = new Uint8Array([255, 255, 255, 255]);
        this._fallbackTexture = new this.THREE.DataTexture(data, 1, 1);
        this._fallbackTexture.needsUpdate = true;
        return this._fallbackTexture;
    }

    _createMesh() {
        const THREERef = this.THREE;
        if (!THREERef || typeof THREERef.SphereGeometry !== 'function' || typeof THREERef.ShaderMaterial !== 'function') return null;
        const fallbackTexture = this._createFallbackTexture();
        const material = new THREERef.ShaderMaterial({
            name: 'EDGE Atmospheric Sun and Moon',
            uniforms: {
                uSunDirection: { value: new THREERef.Vector3(0, 1, 0) },
                uMoonDirection: { value: new THREERef.Vector3(0, -1, 0) },
                uSunColor: { value: new THREERef.Color(this.settings.sunColor) },
                uMoonColor: { value: new THREERef.Color(this.settings.moonColor) },
                uSunEnabled: { value: 1 },
                uMoonEnabled: { value: 1 },
                uSunVisibility: { value: 1 },
                uMoonVisibility: { value: 0 },
                uSunSize: { value: this.settings.sunSize },
                uMoonSize: { value: this.settings.moonSize },
                uMoonGlow: { value: this.settings.moonGlow },
                uHorizonHeight: { value: 0 },
                uSunHasTexture: { value: 0 },
                uMoonHasTexture: { value: 0 },
                uSunTexture: { value: fallbackTexture },
                uMoonTexture: { value: fallbackTexture }
            },
            vertexShader: CELESTIAL_VERTEX_SHADER,
            fragmentShader: CELESTIAL_FRAGMENT_SHADER,
            side: THREERef.BackSide,
            transparent: true,
            depthTest: true,
            depthWrite: false,
            fog: false,
            toneMapped: true
        });
        material.allowOverride = false;

        const mesh = new THREERef.Mesh(new THREERef.SphereGeometry(1, 24, 12), material);
        mesh.name = 'EDGE Atmospheric Sun and Moon';
        mesh.frustumCulled = false;
        mesh.renderOrder = -11000;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (mesh.layers && typeof mesh.layers.enableAll === 'function') mesh.layers.enableAll();
        mesh.userData._sceneCelestialLayer = true;
        mesh.userData._sceneSystemVisual = true;
        mesh.userData._shadowOptimizationIgnore = true;
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
            if (camera && typeof camera.getWorldPosition === 'function' && this._cameraWorldPosition) {
                camera.getWorldPosition(this._cameraWorldPosition);
                mesh.position.copy(this._cameraWorldPosition);
                mesh.updateMatrixWorld(true);
            }
        };
        this.mesh = mesh;
        return mesh;
    }

    _disposeTextureState(kind) {
        const state = this._textures[kind];
        if (!state) return;
        state.token += 1;
        if (state.texture && typeof state.texture.dispose === 'function') state.texture.dispose();
        state.path = '';
        state.texture = null;
        state.loading = false;
    }

    _updateTexture(kind, path) {
        const state = this._textures[kind];
        const material = this.mesh && this.mesh.material;
        if (!state || !material) return;
        const normalizedPath = normalizeTexturePath(path);
        const textureUniform = material.uniforms[kind === 'sun' ? 'uSunTexture' : 'uMoonTexture'];
        const enabledUniform = material.uniforms[kind === 'sun' ? 'uSunHasTexture' : 'uMoonHasTexture'];
        if (state.path === normalizedPath && (state.texture || state.loading || !normalizedPath)) return;

        this._disposeTextureState(kind);
        state.path = normalizedPath;
        textureUniform.value = this._createFallbackTexture();
        enabledUniform.value = 0;
        if (!normalizedPath || typeof this.THREE.TextureLoader !== 'function') return;

        const token = ++state.token;
        state.loading = true;
        let requestUrl = normalizedPath;
        try {
            requestUrl = this.resolveTextureUrl(normalizedPath) || normalizedPath;
        } catch (_error) {}
        new this.THREE.TextureLoader().load(requestUrl, (texture) => {
            if (!this.mesh || token !== state.token || state.path !== normalizedPath) {
                texture?.dispose?.();
                return;
            }
            state.loading = false;
            if ('colorSpace' in texture) texture.colorSpace = this.THREE.SRGBColorSpace;
            if ('encoding' in texture) texture.encoding = this.THREE.sRGBEncoding;
            texture.wrapS = this.THREE.ClampToEdgeWrapping;
            texture.wrapT = this.THREE.ClampToEdgeWrapping;
            texture.needsUpdate = true;
            state.texture = texture;
            textureUniform.value = texture;
            enabledUniform.value = 1;
        }, undefined, (error) => {
            if (token !== state.token) return;
            state.loading = false;
            console.warn(`[Scene Atmosphere] Failed to load ${kind} texture:`, normalizedPath, error);
        });
    }

    apply(scene, source = {}) {
        this.settings = normalizeSceneLightingSettings(source);
        if (this.settings.method !== 'atmospheric' || (!this.settings.sunEnabled && !this.settings.moonEnabled)) {
            this.dispose();
            return null;
        }
        const mesh = this.mesh || this._createMesh();
        if (!mesh) return null;
        if (scene && mesh.parent !== scene && typeof scene.add === 'function') scene.add(mesh);

        const directions = getAtmosphericCelestialDirections(this.settings);
        const visibility = computeAtmosphericCelestialVisibility(this.settings);
        const uniforms = mesh.material.uniforms;
        uniforms.uSunDirection.value.set(directions.sun.x, directions.sun.y, directions.sun.z);
        uniforms.uMoonDirection.value.set(directions.moon.x, directions.moon.y, directions.moon.z);
        uniforms.uSunColor.value.setHex(this.settings.sunColor);
        uniforms.uMoonColor.value.setHex(this.settings.moonColor);
        uniforms.uSunEnabled.value = this.settings.sunEnabled ? 1 : 0;
        uniforms.uMoonEnabled.value = this.settings.moonEnabled ? 1 : 0;
        uniforms.uSunVisibility.value = visibility.sun;
        uniforms.uMoonVisibility.value = visibility.moon;
        uniforms.uSunSize.value = this.settings.sunSize;
        uniforms.uMoonSize.value = this.settings.moonSize;
        uniforms.uMoonGlow.value = this.settings.moonGlow;
        uniforms.uHorizonHeight.value = Math.sin(this.settings.horizonHeight * Math.PI / 180);
        this._updateTexture('sun', this.settings.sunEnabled ? this.settings.sunTexturePath : '');
        this._updateTexture('moon', this.settings.moonEnabled ? this.settings.moonTexturePath : '');
        if (mesh.layers && typeof mesh.layers.enableAll === 'function') mesh.layers.enableAll();
        mesh.visible = true;
        return mesh;
    }

    dispose() {
        const mesh = this.mesh;
        this._disposeTextureState('sun');
        this._disposeTextureState('moon');
        if (mesh) {
            if (mesh.parent && typeof mesh.parent.remove === 'function') mesh.parent.remove(mesh);
            mesh.geometry?.dispose?.();
            mesh.material?.dispose?.();
            mesh.onBeforeRender = null;
        }
        this._fallbackTexture?.dispose?.();
        this._fallbackTexture = null;
        this.mesh = null;
    }
}
