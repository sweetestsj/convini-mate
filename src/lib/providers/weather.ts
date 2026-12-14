import { getKstDateString, nowIso } from "../date";
import type { AirQualityInfo, DailyWeatherDay, WeatherBundle } from "../types";

export const WIRYE_PLAZA_COORDS = {
  lat: 37.4814,
  lon: 127.1493,
  locationKo: "위례 지웰푸르지오 일대",
  locationEn: "Wirye Gwell Prugio, Hakam-dong, Hanam-si",
};

export interface WeatherProvider {
  name: string;
  fetchForecast(lat: number, lon: number): Promise<WeatherBundle>;
}

function interpretWmoCode(code: number): { ko: string; en: string } {
  if (code === 0) return { ko: "맑음", en: "Clear sky" };
  if (code <= 3) return { ko: "구름 조금", en: "Partly cloudy" };
  if (code <= 48) return { ko: "안개", en: "Foggy" };
  if (code <= 57) return { ko: "이슬비", en: "Drizzle" };
  if (code <= 67) return { ko: "비", en: "Rain" };
  if (code <= 77) return { ko: "눈", en: "Snow" };
  if (code <= 82) return { ko: "소나기", en: "Rain showers" };
  if (code <= 86) return { ko: "눈보라", en: "Snow showers" };
  return { ko: "천둥번개", en: "Thunderstorm" };
}

function classifyKoreanAirQuality(pm10: number, pm25: number): Pick<AirQualityInfo, "gradeKo" | "gradeEn"> {
  if (pm10 > 150 || pm25 > 75) return { gradeKo: "매우 나쁨", gradeEn: "Very Poor" };
  if (pm10 > 80 || pm25 > 35) return { gradeKo: "나쁨", gradeEn: "Poor" };
  if (pm10 > 30 || pm25 > 15) return { gradeKo: "보통", gradeEn: "Moderate" };
  return { gradeKo: "좋음", gradeEn: "Good" };
}

function buildFallbackWeather(): WeatherBundle {
  const d0 = getKstDateString(0);
  const d1 = getKstDateString(1);
  const d2 = getKstDateString(2);
  return {
    locationKo: WIRYE_PLAZA_COORDS.locationKo,
    locationEn: WIRYE_PLAZA_COORDS.locationEn,
    fetchedAt: nowIso(),
    source: "open-meteo-fallback",
    days: [
      {
        date: d0,
        labelKo: "오늘",
        tempMin: -1,
        tempMax: 7,
        precipProb: 20,
        precipMm: 0,
        weatherCode: 2,
        conditionKo: "구름 조금",
        conditionEn: "Partly cloudy",
      },
      {
        date: d1,
        labelKo: "내일",
        tempMin: -3,
        tempMax: 5,
        precipProb: 60,
        precipMm: 4.5,
        weatherCode: 61,
        conditionKo: "비",
        conditionEn: "Rain",
      },
      {
        date: d2,
        labelKo: "모레",
        tempMin: -4,
        tempMax: 4,
        precipProb: 10,
        precipMm: 0,
        weatherCode: 0,
        conditionKo: "맑음",
        conditionEn: "Clear sky",
      },
    ],
    airQuality: {
      pm10: 42,
      pm25: 22,
      gradeKo: "보통",
      gradeEn: "Moderate",
      source: "open-meteo-air-fallback",
    },
  };
}

export class OpenMeteoWeatherProvider implements WeatherProvider {
  name = "open-meteo";

  async fetchForecast(lat: number, lon: number): Promise<WeatherBundle> {
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
      `&timezone=Asia%2FSeoul&forecast_days=3`;

    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
      `&current=pm10,pm2_5&timezone=Asia%2FSeoul`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const [forecastRes, airRes] = await Promise.allSettled([
        fetch(forecastUrl, { signal: controller.signal, cache: "no-store" }),
        fetch(airUrl, { signal: controller.signal, cache: "no-store" }),
      ]);
      clearTimeout(timeout);

      if (forecastRes.status !== "fulfilled" || !forecastRes.value.ok) {
        return buildFallbackWeather();
      }

      const forecastData = (await forecastRes.value.json()) as {
        daily?: {
          time: string[];
          weather_code: number[];
          temperature_2m_max: number[];
          temperature_2m_min: number[];
          precipitation_sum: number[];
          precipitation_probability_max: number[];
        };
      };

      const daily = forecastData.daily;
      if (!daily || !daily.time?.length) {
        return buildFallbackWeather();
      }

      const labels = ["오늘", "내일", "모레"];
      const days: DailyWeatherDay[] = daily.time.slice(0, 3).map((date, idx) => {
        const code = daily.weather_code?.[idx] ?? 0;
        const cond = interpretWmoCode(code);
        return {
          date,
          labelKo: labels[idx] ?? `${idx}일 뒤`,
          tempMin: Math.round(daily.temperature_2m_min?.[idx] ?? 0),
          tempMax: Math.round(daily.temperature_2m_max?.[idx] ?? 10),
          precipProb: Math.round(daily.precipitation_probability_max?.[idx] ?? 0),
          precipMm: Number((daily.precipitation_sum?.[idx] ?? 0).toFixed(1)),
          weatherCode: code,
          conditionKo: cond.ko,
          conditionEn: cond.en,
        };
      });

      let airQuality: AirQualityInfo = {
        pm10: 38,
        pm25: 19,
        gradeKo: "보통",
        gradeEn: "Moderate",
        source: "open-meteo-air-fallback",
      };

      if (airRes.status === "fulfilled" && airRes.value.ok) {
        const airData = (await airRes.value.json()) as {
          current?: { pm10?: number; pm2_5?: number };
        };
        const pm10 = Math.round(airData.current?.pm10 ?? 38);
        const pm25 = Math.round(airData.current?.pm2_5 ?? 19);
        const grade = classifyKoreanAirQuality(pm10, pm25);
        airQuality = {
          pm10,
          pm25,
          ...grade,
          source: "open-meteo-air",
        };
      }

      return {
        locationKo: WIRYE_PLAZA_COORDS.locationKo,
        locationEn: WIRYE_PLAZA_COORDS.locationEn,
        fetchedAt: nowIso(),
        source: "open-meteo",
        days,
        airQuality,
      };
    } catch {
      return buildFallbackWeather();
    }
  }
}

const activeWeatherProvider: WeatherProvider = new OpenMeteoWeatherProvider();

export async function fetchWiryeWeather(): Promise<WeatherBundle> {
  return activeWeatherProvider.fetchForecast(
    WIRYE_PLAZA_COORDS.lat,
    WIRYE_PLAZA_COORDS.lon
  );
}
