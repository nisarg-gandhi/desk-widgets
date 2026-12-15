import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {Widget} from '../widget.js';
import {cachedFetch, readCache} from '../net.js';
import {condition, quality, sources, temperature} from '../logic/weather.js';

const CENTER = Clutter.ActorAlign.CENTER;

function box(parent, vertical = false, props = {}) {
    const actor = new St.BoxLayout({
        orientation: vertical ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL,
        ...props,
    });
    parent.add_child(actor);
    return actor;
}

function label(parent, text, style = 'dw-weather-detail', props = {}) {
    parent.add_child(new St.Label({text, style_class: style, y_align: CENTER, ...props}));
}

function icon(parent, name, size) {
    if (name) {
        parent.add_child(new St.Icon({
            icon_name: 'weather-' + name + '-symbolic', icon_size: size, y_align: CENTER,
        }));
    }
}

function reading(value) {
    return Number.isFinite(value) && value >= 0 ? Math.round(value).toString() : '—';
}

export const WeatherWidget = GObject.registerClass(
class WeatherWidget extends Widget {
    static sizeFor(settings) {
        return settings.get_string('weather-size');
    }

    build() {
        this._settings = this.layer.settings;
        for (const key of ['location', 'aqi', 'interval'])
            this.track(this._settings, 'changed::weather-' + key, () => this._configure());
        for (const key of ['unit', 'forecast'])
            this.track(this._settings, 'changed::weather-' + key, () => this._render());
        this.connect('destroy', () => this._request?.cancel());
        this._configure();
    }

    _configure() {
        this.cancel(this._timer);
        this._request?.cancel();
        this._request = null;
        this._location = this._settings.get_value('weather-location').deepUnpack();
        this._showAir = this._settings.get_boolean('weather-aqi');
        this._sources = sources(this._location, this._showAir);
        this._results = {};
        this._render();
        if (this._sources.length) {
            this._timer = this.every(60 * Number(this._settings.get_string('weather-interval')),
                () => this.refresh());
            this.refresh();
        }
    }

    refresh() {
        if (this._request || !this._sources.length)
            return;
        const request = new Gio.Cancellable();
        this._request = request;
        Promise.allSettled(this._sources.map(source => this._load(source, request)))
            .then(results => {
                if (request.is_cancelled())
                    return;
                this._request = null;
                for (const result of results) {
                    if (result.status === 'rejected')
                        console.error('desk-widgets: weather refresh failed', result.reason);
                }
            });
    }

    async _load({id, url, key, valid}, request) {
        if (!this._results[id]) {
            const cached = await readCache(key);
            if (request.is_cancelled())
                return;
            if (valid(cached?.data)) {
                this._results[id] = cached;
                this._render();
            }
        }
        const result = await cachedFetch(key, url, valid, request);
        if (request.is_cancelled())
            return;
        const previous = this._results[id];
        this._results[id] = valid(result?.data) ? result :
            previous ? {...previous, stale: true} : null;
        this._render();
    }

    _render() {
        this.body.destroy_all_children();
        if (!this._sources.length) {
            label(this.body, 'Choose a city');
            return;
        }
        const medium = this.sizeName === 'medium';
        const fahrenheit = this._settings.get_string('weather-unit') === 'fahrenheit';
        const temp = value => temperature(value, fahrenheit);
        const {weather, air} = this._results;
        const {current, daily} = weather?.data ?? {};
        const [conditionName, symbol] = condition(current?.weather_code, current?.is_day);
        const top = box(this.body, !medium, {y_expand: true, y_align: CENTER});
        const left = box(top, true, {x_expand: true, y_align: CENTER});
        const heading = box(left);
        label(heading, this._location[0], 'dw-weather-city', {x_expand: true});
        if (weather?.stale)
            label(heading, 'Stale', 'dw-caption');
        const now = box(left, false, {style_class: 'dw-weather-row'});
        icon(now, symbol, 24);
        label(now, current ? temp(current.temperature_2m) + (fahrenheit ? 'F' : 'C') : '—',
            'dw-weather-temp');
        const range = '↑' + temp(daily?.temperature_2m_max?.[0]) +
            ' ↓' + temp(daily?.temperature_2m_min?.[0]);
        const summary = current ? conditionName : weather === null ? 'Unavailable' : 'Loading…';
        label(left, medium && current ? summary + '  ' + range : summary);
        if (!medium && current)
            label(left, range, 'dw-caption');
        if (current && (medium || !this._showAir))
            label(left, 'Feels ' + temp(current.apparent_temperature) +
                '   Humidity ' + reading(current.relative_humidity_2m) + '%', 'dw-caption');
        if (this._showAir)
            this._air(top, air, medium);
        else
            label(left, 'Open-Meteo', 'dw-weather-credit dw-secondary');
        if (medium && this._settings.get_boolean('weather-forecast') && Array.isArray(daily?.time))
            this._forecast(daily, temp);
    }

    _air(parent, result, medium) {
        const current = result?.data.current;
        const level = quality(current?.us_aqi);
        const column = box(parent, true, {
            style_class: medium ? 'dw-weather-air' : 'dw-weather-compact',
            y_align: CENTER,
        });
        const row = box(column, false, {style_class: 'dw-weather-row'});
        if (level)
            row.add_child(new St.Widget({style_class: 'dw-weather-dot', y_align: CENTER,
                style: 'background-color: ' + level.color + ';'}));
        label(row, 'US AQI ' + (level?.index ?? '—'), 'dw-weather-city');
        if (result?.stale)
            label(row, 'Stale', 'dw-caption');
        if (level?.category === 'Unhealthy for sensitive groups') {
            label(column, 'Unhealthy for');
            label(column, 'sensitive groups');
        } else {
            label(column, level?.category ?? (result === null ? 'Unavailable' : 'Loading…'));
        }
        if (medium && current) {
            label(column, 'PM2.5  ' + reading(current.pm2_5) + ' µg/m³');
            label(column, 'PM10   ' + reading(current.pm10) + ' µg/m³');
        }
        label(column, 'Model · Open-Meteo/CAMS', 'dw-weather-credit dw-secondary');
    }

    _forecast(daily, temp) {
        const strip = box(this.body, false, {x_align: CENTER});
        for (let i = 1; i <= 5; i++) {
            const date = new Date(daily.time[i] + 'T00:00:00Z');
            const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getUTCDay()];
            const column = box(strip, true, {style_class: 'dw-weather-day'});
            const header = box(column, false, {x_align: CENTER, style_class: 'dw-weather-row'});
            label(header, day ?? '—', 'dw-caption');
            icon(header, condition(daily.weather_code?.[i], 1)[1], 14);
            label(column, temp(daily.temperature_2m_max?.[i]) + ' ' +
                temp(daily.temperature_2m_min?.[i]), 'dw-weather-detail', {x_align: CENTER});
        }
    }
});
