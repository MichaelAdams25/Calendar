// Built-in places for sunrise and sunset (Settings > Sun and Moon), so no
// network lookup is needed: [name, region, latitude, longitude].
// A town that isn't listed can be entered as latitude and longitude instead.
// A city's centre is close enough: 20 km either way moves sunrise by about a minute.

const Places = (() => {
  const LIST = [
    // United States: state capitals and the largest cities
    ['Albany', 'New York', 42.6526, -73.7562], ['Albuquerque', 'New Mexico', 35.0844, -106.6504],
    ['Anchorage', 'Alaska', 61.2181, -149.9003], ['Annapolis', 'Maryland', 38.9784, -76.4922],
    ['Atlanta', 'Georgia', 33.749, -84.388], ['Augusta', 'Maine', 44.3106, -69.7795],
    ['Austin', 'Texas', 30.2672, -97.7431], ['Bakersfield', 'California', 35.3733, -119.0187],
    ['Baltimore', 'Maryland', 39.2904, -76.6122], ['Baton Rouge', 'Louisiana', 30.4515, -91.1871],
    ['Billings', 'Montana', 45.7833, -108.5007], ['Birmingham', 'Alabama', 33.5186, -86.8104],
    ['Bismarck', 'North Dakota', 46.8083, -100.7837], ['Boise', 'Idaho', 43.615, -116.2023],
    ['Boston', 'Massachusetts', 42.3601, -71.0589], ['Buffalo', 'New York', 42.8864, -78.8784],
    ['Burlington', 'Vermont', 44.4759, -73.2121], ['Carson City', 'Nevada', 39.1638, -119.7674],
    ['Charleston', 'South Carolina', 32.7765, -79.9311], ['Charleston', 'West Virginia', 38.3498, -81.6326],
    ['Charlotte', 'North Carolina', 35.2271, -80.8431], ['Cheyenne', 'Wyoming', 41.14, -104.8202],
    ['Chicago', 'Illinois', 41.8781, -87.6298], ['Cincinnati', 'Ohio', 39.1031, -84.512],
    ['Cleveland', 'Ohio', 41.4993, -81.6944], ['Colorado Springs', 'Colorado', 38.8339, -104.8214],
    ['Columbia', 'South Carolina', 34.0007, -81.0348], ['Columbus', 'Ohio', 39.9612, -82.9988],
    ['Concord', 'New Hampshire', 43.2081, -71.5376], ['Dallas', 'Texas', 32.7767, -96.797],
    ['Denver', 'Colorado', 39.7392, -104.9903], ['Des Moines', 'Iowa', 41.5868, -93.625],
    ['Detroit', 'Michigan', 42.3314, -83.0458], ['Dover', 'Delaware', 39.1582, -75.5244],
    ['El Paso', 'Texas', 31.7619, -106.485], ['Eugene', 'Oregon', 44.0521, -123.0868],
    ['Fairbanks', 'Alaska', 64.8378, -147.7164], ['Fort Worth', 'Texas', 32.7555, -97.3308],
    ['Frankfort', 'Kentucky', 38.2009, -84.8733], ['Fresno', 'California', 36.7378, -119.7871],
    ['Harrisburg', 'Pennsylvania', 40.2732, -76.8867], ['Hartford', 'Connecticut', 41.7658, -72.6734],
    ['Helena', 'Montana', 46.5891, -112.0391], ['Honolulu', 'Hawaii', 21.3069, -157.8583],
    ['Houston', 'Texas', 29.7604, -95.3698], ['Indianapolis', 'Indiana', 39.7684, -86.1581],
    ['Jackson', 'Mississippi', 32.2988, -90.1848], ['Jacksonville', 'Florida', 30.3322, -81.6557],
    ['Jefferson City', 'Missouri', 38.5767, -92.1735], ['Juneau', 'Alaska', 58.3019, -134.4197],
    ['Kansas City', 'Missouri', 39.0997, -94.5786], ['Knoxville', 'Tennessee', 35.9606, -83.9207],
    ['Lansing', 'Michigan', 42.7325, -84.5555], ['Las Vegas', 'Nevada', 36.1699, -115.1398],
    ['Lincoln', 'Nebraska', 40.8136, -96.7026], ['Little Rock', 'Arkansas', 34.7465, -92.2896],
    ['Long Beach', 'California', 33.7701, -118.1937], ['Los Angeles', 'California', 34.0522, -118.2437],
    ['Louisville', 'Kentucky', 38.2527, -85.7585], ['Madison', 'Wisconsin', 43.0731, -89.4012],
    ['Memphis', 'Tennessee', 35.1495, -90.049], ['Miami', 'Florida', 25.7617, -80.1918],
    ['Milwaukee', 'Wisconsin', 43.0389, -87.9065], ['Minneapolis', 'Minnesota', 44.9778, -93.265],
    ['Montgomery', 'Alabama', 32.3792, -86.3077], ['Montpelier', 'Vermont', 44.2601, -72.5754],
    ['Nashville', 'Tennessee', 36.1627, -86.7816], ['New Orleans', 'Louisiana', 29.9511, -90.0715],
    ['New York', 'New York', 40.7128, -74.006], ['Newark', 'New Jersey', 40.7357, -74.1724],
    ['Oakland', 'California', 37.8044, -122.2712], ['Oklahoma City', 'Oklahoma', 35.4676, -97.5164],
    ['Olympia', 'Washington', 47.0379, -122.9007], ['Omaha', 'Nebraska', 41.2565, -95.9345],
    ['Orlando', 'Florida', 28.5383, -81.3792], ['Philadelphia', 'Pennsylvania', 39.9526, -75.1652],
    ['Phoenix', 'Arizona', 33.4484, -112.074], ['Pierre', 'South Dakota', 44.3683, -100.351],
    ['Pittsburgh', 'Pennsylvania', 40.4406, -79.9959], ['Portland', 'Maine', 43.6591, -70.2568],
    ['Portland', 'Oregon', 45.5152, -122.6784], ['Providence', 'Rhode Island', 41.824, -71.4128],
    ['Raleigh', 'North Carolina', 35.7796, -78.6382], ['Reno', 'Nevada', 39.5296, -119.8138],
    ['Richmond', 'Virginia', 37.5407, -77.436], ['Riverside', 'California', 33.9806, -117.3755],
    ['Sacramento', 'California', 38.5816, -121.4944], ['Saint Paul', 'Minnesota', 44.9537, -93.09],
    ['Salem', 'Oregon', 44.9429, -123.0351], ['Salt Lake City', 'Utah', 40.7608, -111.891],
    ['San Antonio', 'Texas', 29.4241, -98.4936], ['San Diego', 'California', 32.7157, -117.1611],
    ['San Francisco', 'California', 37.7749, -122.4194], ['San Jose', 'California', 37.3382, -121.8863],
    ['Santa Barbara', 'California', 34.4208, -119.6982], ['Santa Fe', 'New Mexico', 35.687, -105.9378],
    ['Savannah', 'Georgia', 32.0809, -81.0912], ['Seattle', 'Washington', 47.6062, -122.3321],
    ['Sioux Falls', 'South Dakota', 43.5446, -96.7311], ['Spokane', 'Washington', 47.6588, -117.426],
    ['Springfield', 'Illinois', 39.7817, -89.6501], ['St. Louis', 'Missouri', 38.627, -90.1994],
    ['Tallahassee', 'Florida', 30.4383, -84.2807], ['Tampa', 'Florida', 27.9506, -82.4572],
    ['Topeka', 'Kansas', 39.0473, -95.6752], ['Trenton', 'New Jersey', 40.2206, -74.7597],
    ['Tucson', 'Arizona', 32.2226, -110.9747], ['Tulsa', 'Oklahoma', 36.154, -95.9928],
    ['Virginia Beach', 'Virginia', 36.8529, -75.978], ['Washington', 'D.C.', 38.9072, -77.0369],
    ['Wichita', 'Kansas', 37.6872, -97.3301],
    // Canada and Mexico
    ['Calgary', 'Canada', 51.0447, -114.0719], ['Halifax', 'Canada', 44.6488, -63.5752],
    ['Montreal', 'Canada', 45.5017, -73.5673], ['Ottawa', 'Canada', 45.4215, -75.6972],
    ['Toronto', 'Canada', 43.6532, -79.3832], ['Vancouver', 'Canada', 49.2827, -123.1207],
    ['Winnipeg', 'Canada', 49.8951, -97.1384], ['Guadalajara', 'Mexico', 20.6597, -103.3496],
    ['Mexico City', 'Mexico', 19.4326, -99.1332], ['Monterrey', 'Mexico', 25.6866, -100.3161],
    ['Tijuana', 'Mexico', 32.5149, -117.0382],
    // Around the world
    ['Amsterdam', 'Netherlands', 52.3676, 4.9041], ['Athens', 'Greece', 37.9838, 23.7275],
    ['Auckland', 'New Zealand', -36.8485, 174.7633], ['Bangkok', 'Thailand', 13.7563, 100.5018],
    ['Barcelona', 'Spain', 41.3874, 2.1686], ['Beijing', 'China', 39.9042, 116.4074],
    ['Berlin', 'Germany', 52.52, 13.405], ['Bogotá', 'Colombia', 4.711, -74.0721],
    ['Buenos Aires', 'Argentina', -34.6037, -58.3816], ['Cairo', 'Egypt', 30.0444, 31.2357],
    ['Cape Town', 'South Africa', -33.9249, 18.4241], ['Delhi', 'India', 28.7041, 77.1025],
    ['Dubai', 'United Arab Emirates', 25.2048, 55.2708], ['Dublin', 'Ireland', 53.3498, -6.2603],
    ['Edinburgh', 'United Kingdom', 55.9533, -3.1883], ['Hong Kong', 'China', 22.3193, 114.1694],
    ['Istanbul', 'Turkey', 41.0082, 28.9784], ['Jakarta', 'Indonesia', -6.2088, 106.8456],
    ['Johannesburg', 'South Africa', -26.2041, 28.0473], ['Lagos', 'Nigeria', 6.5244, 3.3792],
    ['Lima', 'Peru', -12.0464, -77.0428], ['Lisbon', 'Portugal', 38.7223, -9.1393],
    ['London', 'United Kingdom', 51.5074, -0.1278], ['Madrid', 'Spain', 40.4168, -3.7038],
    ['Manila', 'Philippines', 14.5995, 120.9842], ['Melbourne', 'Australia', -37.8136, 144.9631],
    ['Moscow', 'Russia', 55.7558, 37.6173], ['Mumbai', 'India', 19.076, 72.8777],
    ['Nairobi', 'Kenya', -1.2921, 36.8219], ['Oslo', 'Norway', 59.9139, 10.7522],
    ['Paris', 'France', 48.8566, 2.3522], ['Reykjavík', 'Iceland', 64.1466, -21.9426],
    ['Rio de Janeiro', 'Brazil', -22.9068, -43.1729], ['Rome', 'Italy', 41.9028, 12.4964],
    ['San Juan', 'Puerto Rico', 18.4655, -66.1057], ['Santiago', 'Chile', -33.4489, -70.6693],
    ['São Paulo', 'Brazil', -23.5505, -46.6333], ['Seoul', 'South Korea', 37.5665, 126.978],
    ['Shanghai', 'China', 31.2304, 121.4737], ['Singapore', 'Singapore', 1.3521, 103.8198],
    ['Stockholm', 'Sweden', 59.3293, 18.0686], ['Sydney', 'Australia', -33.8688, 151.2093],
    ['Taipei', 'Taiwan', 25.033, 121.5654], ['Tokyo', 'Japan', 35.6762, 139.6503],
    ['Vienna', 'Austria', 48.2082, 16.3738], ['Warsaw', 'Poland', 52.2297, 21.0122],
    ['Zurich', 'Switzerland', 47.3769, 8.5417],
  ];

  const all = LIST.map(([name, region, lat, lon]) => ({ name, region, lat, lon, label: `${name}, ${region}` }));

  // Best matches for what was typed: names that start with it first.
  function search(text, max = 8) {
    const q = String(text || '').trim().toLowerCase();
    if (!q) return [];
    const starts = all.filter((p) => p.label.toLowerCase().startsWith(q));
    const contains = all.filter((p) => !starts.includes(p) && p.label.toLowerCase().includes(q));
    return [...starts, ...contains].slice(0, max);
  }

  const find = (label) => all.find((p) => p.label === label) || null;

  return { all, search, find };
})();

if (typeof module !== 'undefined') module.exports = Places;
