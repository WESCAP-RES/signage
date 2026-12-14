// Weather via Open-Meteo (free, no API key). Results cached for 15 minutes.

const CODES = {
  0: ['Clear', '☀️', '🌙'], 1: ['Mostly clear', '🌤️', '🌙'], 2: ['Partly cloudy', '⛅', '☁️'], 3: ['Overcast', '☁️'],
  45: ['Fog', '🌫️'], 48: ['Freezing fog', '🌫️'],
  51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Heavy drizzle', '🌧️'], 56: ['Freezing drizzle', '🌧️'], 57: ['Freezing drizzle', '🌧️'],
  61: ['Light rain', '🌧️'], 63: ['Rain', '🌧️'], 65: ['Heavy rain', '🌧️'], 66: ['Freezing rain', '🌧️'], 67: ['Freezing rain', '🌧️'],
  71: ['Light snow', '🌨️'], 73: ['Snow', '🌨️'], 75: ['Heavy snow', '❄️'], 77: ['Snow grains', '🌨️'],
  80: ['Rain showers', '🌦️'], 81: ['Rain showers', '🌧️'], 82: ['Heavy showers', '🌧️'], 85: ['Snow showers', '🌨️'], 86: ['Heavy snow showers', '❄️'],
  95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm, hail', '⛈️'], 99: ['Severe thunderstorm', '⛈️'],
};

export function describe(code, isDay = 1) {
  const e = CODES[code] || ['—', '🌡️'];
  return { label: e[0], icon: !isDay && e[2] ? e[2] : e[1] };
}

const TTL = 15 * 60 * 1000;

export async function getWeather(lat, lon, units = 'imperial') {
  if (lat == null || lon == null) return null;
  const key = `wx:${(+lat).toFixed(2)},${(+lon).toFixed(2)},${units}`;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* ignore */ }
  if (cached && Date.now() - cached.t < TTL) return cached.v;

  const metric = units === 'metric';
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${lat}&longitude=${lon}`
    + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&temperature_unit=${metric ? 'celsius' : 'fahrenheit'}&wind_speed_unit=${metric ? 'kmh' : 'mph'}`
    + '&timezone=auto&forecast_days=5';
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error('weather ' + r.status);
    const j = await r.json();
    const v = {
      units,
      current: {
        temp: Math.round(j.current.temperature_2m), feels: Math.round(j.current.apparent_temperature),
        humidity: Math.round(j.current.relative_humidity_2m), wind: Math.round(j.current.wind_speed_10m),
        code: j.current.weather_code, isDay: j.current.is_day,
      },
      days: j.daily.time.map((d, i) => ({
        date: d, code: j.daily.weather_code[i], hi: Math.round(j.daily.temperature_2m_max[i]),
        lo: Math.round(j.daily.temperature_2m_min[i]), pop: j.daily.precipitation_probability_max[i],
      })),
    };
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch { /* ignore */ }
    return v;
  } catch (e) {
    return cached ? cached.v : null; // fall back to stale data when offline
  }
}

/** City search used by the admin to fill latitude/longitude/timezone. */
export async function geocode(name) {
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(name));
  if (!r.ok) throw new Error('Lookup failed');
  const j = await r.json();
  return (j.results || []).map((x) => ({
    label: [x.name, x.admin1, x.country_code].filter(Boolean).join(', '),
    latitude: x.latitude, longitude: x.longitude, timezone: x.timezone,
  }));
}
