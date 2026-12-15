import {eq, ok} from './assert.js';
import {condition, quality, sources, temperature, validLocation} from '../lib/logic/weather.js';

eq(temperature(0, true), '32°', 'Celsius to Fahrenheit');
eq(temperature(-3.6, false), '-4°', 'round Celsius');
eq(temperature(null, true), '—', 'missing temperature is not freezing');
eq(condition(0, 0), ['Clear', 'clear-night'], 'clear night');
eq(condition(2, 1)[1], 'few-clouds', 'cloudy day');
eq(condition(2, 0)[1], 'few-clouds-night', 'cloudy night');
eq(condition(95, 0)[1], 'storm', 'storm');
eq(condition(null, 1), ['—', null], 'unknown weather');

for (const [lo, hi, category] of [
    [0, 50, 'Good'], [51, 100, 'Moderate'], [101, 150, 'Unhealthy for sensitive groups'],
    [151, 200, 'Unhealthy'], [201, 300, 'Very unhealthy'], [301, 600, 'Hazardous'],
]) {
    eq(quality(lo).category, category, 'US AQI ' + lo);
    eq(quality(hi).category, category, 'US AQI ' + hi);
}
eq(quality(50.7).index, 51, 'category uses displayed integer');
for (const value of [null, -1, NaN, '42'])
    eq(quality(value), null, 'invalid AQI ' + value);

const city = ['Ahmedabad', 'India', 23.0225, 72.5714];
ok(validLocation(city), 'valid city');
eq(sources(['', '', 0, 0], true), [], 'missing name');
eq(sources(['X', '', 91, 0], true), [], 'invalid latitude');
eq(sources(['X', '', 0, Infinity], true), [], 'invalid longitude');
const [weather, air] = sources(city, true);
eq(sources(city, false).length, 1, 'no air request when disabled');
ok(weather.key !== air.key && weather.key !== sources(['Y', '', 0, 0], true)[0].key,
    'independent cache per source and location');
ok(weather.url.includes('forecast_days=6'), 'today plus five days');
ok(weather.valid({current: {temperature_2m: 0}}), 'accept zero temperature');
ok(!weather.valid({current: {temperature_2m: null}}), 'protect weather cache');
ok(air.valid({current: {us_aqi: 0}}), 'allow missing particles');
ok(!air.valid({current: {pm10: 20}}), 'protect AQI cache');
