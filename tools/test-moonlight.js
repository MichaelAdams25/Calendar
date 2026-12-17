// Checks the maths in src/renderer/moonlight.js.   node tools/test-moonlight.js
const Moonlight = require('../src/renderer/moonlight.js');
const Sky = require('../src/renderer/sky.js');

let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { failed++; console.log(`FAIL ${msg}`); } };
const num = (v) => Number(v);
const BASE = { enabled: true, strength: 60, art: true, cards: true, banner: true, timeOfDay: true, glow: true, glowStrength: 50, candle: true };

// Off: nothing changes.
const off = Moonlight.compute(1, 1, { ...BASE, enabled: false, glow: false });
ok(off['--moon-bright'] === '1' && off['--moon-art'] === '1' && off['--moon-wash'] === '0' && off['--moon-sheen'] === '0' && off['--moon-glow'].includes('transparent'), 'off: neutral');

// Full moon at night: brighter, clearer, white wash and sheen; new moon at night: dimmer, no wash.
const full = Moonlight.compute(1, 1, BASE), dark = Moonlight.compute(0, 1, BASE);
ok(num(full['--moon-bright']) > 1.15 && num(full['--moon-art']) > 1.2 && num(full['--moon-wash']) > 0.1 && num(full['--moon-sheen']) > 0.04, 'full moon at night: brighter, clearer, wash, sheen');
ok(num(dark['--moon-bright']) >= 1 && num(dark['--moon-bright']) < num(full['--moon-bright']) && num(dark['--moon-art']) >= 1 && num(dark['--moon-wash']) === 0, 'new moon at night: never darker or fainter than without moonlight, no wash');
ok(num(dark['--moon-gray']) < 1 && num(full['--moon-gray']) < num(dark['--moon-gray']), 'moonlight keeps colour: less grey, least at a full moon');
ok(num(full['--moon-bright']) - num(dark['--moon-bright']) > 0.15, 'a full moon is clearly brighter than a new moon');
ok(num(dark['--moon-stars']) > 1 && num(full['--moon-stars']) < 1 && Moonlight.compute(0, 1, { ...BASE, cards: false })['--moon-stars'] === '1', 'card constellations: clearer at a new moon, fainter at a full moon');
ok(num(Moonlight.compute(0.5, 1, BASE)['--moon-bright']) > num(dark['--moon-bright']), 'brighter as the moon fills');

// Following the time of day: no moonlight in daylight; without it, the moon counts all day.
const noon = Moonlight.compute(1, 0, BASE);
ok(noon['--moon-bright'] === '1.000' && num(noon['--moon-wash']) === 0, 'time of day: no moonlight at noon');
ok(num(Moonlight.compute(1, 0, { ...BASE, timeOfDay: false })['--moon-wash']) > 0.1, 'not following the time of day: moonlight at noon too');

// Strength 0 = nothing; only the chosen parts change.
ok(Moonlight.compute(1, 1, { ...BASE, strength: 0 })['--moon-bright'] === '1.000', 'strength 0: unchanged');
const onlyCards = Moonlight.compute(1, 1, { ...BASE, art: false, banner: false });
ok(onlyCards['--moon-bright'] === '1' && onlyCards['--moon-banner'] === '1' && num(onlyCards['--moon-sheen']) > 0, 'only cards lit');

// Glow: stronger and warmer at night, cool white by day, cool all day without candle.
const glowRgba = (v) => v.match(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/).slice(1).map(Number);
const gDay = glowRgba(Moonlight.compute(1, 0, BASE)['--moon-glow']), gNight = glowRgba(Moonlight.compute(1, 1, BASE)['--moon-glow']);
ok(gNight[3] > gDay[3], 'glow: stronger at night');
ok(gDay[2] > 240 && gNight[2] < 120 && gNight[0] === 255, 'glow: cool white by day, candle orange at night');
ok(glowRgba(Moonlight.compute(1, 1, { ...BASE, candle: false })['--moon-glow'])[2] > 240, 'glow without candle stays cool');
ok(glowRgba(Moonlight.compute(1, 1, BASE)['--moon-glow'])[3] > glowRgba(Moonlight.compute(0, 1, BASE)['--moon-glow'])[3], 'glow: stronger at a full moon');
const sizeOf = (v) => Number(v.match(/0 0 ([\d.]+)em/)[1]);
ok(sizeOf(Moonlight.compute(1, 1, BASE)['--moon-glow']) > sizeOf(Moonlight.compute(1, 0, BASE)['--moon-glow']), 'glow: softer (wider) as it gets darker');

// Time of day for Los Angeles on 2026-12-17: sunrise ~6:52, sunset ~4:46 PM (PST = UTC-8).
const LA = [34.05, -118.24];
const at = (h, m = 0) => new Date(Date.UTC(2026, 11, 17, h + 8, m));
ok(Moonlight.nightAt(at(12), ...LA) === 0, 'LA noon: daylight');
ok(Moonlight.nightAt(at(1), ...LA) === 1 && Moonlight.nightAt(at(22), ...LA) === 1, 'LA 1 AM and 10 PM: night');
const dusk = Moonlight.nightAt(at(17, 0), ...LA);
ok(dusk > 0.2 && dusk < 0.8, `LA 5 PM: dusk (${dusk.toFixed(2)})`);
ok(Moonlight.nightAt(at(6, 30), ...LA) > 0.3 && Moonlight.nightAt(at(7, 30), ...LA) === 0, 'LA dawn fades out by 7:30');

// Moon: matches Sky at noon and changes smoothly (no jumps over an hour).
const d = new Date(2026, 11, 17, 12);
ok(Math.abs(Moonlight.litAt(d) - Sky.moon(d).lit) < 1e-9, 'lit at noon = Sky.moon');
let jump = 0;
for (let h = 0; h < 24 * 40; h++) { const a = new Date(2026, 11, 1, h), b = new Date(2026, 11, 1, h + 1); jump = Math.max(jump, Math.abs(Moonlight.litAt(b) - Moonlight.litAt(a))); }
ok(jump < 0.02, `moon changes smoothly (largest hourly step ${jump.toFixed(4)})`);
const fm = Sky.majorPhases(new Date(2026, 11, 1), new Date(2027, 0, 1)).find((p) => p.id === 'full').at;
ok(Moonlight.litAt(fm) > 0.98, 'nearly fully lit at the full moon');

// Take over from Background and Images.
const OWN = { art: 8, cards: 14, banner: 9 };
const OV = { ...BASE, overrideArt: true, artNew: 10, artFull: 70, overrideCards: true, cardsNew: 90, cardsFull: 45, overrideBanner: true, bannerNew: 20, bannerFull: 75 };
const o = (lit, night, s) => Moonlight.opacities(OWN, lit, night, s);
ok(JSON.stringify(o(1, 1, { ...OV, overrideArt: false, overrideCards: false, overrideBanner: false })) === JSON.stringify(OWN), 'not ticked: own settings');
ok(JSON.stringify(o(1, 1, { ...OV, enabled: false })) === JSON.stringify(OWN), 'moonlight off: own settings even if ticked');
ok(JSON.stringify(o(1, 1, OV)) === JSON.stringify({ art: 70, cards: 45, banner: 75 }), 'full moon at night: the full-moon values');
ok(JSON.stringify(o(0, 1, OV)) === JSON.stringify({ art: 10, cards: 90, banner: 20 }), 'new moon at night: the new-moon values');
ok(o(0.5, 1, OV).art === 40, 'half moon: halfway');
ok(JSON.stringify(o(1, 0, OV)) === JSON.stringify(OWN), 'following the time of day: own settings in daylight');
ok(o(1, 0.5, OV).art === 39, 'dusk: halfway between own and the moon\'s');
ok(JSON.stringify(o(1, 0, { ...OV, timeOfDay: false })) === JSON.stringify({ art: 70, cards: 45, banner: 75 }), 'not following the time of day: the moon all day');
ok(o(1, 1, { ...OV, cardsFull: 0 }).cards === 10, 'card opacity never below 10%');
ok(Moonlight.compute(1, 1, OV)['--moon-art'] === '1' && num(Moonlight.compute(1, 1, BASE)['--moon-art']) > 1, 'image opacity taken over: no extra nudge on top');

console.log(`test-moonlight: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
