/**
 * Open-Meteo Weather Service & Dynamic Geolocation Utility
 * Fetches real-time weather metrics without requiring any API keys.
 * Strictly adheres to dynamic geolocation: returns null on permission denial or timeout
 * without hardcoding any fallback cities or coordinates.
 */

export interface WeatherData {
  temperature: number; // Celsius (°C)
  apparentTemperature: number;
  humidity: number; // %
  weatherCode: number;
  condition: string; // e.g., "Partly Cloudy", "Clear Sky"
  category: "clear" | "cloudy" | "fog" | "rain" | "snow" | "thunderstorm";
  isDay: boolean;
  precipitation: number; // mm
  windSpeed: number; // km/h
  summary: string; // e.g., "28°C • Partly Cloudy"
  latitude: number;
  longitude: number;
  locationName?: string;
  isManualLocation?: boolean;
  fetchedAt: number;
}

/**
 * WMO Weather interpretation codes (WW) mapper
 * https://open-meteo.com/en/docs
 */
export function getWeatherConditionByCode(code: number): {
  label: string;
  category: WeatherData["category"];
} | null {
  switch (code) {
    case 0:
      return { label: "Clear Sky", category: "clear" };
    case 1:
      return { label: "Mainly Clear", category: "clear" };
    case 2:
      return { label: "Partly Cloudy", category: "cloudy" };
    case 3:
      return { label: "Overcast", category: "cloudy" };
    case 45:
    case 48:
      return { label: "Foggy", category: "fog" };
    case 51:
    case 53:
    case 55:
      return { label: "Light Drizzle", category: "rain" };
    case 56:
    case 57:
      return { label: "Freezing Drizzle", category: "rain" };
    case 61:
      return { label: "Slight Rain", category: "rain" };
    case 63:
      return { label: "Moderate Rain", category: "rain" };
    case 65:
      return { label: "Heavy Rain", category: "rain" };
    case 66:
    case 67:
      return { label: "Freezing Rain", category: "rain" };
    case 71:
    case 73:
    case 75:
      return { label: "Snowfall", category: "snow" };
    case 77:
      return { label: "Snow Grains", category: "snow" };
    case 80:
    case 81:
    case 82:
      return { label: "Rain Showers", category: "rain" };
    case 85:
    case 86:
      return { label: "Snow Showers", category: "snow" };
    case 95:
      return { label: "Thunderstorm", category: "thunderstorm" };
    case 96:
    case 99:
      return { label: "Thunderstorm with Hail", category: "thunderstorm" };
    default:
      return null;
  }
}

/**
 * Fetch current weather conditions from the Open-Meteo free API
 * @param latitude User latitude
 * @param longitude User longitude
 * @param timeoutMs Request timeout (default 7000ms)
 * @returns WeatherData object or null if request fails
 */
export async function fetchCurrentWeather(
  latitude: number,
  longitude: number,
  timeoutMs = 7000
): Promise<WeatherData | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", latitude.toFixed(4));
    url.searchParams.set("longitude", longitude.toFixed(4));
    url.searchParams.set(
      "current",
      "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m"
    );

    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      console.warn(`[Open-Meteo] HTTP Error ${res.status}: ${res.statusText}`);
      return null;
    }

    const data = await res.json();
    const current = data.current;

    if (!current) {
      return null;
    }

    const temp = Math.round((current.temperature_2m ?? 0) * 10) / 10;
    const apparent = Math.round((current.apparent_temperature ?? temp) * 10) / 10;
    if (!Number.isFinite(current.temperature_2m) || !Number.isFinite(current.weather_code)) return null;
    const weatherCode = current.weather_code;
    const description = getWeatherConditionByCode(weatherCode);
    if (!description) return null;
    const {label:condition,category} = description;

    return {
      temperature: temp,
      apparentTemperature: apparent,
      humidity: Math.round(current.relative_humidity_2m ?? 0),
      weatherCode,
      condition,
      category,
      isDay: Boolean(current.is_day),
      precipitation: Number(current.precipitation ?? 0),
      windSpeed: Math.round((current.wind_speed_10m ?? 0) * 10) / 10,
      summary: `${Math.round(temp)}°C • ${condition}`,
      latitude,
      longitude,
      fetchedAt: Date.now(),
    };
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      console.warn("[Open-Meteo] Weather request timed out");
    } else {
      console.warn("[Open-Meteo] Failed to fetch weather:", error);
    }
    return null;
  }
}

/**
 * Request user's live coordinates via browser Geolocation API.
 * STRICT: If permission is denied, or request times out, strictly returns null.
 * NO fallback coordinates or cities are ever returned.
 */
export function getUserCoordinates(
  timeoutMs = 6000
): Promise<{ latitude: number; longitude: number } | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        console.info("[Geolocation] Request timed out, proceeding with weather: null");
        resolve(null);
      }
    }, timeoutMs);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        }
      },
      (error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          // Strictly return null on permission denial or error - NO HARDCODING
          console.info(
            `[Geolocation] Location unavailable or denied (${error.code}: ${error.message}). Returning weather: null.`
          );
          resolve(null);
        }
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 300000, // 5 min cache
      }
    );
  });
}

export interface GeocodedCity {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
}

export interface ConfiguredLocation {
  type: "manual" | "geolocation";
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
}

const LOCATION_STORAGE_KEY = "drippy_configured_location";

let memoryLocation: ConfiguredLocation | null = null;

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? globalThis.localStorage ?? null : window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function getConfiguredLocation(): ConfiguredLocation | null {
  const storage = getStorage();
  if (!storage) return memoryLocation;
  try {
    const saved = storage.getItem(LOCATION_STORAGE_KEY);
    if (!saved) return null;
    const location = JSON.parse(saved);
    return isValidLocation(location) ? location : null;
  } catch {
    return memoryLocation;
  }
}

function isValidLocation(location: ConfiguredLocation | null): location is ConfiguredLocation {
  return Boolean(location && (location.type === "manual" || location.type === "geolocation") &&
    typeof location.name === "string" && Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 90 &&
    Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180);
}

const LOCATION_CHANGE = "drippy-location-change";
function windowDispatchLocationChange() {
  if (typeof window !== "undefined") window.dispatchEvent?.(new Event(LOCATION_CHANGE));
}

export function subscribeWeatherLocation(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === LOCATION_STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage",onStorage);
  window.addEventListener(LOCATION_CHANGE,listener);
  return () => {
    window.removeEventListener("storage",onStorage);
    window.removeEventListener(LOCATION_CHANGE,listener);
  };
}

export function setConfiguredLocation(location: ConfiguredLocation): void {
  memoryLocation = location;
  const storage = getStorage();
  try {
    storage?.setItem(LOCATION_STORAGE_KEY, JSON.stringify(location));
  } catch (err) {
    console.error("Failed to save location:", err);
  } finally {
    windowDispatchLocationChange();
  }
}

export function clearConfiguredLocation(): void {
  memoryLocation = null;
  const storage = getStorage();
  try {
    storage?.removeItem(LOCATION_STORAGE_KEY);
  } catch (err) {
    console.error("Failed to clear location:", err);
  } finally {
    windowDispatchLocationChange();
  }
}

/**
 * Searches cities using Open-Meteo free geocoding API
 */
export async function geocodeCity(query: string): Promise<GeocodedCity[]> {
  if (!query || query.trim().length < 2) return [];

  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", query.trim());
    url.searchParams.set("count", "5");
    url.searchParams.set("language", "en");
    url.searchParams.set("format", "json");

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
    });

    if (!res.ok) return [];

    const data = await res.json();
    if (!data.results || !Array.isArray(data.results)) return [];

    return data.results.map((r: {
      name: string;
      latitude: number;
      longitude: number;
      country?: string;
      admin1?: string;
    }) => ({
      name: r.name,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      country: r.country,
      admin1: r.admin1,
    }));
  } catch (err) {
    console.warn("[Open-Meteo] Geocoding search failed:", err);
    return [];
  }
}

/**
 * High-level helper: checks for user-configured manual city first before browser geolocation.
 * Returns null if location is denied, timed out, or weather fetch fails.
 */
let pendingCoordinates: ReturnType<typeof getUserCoordinates> | undefined;
async function resolveWeatherLocation() {
  const manual = getConfiguredLocation();
  if (manual?.type === "manual") return manual;
  pendingCoordinates ??= getUserCoordinates().finally(() => { pendingCoordinates = undefined; });
  const coordinates = await pendingCoordinates;
  return coordinates ? { ...coordinates, name:"", type:"geolocation" as const } : null;
}

export async function getLiveWeather(): Promise<WeatherData | null> {
  const location = await resolveWeatherLocation();
  if (!location) return null;
  const weather = await fetchCurrentWeather(location.latitude, location.longitude);
  if (!weather) return null;
  return location.type === "manual"
    ? {...weather, locationName:location.name, isManualLocation:true, summary:weather.summary + " (" + location.name + ")"}
    : {...weather, isManualLocation:false};
}

export interface DailyForecast {
  date: string;
  minTemperature: number;
  maxTemperature: number;
  precipitationProbability: number | null;
  rainfall: number | null;
  weatherCode: number;
  condition: string;
  category: WeatherData["category"];
  windSpeed: number | null;
}

export type OutfitWeather = WeatherData | DailyForecast;

export function localCalendarDate(instant: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year:"numeric", month:"2-digit", day:"2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return [part("year"),part("month"),part("day")].join("-");
}

export function shiftCalendarDate(date: string, days: number) {
  // UTC is used only as an arithmetic coordinate for a date without a time zone.
  const anchor = new Date(date + "T00:00:00Z");
  anchor.setUTCDate(anchor.getUTCDate() + days);
  return anchor.toISOString().slice(0,10);
}

const weekdays = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"] as const;
export function plannerCalendar(instant: Date, timezone?: string) {
  const today = localCalendarDate(instant,timezone);
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  const monday = shiftCalendarDate(today,-((weekday + 6) % 7));
  return { today, dates: Object.fromEntries(weekdays.map((day,i) => [day,shiftCalendarDate(monday,i)])) as
    Record<typeof weekdays[number], string> };
}

const DAILY_FIELDS = ["temperature_2m_min","temperature_2m_max","precipitation_probability_max","rain_sum","weather_code","wind_speed_10m_max"] as const;
const FORECAST_DAYS = 7;
const FORECAST_TTL = 15 * 60 * 1000;

interface ForecastWindow {
  timezone: string;
  start: string;
  end: string;
  byDate: Record<string,DailyForecast | undefined>;
  fetchedAt: number;
}

export type PlannerForecast =
  | {status:"ready"; window:ForecastWindow; locationName:string}
  | {status:"unavailable" | "error"; locationName:string};

export function parseDailyForecast(payload: unknown, instant: Date): ForecastWindow {
  if (!payload || typeof payload !== "object") throw new Error("Invalid forecast response");
  const {timezone,daily} = payload as {timezone?: unknown; daily?: Record<string,unknown>};
  if (typeof timezone !== "string" || !daily || !Array.isArray(daily.time)) throw new Error("Invalid forecast response");
  const start = localCalendarDate(instant,timezone);
  const end = shiftCalendarDate(start,FORECAST_DAYS - 1);
  const byDate: ForecastWindow["byDate"] = {};
  const valueAt = (field: typeof DAILY_FIELDS[number], index: number) => {
    const series = daily[field];
    const value = Array.isArray(series) ? series[index] : null;
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  daily.time.forEach((date,index) => {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date > end) return;
    const minTemperature = valueAt("temperature_2m_min",index);
    const maxTemperature = valueAt("temperature_2m_max",index);
    const weatherCode = valueAt("weather_code",index);
    const description = weatherCode === null ? null : getWeatherConditionByCode(weatherCode);
    if (minTemperature === null || maxTemperature === null || minTemperature > maxTemperature ||
      weatherCode === null || !description) return;
    const probability = valueAt("precipitation_probability_max",index);
    const rain = valueAt("rain_sum",index);
    const wind = valueAt("wind_speed_10m_max",index);
    const {label:condition,category} = description;
    byDate[date] = {date,minTemperature,maxTemperature,weatherCode,condition,category,
      precipitationProbability: probability !== null && probability >= 0 && probability <= 100 ? probability : null,
      rainfall: rain !== null && rain >= 0 ? rain : null,
      windSpeed: wind !== null && wind >= 0 ? wind : null,
    };
  });
  return {timezone,start,end,byDate,fetchedAt:instant.getTime()};
}

const forecastCache = new Map<string,ForecastWindow>();
const pendingForecasts = new Map<string,Promise<ForecastWindow>>();

async function fetchForecastWindow(latitude: number, longitude: number) {
  const requestedAt = new Date();
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude",latitude.toFixed(4));
  url.searchParams.set("longitude",longitude.toFixed(4));
  url.searchParams.set("daily",DAILY_FIELDS.join(","));
  url.searchParams.set("timezone","auto");
  url.searchParams.set("forecast_days",String(FORECAST_DAYS));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),7000);
  try {
    const response = await fetch(url.toString(),{signal:controller.signal,headers:{Accept:"application/json"}});
    if (!response.ok) throw new Error("Forecast request failed");
    return parseDailyForecast(await response.json(),requestedAt);
  } finally {
    clearTimeout(timer);
  }
}

export async function getPlannerForecast(retry = false): Promise<PlannerForecast> {
  let locationName = "";
  try {
    const location = await resolveWeatherLocation();
    if (!location) return {status:"unavailable",locationName};
    locationName = location.name;
    const {latitude,longitude} = location;
    const key = latitude.toFixed(4) + "," + longitude.toFixed(4);
    const cached = forecastCache.get(key);
    const now = new Date();
    if (!retry && cached && now.getTime() - cached.fetchedAt < FORECAST_TTL &&
        localCalendarDate(now,cached.timezone) === cached.start) {
      return {status:"ready",window:cached,locationName};
    }
    let pending = pendingForecasts.get(key);
    if (!pending) {
      pending = fetchForecastWindow(latitude,longitude).then(window => {
        forecastCache.delete(key);
        forecastCache.set(key,window);
        if (forecastCache.size > 8) forecastCache.delete(forecastCache.keys().next().value!);
        return window;
      }).finally(() => pendingForecasts.delete(key));
      pendingForecasts.set(key,pending);
    }
    return {status:"ready",window:await pending,locationName};
  } catch {
    return {status:"error",locationName};
  }
}

export function forecastOnDate(result: PlannerForecast | null, date: string, today: string) {
  if (result?.status !== "ready" || date < today || date < result.window.start || date > result.window.end) return undefined;
  return result.window.byDate[date];
}
