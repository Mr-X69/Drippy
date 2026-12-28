import { afterEach, expect, it, vi } from "vitest";
import {
  clearConfiguredLocation, forecastOnDate, getPlannerForecast, localCalendarDate,
  parseDailyForecast, plannerCalendar, setConfiguredLocation,
} from "@/lib/weather";
import { generateDeterministicOutfit } from "@/lib/outfit-engine";
import type { WardrobeItem } from "@/lib/db";

const instant = new Date("2026-03-11T00:30:00Z");
function response(timezone = "Asia/Tokyo") {
  return {timezone,daily:{
    time:["2026-03-10","2026-03-11","2026-03-12","2026-03-13","2026-03-18"],
    temperature_2m_min:[18,8,21,null,9], temperature_2m_max:[22,13,32,17,19],
    precipitation_probability_max:[20,85,0,null,0], rain_sum:[0,5,0,null,0],
    weather_code:[0,63,0,99,0], wind_speed_10m_max:[11,36,8,null,5],
  }};
}
function manual(latitude: number) {
  setConfiguredLocation({type:"manual",name:"Test City",latitude,longitude:139});
}
afterEach(() => { clearConfiguredLocation(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("uses the forecast city's calendar across UTC midnight, DST and a year boundary", () => {
  expect(localCalendarDate(instant,"America/Los_Angeles")).toBe("2026-03-10");
  expect(localCalendarDate(instant,"Asia/Tokyo")).toBe("2026-03-11");
  expect(plannerCalendar(new Date("2026-03-08T10:30Z"),"America/Los_Angeles")).toMatchObject({
    today:"2026-03-08", dates:{Mon:"2026-03-02",Sun:"2026-03-08"},
  });
  expect(plannerCalendar(new Date("2026-01-01T12:00Z"),"Pacific/Auckland").dates).toMatchObject({
    Mon:"2025-12-29",Sun:"2026-01-04",
  });
});

it("parses actual daily rows and excludes past dates, invalid rows and dates beyond the horizon", () => {
  const window = parseDailyForecast(response(),instant);
  const result = {status:"ready",locationName:"Tokyo",window} as const;
  expect(forecastOnDate(result,"2026-03-11",window.start)).toMatchObject({
    minTemperature:8,maxTemperature:13,precipitationProbability:85,rainfall:5,weatherCode:63,
    category:"rain",windSpeed:36,
  });
  for (const date of ["2026-03-10","2026-03-13","2026-03-17","2026-03-18"]) {
    expect(forecastOnDate(result,date,window.start)).toBeUndefined();
  }
  expect(forecastOnDate(result,"2026-03-11","2026-03-12")).toBeUndefined();
  expect(parseDailyForecast(response("America/Los_Angeles"),instant).byDate["2026-03-10"]).toBeDefined();
});

it("reuses identical in-flight and cached date windows and refreshes TTL, dates and cities", async () => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(instant);
  manual(35);
  const fetch = vi.fn(async () => Response.json(response()));
  vi.stubGlobal("fetch",fetch);
  const gps = vi.fn();
  vi.stubGlobal("window",{});
  vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:gps}});
  const results = await Promise.all([getPlannerForecast(),getPlannerForecast()]);
  expect(results[0]).toEqual(results[1]);
  expect(results[0].status).toBe("ready");
  expect(gps).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining("timezone=auto"),expect.anything());
  await getPlannerForecast();
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.setSystemTime(instant.getTime() + 16 * 60_000);
  await getPlannerForecast();
  expect(fetch).toHaveBeenCalledTimes(2);
  vi.setSystemTime(new Date("2026-03-11T14:58:00Z"));
  await getPlannerForecast();
  vi.setSystemTime(new Date("2026-03-11T15:01:00Z"));
  await getPlannerForecast();
  expect(fetch).toHaveBeenCalledTimes(4);
  manual(36);
  await getPlannerForecast();
  expect(fetch).toHaveBeenCalledTimes(5);
  await getPlannerForecast(true);
  expect(fetch).toHaveBeenCalledTimes(6);
});

it("keeps a failing manual city, retries failures and requests GPS only without a manual city", async () => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(instant);
  const gps = vi.fn((success: (position: object) => void, failure: (error: object) => void) => {
    if (!failure) throw new Error("Expected a geolocation error callback");
    success({coords:{latitude:38,longitude:140}});
  });
  vi.stubGlobal("window",{});
  vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:gps}});
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
    .mockRejectedValueOnce(new TypeError("Offline")).mockImplementation(async () => Response.json(response()));
  vi.stubGlobal("fetch",fetch);
  manual(37);
  expect(await getPlannerForecast()).toEqual({status:"error",locationName:"Test City"});
  expect(await getPlannerForecast(true)).toEqual({status:"error",locationName:"Test City"});
  expect(gps).not.toHaveBeenCalled();
  clearConfiguredLocation();
  expect((await getPlannerForecast()).status).toBe("ready");
  expect(gps).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining("latitude=38.0000"),expect.anything());
  gps.mockImplementationOnce((success,failure) => {
    expect(typeof success).toBe("function");
    failure({code:1,message:"Location denied"});
  });
  expect((await getPlannerForecast()).status).toBe("unavailable");
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("ranks recorded wet-weather footwear, cold layers and breathable clothing for their own days", () => {
  const piece = (id: number,category: string,name: string): WardrobeItem =>
    ({id,category,name,color:"Black",tags:[],season:[],favorite:false,imageUrl:"",createdAt:0});
  const inventory = [
    piece(1,"tops","Sleeveless top"),piece(2,"tops","Linen top"),piece(3,"bottoms","Pants"),
    piece(4,"shoes","Suede shoes"),piece(5,"shoes","Waterproof boots"),
    piece(6,"outerwear","Waterproof windbreaker"),
  ];
  const window = parseDailyForecast(response(),instant);
  const wet = generateDeterministicOutfit({inventory,weather:window.byDate["2026-03-11"]}).outfit!;
  expect(wet).toMatchObject({footwear:{id:5},outerwear:{id:6}});
  expect(wet.reasoning).toMatch(/wind-resistant/);
  const hot = generateDeterministicOutfit({inventory,weather:window.byDate["2026-03-12"]}).outfit!;
  expect(hot.top?.id).toBe(2);
  expect(hot.outerwear).toBeUndefined();
  const unavailable = generateDeterministicOutfit({inventory}).outfit!;
  expect(unavailable.reasoning).toContain("unverified");
  expect(unavailable.footwear?.id).toBe(4);
});
