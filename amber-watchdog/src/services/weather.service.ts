import axios from 'axios';
import { Config } from '../config/index.js';
import { WeatherForecastResponse } from '../types/index.js';

let cachedForecast: {
  time: string;
  sunset: string;
  sunrise: string;
  remainingSunlightHours: number;
  cloudCoverMean: number;
  currentCloudCover: number;
} | null = null;

export function createWeatherService(config: Config) {
  async function getForecast() {
    if (!config.features.enableWeatherForecast) {
      return null;
    }

    if (cachedForecast) {
      console.log('[Weather] Using cached forecast');
      return cachedForecast;
    }

    const lat = config.weather.lat ?? -32.93;
    const lon = config.weather.lon ?? 151.78;
    const response = (await axios.get('https://api.open-meteo.com/v1/forecast', {
      params: {
        latitude: lat,
        longitude: lon,
        current: 'temperature_2m,precipitation,rain,showers,is_day,cloud_cover',
        timezone: 'auto',
        daily: 'sunset,sunrise,daylight_duration,sunshine_duration,cloud_cover_max,cloud_cover_mean,cloud_cover_min',
        forecast_days: 1,
      },
    })) as { data: WeatherForecastResponse };

    const now = new Date();
    const sunset = new Date(response.data.daily.sunset[0]);

    const remainingSunlightHours = Math.round(((sunset.getTime() - now.getTime()) / (1000 * 60 * 60)) * 10) / 10;
    cachedForecast = {
      time: response.data.current.time,
      sunset: new Date(response.data.daily.sunset[0]).toLocaleTimeString(),
      sunrise: new Date(response.data.daily.sunrise[0]).toLocaleTimeString(),
      remainingSunlightHours,
      cloudCoverMean: response.data.daily.cloud_cover_mean[0],
      currentCloudCover: response.data.current.cloud_cover,
    };
    return cachedForecast;
  }

  return {
    getForecast,
  };
}

export type WeatherService = ReturnType<typeof createWeatherService>;
