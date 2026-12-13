// The evening sky: which constellations are up at 9 PM on a given day, and where.
//
//   Stars.evening(date, lat, lon, { azCenter, azSpan, altMin, altMax })
//     -> { stars: [{ x, y, mag, name? }], lines: [[x1, y1, x2, y2]], labels: [{ x, y, name }] }
//   x and y are 0-1 across the view (y = 0 at the top): a strip of sky facing south
//   (north in the southern hemisphere) from altMin to altMax degrees above the horizon.
//
// Star positions are J2000 (right ascension in hours, declination in degrees), good
// to a fraction of a degree, which is plenty for a picture. No dependencies, so it
// can be loaded in Node for testing.

const Stars = (() => {
  // id: [RA hours, Dec degrees, magnitude]
  const S = {
    // Orion
    betelgeuse: [5.919, 7.41, 0.5], rigel: [5.242, -8.2, 0.1], bellatrix: [5.419, 6.35, 1.6], saiph: [5.796, -9.67, 2.1],
    alnitak: [5.679, -1.94, 1.8], alnilam: [5.604, -1.2, 1.7], mintaka: [5.533, -0.3, 2.2], meissa: [5.585, 9.93, 3.4],
    // Taurus
    aldebaran: [4.599, 16.51, 0.9], elnath: [5.438, 28.61, 1.7], zetaTau: [5.627, 21.14, 3.0], ain: [4.477, 19.18, 3.5],
    gammaTau: [4.33, 15.63, 3.6], deltaTau: [4.382, 17.54, 3.8], lambdaTau: [4.011, 12.49, 3.4], pleiades: [3.791, 24.11, 2.9],
    // Gemini
    castor: [7.577, 31.89, 1.6], pollux: [7.755, 28.03, 1.1], alhena: [6.629, 16.4, 1.9], mebsuta: [6.732, 25.13, 3.0],
    tejat: [6.383, 22.51, 2.9], wasat: [7.335, 21.98, 3.5], mekbuda: [7.068, 20.57, 3.8],
    // Canis Major and Minor
    sirius: [6.752, -16.72, -1.5], mirzam: [6.378, -17.96, 2.0], adhara: [6.977, -28.97, 1.5], wezen: [7.14, -26.39, 1.8],
    aludra: [7.402, -29.3, 2.4], muliphein: [7.062, -15.63, 4.1], procyon: [7.655, 5.22, 0.4], gomeisa: [7.453, 8.29, 2.9],
    // Auriga
    capella: [5.278, 46.0, 0.1], menkalinan: [5.992, 44.95, 1.9], mahasim: [5.995, 37.21, 2.6], hassaleh: [4.95, 33.17, 2.7],
    // Perseus
    mirfak: [3.405, 49.86, 1.8], algol: [3.136, 40.96, 2.1], deltaPer: [3.715, 47.79, 3.0], epsPer: [3.964, 40.01, 2.9],
    zetaPer: [3.902, 31.88, 2.9], gammaPer: [3.08, 53.51, 2.9], etaPer: [2.845, 55.9, 3.8],
    // Cassiopeia
    caph: [0.153, 59.15, 2.3], schedar: [0.675, 56.54, 2.2], gammaCas: [0.945, 60.72, 2.2], ruchbah: [1.43, 60.24, 2.7], segin: [1.907, 63.67, 3.4],
    // Big Dipper (Ursa Major)
    dubhe: [11.062, 61.75, 1.8], merak: [11.031, 56.38, 2.4], phecda: [11.897, 53.69, 2.4], megrez: [12.257, 57.03, 3.3],
    alioth: [12.9, 55.96, 1.8], mizar: [13.399, 54.93, 2.2], alkaid: [13.792, 49.31, 1.9],
    // Little Dipper (Ursa Minor)
    polaris: [2.53, 89.26, 2.0], yildun: [17.537, 86.59, 4.4], epsUMi: [16.766, 82.04, 4.2], zetaUMi: [15.734, 77.79, 4.3],
    kochab: [14.845, 74.16, 2.1], pherkad: [15.345, 71.83, 3.0], etaUMi: [16.292, 75.76, 5.0],
    // Leo
    regulus: [10.14, 11.97, 1.4], etaLeo: [10.122, 16.76, 3.5], algieba: [10.333, 19.84, 2.0], adhafera: [10.278, 23.42, 3.4],
    rasalas: [9.879, 26.01, 3.9], epsLeo: [9.764, 23.77, 3.0], zosma: [11.235, 20.52, 2.6], chertan: [11.237, 15.43, 3.3], denebola: [11.818, 14.57, 2.1],
    // Boötes
    arcturus: [14.261, 19.18, 0.0], izar: [14.75, 27.07, 2.4], seginus: [14.535, 38.31, 3.0], nekkar: [15.032, 40.39, 3.5],
    deltaBoo: [15.258, 33.31, 3.5], muphrid: [13.911, 18.4, 2.7], rhoBoo: [14.531, 30.37, 3.6],
    // Virgo
    spica: [13.42, -11.16, 1.0], porrima: [12.694, -1.45, 2.7], vindemiatrix: [13.036, 10.96, 2.8], deltaVir: [12.927, 3.4, 3.4],
    zetaVir: [13.578, -0.6, 3.4], betaVir: [11.845, 1.76, 3.6], etaVir: [12.332, -0.67, 3.9],
    // Corona Borealis
    alphecca: [15.578, 26.71, 2.2], betaCrB: [15.464, 29.11, 3.7], thetaCrB: [15.549, 31.36, 4.1], gammaCrB: [15.713, 26.3, 3.8],
    deltaCrB: [15.827, 26.07, 4.6], epsCrB: [15.96, 26.88, 4.1],
    // Hercules
    zetaHer: [16.688, 31.6, 2.8], etaHer: [16.715, 38.92, 3.5], piHer: [17.251, 36.81, 3.2], epsHer: [17.005, 30.93, 3.9],
    kornephoros: [16.504, 21.49, 2.8], deltaHer: [17.251, 24.84, 3.1], rasalgethi: [17.244, 14.39, 3.4],
    // Lyra
    vega: [18.616, 38.78, 0.0], sheliak: [18.835, 33.36, 3.5], sulafat: [18.982, 32.69, 3.3], zetaLyr: [18.746, 37.61, 4.4], deltaLyr: [18.908, 36.9, 4.3],
    // Cygnus
    deneb: [20.69, 45.28, 1.3], sadr: [20.37, 40.26, 2.2], albireo: [19.512, 27.96, 3.1], gienah: [20.77, 33.97, 2.5],
    deltaCyg: [19.75, 45.13, 2.9], etaCyg: [19.938, 35.08, 3.9],
    // Aquila
    altair: [19.846, 8.87, 0.8], tarazed: [19.771, 10.61, 2.7], alshain: [19.922, 6.41, 3.7], deltaAql: [19.425, 3.11, 3.4],
    zetaAql: [19.09, 13.86, 3.0], thetaAql: [20.188, -0.82, 3.2], lambdaAql: [19.104, -4.88, 3.4],
    // Scorpius
    antares: [16.49, -26.43, 1.0], dschubba: [16.006, -22.62, 2.3], acrab: [16.091, -19.81, 2.6], piSco: [15.981, -26.11, 2.9],
    sigmaSco: [16.353, -25.59, 2.9], tauSco: [16.598, -28.22, 2.8], epsSco: [16.836, -34.29, 2.3], muSco: [16.864, -38.05, 3.0],
    zetaSco: [16.91, -42.36, 3.6], etaSco: [17.202, -43.24, 3.3], sargas: [17.622, -43.0, 1.9], iotaSco: [17.793, -40.13, 3.0],
    kappaSco: [17.708, -39.03, 2.4], shaula: [17.56, -37.1, 1.6], lesath: [17.53, -37.3, 2.7],
    // Sagittarius (the Teapot)
    kausAustralis: [18.403, -34.38, 1.8], kausMedia: [18.35, -29.83, 2.7], kausBorealis: [18.466, -25.42, 2.8], nunki: [18.921, -26.3, 2.1],
    phiSgr: [18.761, -26.99, 3.2], tauSgr: [19.116, -27.67, 3.3], ascella: [19.044, -29.88, 2.6], alnasl: [18.097, -30.42, 3.0],
    // Pegasus and Andromeda
    markab: [23.079, 15.21, 2.5], scheat: [23.063, 28.08, 2.4], algenib: [0.22, 15.18, 2.8], alpheratz: [0.14, 29.09, 2.1],
    enif: [21.736, 9.88, 2.4], homam: [22.691, 10.83, 3.4], biham: [22.17, 6.2, 3.5],
    mirach: [1.162, 35.62, 2.1], almach: [2.065, 42.33, 2.1], deltaAnd: [0.655, 30.86, 3.3],
    // Cepheus
    alderamin: [21.31, 62.59, 2.5], errai: [23.656, 77.63, 3.2], alfirk: [21.478, 70.56, 3.2], zetaCep: [22.181, 58.2, 3.4], iotaCep: [22.828, 66.2, 3.5],
    // Aries
    hamal: [2.12, 23.46, 2.0], sheratan: [1.911, 20.81, 2.6], mesarthim: [1.892, 19.29, 3.9],
    // Southern sky
    acrux: [12.443, -63.1, 0.8], mimosa: [12.795, -59.69, 1.3], gacrux: [12.519, -57.11, 1.6], deltaCru: [12.252, -58.75, 2.8],
    rigilKent: [14.66, -60.84, -0.3], hadar: [14.064, -60.37, 0.6], canopus: [6.399, -52.7, -0.7], achernar: [1.629, -57.24, 0.5],
    fomalhaut: [22.961, -29.62, 1.2],
  };

  // Names shown for the brightest stars.
  const NAMED = { sirius: 'Sirius', betelgeuse: 'Betelgeuse', rigel: 'Rigel', aldebaran: 'Aldebaran', capella: 'Capella', vega: 'Vega',
    arcturus: 'Arcturus', antares: 'Antares', altair: 'Altair', deneb: 'Deneb', spica: 'Spica', regulus: 'Regulus', procyon: 'Procyon',
    pollux: 'Pollux', polaris: 'Polaris', fomalhaut: 'Fomalhaut', canopus: 'Canopus', acrux: 'Acrux', rigilKent: 'Alpha Centauri', pleiades: 'Pleiades' };

  // [name, lines as pairs of star ids]
  const FIGURES = [
    ['Orion', [['meissa', 'betelgeuse'], ['meissa', 'bellatrix'], ['betelgeuse', 'bellatrix'], ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'],
      ['alnitak', 'alnilam'], ['alnilam', 'mintaka'], ['alnitak', 'saiph'], ['mintaka', 'rigel']]],
    ['Taurus', [['aldebaran', 'zetaTau'], ['ain', 'elnath'], ['aldebaran', 'gammaTau'], ['gammaTau', 'deltaTau'], ['deltaTau', 'ain'], ['gammaTau', 'lambdaTau']]],
    ['Gemini', [['castor', 'pollux'], ['castor', 'mebsuta'], ['mebsuta', 'tejat'], ['pollux', 'wasat'], ['wasat', 'mekbuda'], ['mekbuda', 'alhena']]],
    ['Canis Major', [['mirzam', 'sirius'], ['sirius', 'wezen'], ['wezen', 'adhara'], ['wezen', 'aludra'], ['sirius', 'muliphein']]],
    ['Canis Minor', [['procyon', 'gomeisa']]],
    ['Auriga', [['capella', 'menkalinan'], ['menkalinan', 'mahasim'], ['mahasim', 'elnath'], ['elnath', 'hassaleh'], ['hassaleh', 'capella']]],
    ['Perseus', [['etaPer', 'gammaPer'], ['gammaPer', 'mirfak'], ['mirfak', 'deltaPer'], ['deltaPer', 'epsPer'], ['epsPer', 'zetaPer'], ['mirfak', 'algol']]],
    ['Cassiopeia', [['caph', 'schedar'], ['schedar', 'gammaCas'], ['gammaCas', 'ruchbah'], ['ruchbah', 'segin']]],
    ['Big Dipper', [['dubhe', 'merak'], ['merak', 'phecda'], ['phecda', 'megrez'], ['megrez', 'dubhe'], ['megrez', 'alioth'], ['alioth', 'mizar'], ['mizar', 'alkaid']]],
    ['Little Dipper', [['polaris', 'yildun'], ['yildun', 'epsUMi'], ['epsUMi', 'zetaUMi'], ['zetaUMi', 'kochab'], ['kochab', 'pherkad'], ['pherkad', 'etaUMi'], ['etaUMi', 'zetaUMi']]],
    ['Leo', [['regulus', 'etaLeo'], ['etaLeo', 'algieba'], ['algieba', 'adhafera'], ['adhafera', 'rasalas'], ['rasalas', 'epsLeo'],
      ['algieba', 'zosma'], ['zosma', 'denebola'], ['denebola', 'chertan'], ['chertan', 'regulus']]],
    ['Boötes', [['arcturus', 'izar'], ['izar', 'deltaBoo'], ['deltaBoo', 'nekkar'], ['nekkar', 'seginus'], ['seginus', 'rhoBoo'], ['rhoBoo', 'arcturus'], ['arcturus', 'muphrid']]],
    ['Virgo', [['betaVir', 'etaVir'], ['etaVir', 'porrima'], ['porrima', 'deltaVir'], ['deltaVir', 'vindemiatrix'], ['porrima', 'spica'], ['deltaVir', 'zetaVir'], ['zetaVir', 'spica']]],
    ['Corona Borealis', [['thetaCrB', 'betaCrB'], ['betaCrB', 'alphecca'], ['alphecca', 'gammaCrB'], ['gammaCrB', 'deltaCrB'], ['deltaCrB', 'epsCrB']]],
    ['Hercules', [['zetaHer', 'etaHer'], ['etaHer', 'piHer'], ['piHer', 'epsHer'], ['epsHer', 'zetaHer'], ['zetaHer', 'kornephoros'], ['epsHer', 'deltaHer'], ['deltaHer', 'rasalgethi']]],
    ['Lyra', [['vega', 'zetaLyr'], ['zetaLyr', 'deltaLyr'], ['deltaLyr', 'sulafat'], ['sulafat', 'sheliak'], ['sheliak', 'zetaLyr']]],
    ['Cygnus', [['deneb', 'sadr'], ['sadr', 'etaCyg'], ['etaCyg', 'albireo'], ['deltaCyg', 'sadr'], ['sadr', 'gienah']]],
    ['Aquila', [['tarazed', 'altair'], ['altair', 'alshain'], ['altair', 'deltaAql'], ['deltaAql', 'lambdaAql'], ['alshain', 'thetaAql'], ['deltaAql', 'zetaAql']]],
    ['Scorpius', [['acrab', 'dschubba'], ['dschubba', 'piSco'], ['dschubba', 'sigmaSco'], ['sigmaSco', 'antares'], ['antares', 'tauSco'], ['tauSco', 'epsSco'],
      ['epsSco', 'muSco'], ['muSco', 'zetaSco'], ['zetaSco', 'etaSco'], ['etaSco', 'sargas'], ['sargas', 'iotaSco'], ['iotaSco', 'kappaSco'], ['kappaSco', 'shaula'], ['shaula', 'lesath']]],
    ['Sagittarius', [['alnasl', 'kausMedia'], ['alnasl', 'kausAustralis'], ['kausMedia', 'kausAustralis'], ['kausMedia', 'kausBorealis'], ['kausBorealis', 'phiSgr'],
      ['kausMedia', 'phiSgr'], ['phiSgr', 'ascella'], ['ascella', 'kausAustralis'], ['phiSgr', 'nunki'], ['nunki', 'tauSgr'], ['tauSgr', 'ascella']]],
    ['Pegasus', [['markab', 'scheat'], ['scheat', 'alpheratz'], ['alpheratz', 'algenib'], ['algenib', 'markab'], ['markab', 'homam'], ['homam', 'biham'], ['biham', 'enif']]],
    ['Andromeda', [['alpheratz', 'deltaAnd'], ['deltaAnd', 'mirach'], ['mirach', 'almach']]],
    ['Cepheus', [['alderamin', 'alfirk'], ['alfirk', 'errai'], ['errai', 'iotaCep'], ['iotaCep', 'zetaCep'], ['zetaCep', 'alderamin'], ['alfirk', 'iotaCep']]],
    ['Aries', [['hamal', 'sheratan'], ['sheratan', 'mesarthim']]],
    ['Southern Cross', [['acrux', 'gacrux'], ['mimosa', 'deltaCru']]],
    ['Centaurus', [['rigilKent', 'hadar']]],
  ];

  const RAD = Math.PI / 180;
  const wrap180 = (d) => ((d + 540) % 360) - 180;

  // Altitude and azimuth (degrees; azimuth from north through east) of a star at a moment.
  function altAz(raHours, dec, lstDeg, lat) {
    const H = (lstDeg - raHours * 15) * RAD;
    const d = dec * RAD, p = lat * RAD;
    const alt = Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(d) * Math.cos(p)) / RAD + 180;
    return { alt: alt / RAD, az: ((az % 360) + 360) % 360 };
  }

  // Local sidereal time in degrees.
  function lst(date, lon) {
    const jd = date.getTime() / 86400000 + 2440587.5;
    const gmst = 280.46061837 + 360.98564736629 * (jd - 2451545);
    return ((gmst + lon) % 360 + 360) % 360;
  }

  const HOUR = 21; // 9 PM, when most people look up

  function evening(date, lat, lon, view = {}) {
    const south = lat < 0;
    const { azCenter = south ? 0 : 180, azSpan = 160, altMin = 6, altMax = 80 } = view;
    const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), HOUR);
    const L = lst(at, lon);
    const pos = {};
    for (const [id, [ra, dec, mag]] of Object.entries(S)) {
      const { alt, az } = altAz(ra, dec, L, lat);
      const dx = wrap180(az - azCenter);
      pos[id] = { x: 0.5 + dx / azSpan, y: (altMax - alt) / (altMax - altMin), alt, mag, inside: Math.abs(dx) <= azSpan / 2 && alt >= altMin - 2 && alt <= altMax + 4 };
    }
    const used = new Set();
    const lines = [];
    const labels = [];
    for (const [name, pairs] of FIGURES) {
      let n = 0, sx = 0, top = Infinity;
      const ids = new Set();
      for (const [a, b] of pairs) {
        const A = pos[a], B = pos[b];
        if (!A.inside || !B.inside || A.alt < 0 || B.alt < 0) continue;
        if (Math.abs(A.x - B.x) > 0.5) continue; // never draw across the edge of the view
        lines.push([A.x, A.y, B.x, B.y]);
        ids.add(a); ids.add(b);
      }
      for (const id of ids) { used.add(id); n++; sx += pos[id].x; top = Math.min(top, pos[id].y); }
      if (n >= 2) labels.push({ name, x: sx / n, y: top });
    }
    const stars = [];
    for (const [id, p] of Object.entries(pos)) {
      if (!p.inside || p.alt < 0) continue;
      if (!used.has(id) && p.mag > 1.6) continue; // lone stars only if bright
      stars.push({ x: p.x, y: p.y, mag: p.mag, name: NAMED[id] && p.mag < 1.3 ? NAMED[id] : null });
    }
    return { stars, lines, labels, hour: HOUR, facing: south ? 'north' : 'south' };
  }

  return { evening, altAz, lst, FIGURES, STARS: S };
})();

if (typeof module !== 'undefined') module.exports = Stars;
