type ForecastSection = 'atmosphere' | 'ocean' | 'renewables'

const descriptions: Record<ForecastSection, Record<string, string>> = {
  atmosphere: {
    wind: 'Forecasts wind speed 10 metres above the ground.',
    temperature: 'Forecasts air temperature 2 metres above the ground.',
    pressure: 'Forecasts air pressure adjusted to sea level, showing areas of high and low pressure.',
    surfacepressure: 'Forecasts air pressure at the surface of the land or sea.',
    water: 'Forecasts the total amount of water vapour in the atmosphere above each location.',
    humidity: 'Forecasts the relative humidity of the air near the surface.',
    heatindex: 'Forecasts how hot the air feels in shaded conditions, combining temperature and humidity.',
    dewpoint: 'Forecasts the temperature at which moisture in the air would begin to condense.',
    rainfall: 'Forecasts the total rainfall during each displayed forecast interval.',
    precipitation: 'Forecasts the total rainfall accumulated over the selected forecast period.',
    cape: 'Forecasts the energy available to rising air, which can help thunderstorms develop.',
    cin: 'Forecasts the energy that inhibits rising air and can suppress thunderstorm development.',
    height500: 'Forecasts the height of the 500 hPa pressure surface, showing mid-level ridges and troughs.',
  },
  ocean: {
    temperature: 'Forecasts seawater temperature at the selected depth.',
    current: 'Forecasts the speed of ocean currents at the selected depth.',
    salinity: 'Forecasts the salt content of seawater at the selected depth.',
    height: 'Forecasts the height of the sea surface relative to the model’s reference level.',
  },
  renewables: {
    'wind-density': 'Forecasts the wind power available per square metre at the modelled height.',
    'wind-capacity': 'Estimates how much of a hypothetical wind turbine’s rated capacity the wind could produce.',
    'wind-generation': 'Estimates the power output of a hypothetical wind turbine under the forecast wind conditions.',
    'solar-yield': 'Estimates the average output of a solar panel per unit of installed capacity.',
    'otec-surface': 'Forecasts sea surface temperature for screening ocean thermal energy resources.',
    'otec-deep': 'Forecasts the deepest available seawater temperature for screening ocean thermal energy resources.',
    'otec-difference': 'Forecasts the temperature difference between surface water and the deepest available water.',
    'otec-persistence': 'Shows the share of forecast days with a surface-to-deep temperature difference of at least 20 °C.',
    'ocean-current': 'Forecasts the speed of surface ocean currents for resource screening.',
    'wave-flux': 'Estimates the energy carried by ocean waves per metre of wavefront.',
  },
}

export function forecastLayerSummary(section: ForecastSection, id: string, label: string): string {
  return descriptions[section][id] || `Forecasts ${label.toLowerCase()} for the selected place and time.`
}
