export type HourlyConditions = {
  time: (number | null)[]
  weather_code: (number | null)[]
  is_day: (number | null)[]
}

const conditions = {
  sunny: { label: 'Sunny', icon: 'i-mdi-weather-sunny', tone: 'sun' },
  clear: { label: 'Clear night', icon: 'i-mdi-weather-night', tone: 'night' },
  mostlyClear: { label: 'Mostly sunny', icon: 'i-mdi-weather-partly-cloudy', tone: 'sun' },
  mostlyClearNight: { label: 'Mostly clear', icon: 'i-mdi-weather-night-partly-cloudy', tone: 'night' },
  partlyCloudy: { label: 'Partly cloudy', icon: 'i-mdi-weather-partly-cloudy', tone: 'sun' },
  partlyCloudyNight: { label: 'Partly cloudy', icon: 'i-mdi-weather-night-partly-cloudy', tone: 'night' },
  cloudy: { label: 'Cloudy', icon: 'i-mdi-weather-cloudy', tone: 'cloud' },
  fog: { label: 'Fog', icon: 'i-mdi-weather-fog', tone: 'cloud' },
  lightRain: { label: 'Light rain', icon: 'i-mdi-weather-rainy', tone: 'rain' },
  rain: { label: 'Rain', icon: 'i-mdi-weather-rainy', tone: 'rain' },
  heavyRain: { label: 'Heavy rain', icon: 'i-mdi-weather-pouring', tone: 'rain' },
  freezingRain: { label: 'Freezing rain', icon: 'i-mdi-weather-snowy-rainy', tone: 'snow' },
  snowy: { label: 'Snow', icon: 'i-mdi-weather-snowy', tone: 'snow' },
  stormy: { label: 'Thunderstorm', icon: 'i-mdi-weather-lightning-rainy', tone: 'storm' },
  hail: { label: 'Storm with hail', icon: 'i-mdi-weather-hail', tone: 'storm' },
  windy: { label: 'Windy', icon: 'i-mdi-weather-windy', tone: 'wind' },
  hot: { label: 'Hot', icon: 'i-mdi-thermometer-high', tone: 'sun' },
  dry: { label: 'No rain', icon: 'i-mdi-water-off-outline', tone: 'cloud' },
  unknown: { label: 'Unavailable', icon: '', tone: 'cloud' },
}
type Condition = typeof conditions[keyof typeof conditions]
export const forecastConditionIcons = [...new Set(Object.values(conditions).map(condition => condition.icon).filter(Boolean))]

function hourlyCondition(code: number | null, daylight: boolean): Condition | undefined {
  switch (code) {
    case 0: return daylight ? conditions.sunny : conditions.clear
    case 1: return daylight ? conditions.mostlyClear : conditions.mostlyClearNight
    case 2: return daylight ? conditions.partlyCloudy : conditions.partlyCloudyNight
    case 3: return conditions.cloudy
    case 45: case 48: return conditions.fog
    case 51: case 53: case 55: case 61: case 80: return conditions.lightRain
    case 63: case 81: return conditions.rain
    case 65: case 82: return conditions.heavyRain
    case 56: case 57: case 66: case 67: return conditions.freezingRain
    case 71: case 73: case 75: case 77: case 85: case 86: return conditions.snowy
    case 95: case 97: return conditions.stormy
    case 96: case 99: return conditions.hail
  }
}

export function indexHourlyConditions(hourly?: HourlyConditions) {
  const result = new Map<number, Condition>()
  if (!Array.isArray(hourly?.time) || !Array.isArray(hourly.weather_code) || !Array.isArray(hourly.is_day)) return result

  hourly.time.forEach((seconds, index) => {
    const daylight = hourly.is_day[index]
    if (seconds === null || !Number.isFinite(seconds) || (daylight !== 0 && daylight !== 1)) return
    const condition = hourlyCondition(hourly.weather_code[index], daylight === 1)
    if (condition) result.set(seconds * 1000, condition)
  })
  return result
}

export function forecastOutlook(guidance: Condition | undefined, rain?: number | null, wind?: number | null, temperature?: number | null) {
  const windy = typeof wind === 'number' && Number.isFinite(wind) && wind >= 10
  const fairWeather = guidance?.tone === 'sun' || guidance?.tone === 'night' || guidance === conditions.cloudy

  if (guidance && !(windy && fairWeather)) {
    return { ...guidance, detail: `${guidance.label} · Open-Meteo`, usesGuidance: true }
  }
  if (!guidance && typeof rain === 'number' && Number.isFinite(rain) && rain > 0) {
    return { ...conditions.rain, detail: 'Rain forecast during the upcoming AIFS interval', usesGuidance: false }
  }
  if (windy) return { ...conditions.windy, detail: 'Forecast wind of at least 10 m/s', usesGuidance: false }
  if (typeof temperature === 'number' && Number.isFinite(temperature) && temperature >= 32) {
    return { ...conditions.hot, detail: 'Forecast air temperature of at least 32 °C', usesGuidance: false }
  }
  if (rain === 0) return { ...conditions.dry, detail: 'No rain forecast during the upcoming AIFS interval', usesGuidance: false }
  return { ...conditions.unknown, detail: 'Weather outlook unavailable', usesGuidance: false }
}
