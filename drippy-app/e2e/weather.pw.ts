import { expect, test } from "@playwright/test";

test("shows dated forecasts, handles gaps and retries a changed manual city", async ({page}, info) => {
  await page.clock.setFixedTime(new Date("2026-03-11T00:30:00Z"));
  await page.addInitScript(() => {
    const key = "drippy_configured_location";
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({
      type:"manual",name:"Tokyo",latitude:35.7,longitude:139.7,
    }));
  });
  await page.route("**/api/{autotag,vton,curate}", route => route.abort());
  let tokyoRequests = 0;
  let mumbaiRequests = 0;
  await page.route("**/api.open-meteo.com/**", route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("current")) return route.fulfill({json:{current:{temperature_2m:30,weather_code:0}}});
    const tokyo = url.searchParams.get("latitude") === "35.7000";
    if (tokyo) tokyoRequests++;
    else if (++mumbaiRequests === 1) return route.fulfill({status:503});
    return route.fulfill({json:{
      timezone:tokyo ? "Asia/Tokyo" : "Asia/Kolkata",
      daily:{
        time:["2026-03-11","2026-03-12"],
        temperature_2m_min:tokyo ? [8,20] : [22,24],
        temperature_2m_max:tokyo ? [13,31] : [32,34],
        precipitation_probability_max:[80,0],rain_sum:[5,0],weather_code:[63,0],wind_speed_10m_max:[36,8],
      },
    }});
  });

  await page.goto("/planner");
  const daily = page.getByRole("region",{name:"Daily weather"});
  const day = (name: string) => page.getByRole("button",{name:new RegExp("^" + name + "\\b")});
  await expect(daily).toContainText("Tokyo");
  await expect(daily).toContainText("Forecast unavailable for past dates");
  await day("Wed").click();
  await expect(daily).toContainText("2026-03-11");
  await expect(daily).toContainText("Forecast · Moderate Rain · 8°–13°C");
  await expect(daily).toContainText("80% precipitation · 5 mm rain · Wind up to 36 km/h");
  await page.screenshot({path:info.outputPath("daily-weather.png"),animations:"disabled"});
  await day("Thu").click();
  await expect(daily).toContainText("20°–31°C");
  await day("Fri").click();
  await expect(daily).toContainText("Forecast unavailable for this date");
  await expect(page.getByRole("button",{name:"Curate Day"})).toBeEnabled();
  expect(tokyoRequests).toBe(1);

  await page.getByRole("link",{name:"Settings"}).click();
  await page.getByRole("button",{name:"Mumbai",exact:true}).click();
  await expect(page.getByText("Current conditions · 30°C")).toBeVisible();
  await page.getByRole("link",{name:"Planner"}).click();
  await day("Wed").click();
  await expect(daily).toContainText("Mumbai");
  await expect(daily).toContainText("Could not load the forecast");
  await expect(daily).not.toContainText("30°C");
  await daily.getByRole("button",{name:"Retry forecast"}).click();
  await expect(daily).toContainText("22°–32°C");
  expect(mumbaiRequests).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
});
