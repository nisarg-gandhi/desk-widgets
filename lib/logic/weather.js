// All temperatures are cached in Celsius so changing units works offline.
export function temperature(value, fahrenheit) {
    if (!Number.isFinite(value))
        return '—';
    return Math.round(fahrenheit ? value * 1.8 + 32 : value) + '°';
}

export function validLocation([name, , lat, lon]) {
    return typeof name === 'string' && !!name.trim() &&
        Number.isFinite(lat) && Math.abs(lat) <= 90 &&
        Number.isFinite(lon) && Math.abs(lon) <= 180;
}

export function sources(location, air) {
    if (!validLocation(location))
        return [];
    const [, , lat, lon] = location;
    const query = 'latitude=' + lat + '&longitude=' + lon + '&timezone=auto';
    const entries = [{
        id: 'weather',
        url: 'https://api.open-meteo.com/v1/forecast?' + query +
            '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day' +
            '&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=6',
        valid: data => Number.isFinite(data?.current?.temperature_2m),
    }];
    if (air) {
        entries.push({
            id: 'air',
            url: 'https://air-quality-api.open-meteo.com/v1/air-quality?' + query +
                '&current=us_aqi,pm2_5,pm10',
            valid: data => !!quality(data?.current?.us_aqi),
        });
    }
    return entries.map(entry => ({...entry, key: entry.id + '-' + lat + '-' + lon}));
}

const LEVELS = [
    [50, 'Good', '#34c759'],
    [100, 'Moderate', '#ffcc00'],
    [150, 'Unhealthy for sensitive groups', '#ff9500'],
    [200, 'Unhealthy', '#ff453a'],
    [300, 'Very unhealthy', '#af52de'],
    [Infinity, 'Hazardous', '#941b46'],
];

export function quality(value) {
    if (!Number.isFinite(value) || value < 0)
        return null;
    const index = Math.round(value);
    const [, category, color] = LEVELS.find(([limit]) => index <= limit);
    return {index, category, color};
}

// WMO codes used by Open-Meteo. Only clear and partly cloudy have
// separate night variants in the symbolic icon theme.
export function condition(code, day) {
    const night = day === 0 ? '-night' : '';
    if (code === 0)
        return ['Clear', 'clear' + night];
    if (code === 1 || code === 2)
        return [code === 1 ? 'Mainly clear' : 'Partly cloudy', 'few-clouds' + night];
    if (code === 3)
        return ['Overcast', 'overcast'];
    if ([45, 48].includes(code))
        return ['Fog', 'fog'];
    if ([51, 53, 55].includes(code))
        return ['Drizzle', 'showers-scattered'];
    if ([56, 57, 66, 67].includes(code))
        return ['Freezing rain', 'showers'];
    if ([61, 63, 65].includes(code))
        return ['Rain', 'showers'];
    if ([71, 73, 75, 77, 85, 86].includes(code))
        return ['Snow', 'snow'];
    if ([80, 81, 82].includes(code))
        return ['Showers', 'showers-scattered'];
    if ([95, 96, 99].includes(code))
        return ['Thunderstorm', 'storm'];
    return ['—', null];
}
