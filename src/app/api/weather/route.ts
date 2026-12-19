import { NextRequest, NextResponse } from 'next/server';

function describeWmoCode(code: number): { label: string; isRainy: boolean } {
  if (code === 0) return { label: 'Clear sky', isRainy: false };
  if (code <= 3) return { label: 'Soft clouds', isRainy: false };
  if (code <= 48) return { label: 'Misty', isRainy: false };
  if (code <= 67) return { label: 'Light rain', isRainy: true };
  if (code <= 77) return { label: 'Snowy', isRainy: true };
  if (code <= 82) return { label: 'Rain showers', isRainy: true };
  if (code >= 95) return { label: 'Stormy', isRainy: true };
  return { label: 'Partly cloudy', isRainy: false };
}

export async function GET(req: NextRequest) {
  try {
    const cityRaw = (req.nextUrl.searchParams.get('city')?.trim() || '').slice(0, 80);
    if (!cityRaw || cityRaw.toLowerCase() === 'campus & city') {
      return NextResponse.json({ available: false });
    }

    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        cityRaw
      )}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!geoRes.ok) return NextResponse.json({ available: false });

    const geo = await geoRes.json();
    const place = geo?.results?.[0];
    if (!place) return NextResponse.json({ available: false });

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max&forecast_days=1&timezone=auto`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!wxRes.ok) return NextResponse.json({ available: false });

    const wx = await wxRes.json();
    const cur = wx?.current;
    if (!cur) return NextResponse.json({ available: false });

    const tempC = Math.round(Number(cur.temperature_2m));
    const feelsLikeC = Math.round(Number(cur.apparent_temperature ?? tempC));
    const windKmh = Math.round(Number(cur.wind_speed_10m ?? 0));
    const { label, isRainy } = describeWmoCode(Number(cur.weather_code ?? 0));

    const minC =
      wx?.daily?.temperature_2m_min?.[0] !== undefined
        ? Math.round(Number(wx.daily.temperature_2m_min[0]))
        : undefined;
    const maxC =
      wx?.daily?.temperature_2m_max?.[0] !== undefined
        ? Math.round(Number(wx.daily.temperature_2m_max[0]))
        : undefined;
    const maxWindKmh =
      wx?.daily?.wind_speed_10m_max?.[0] !== undefined
        ? Math.round(Number(wx.daily.wind_speed_10m_max[0]))
        : windKmh;
    const tempSwingC =
      minC !== undefined && maxC !== undefined ? maxC - minC : undefined;

    const alerts: string[] = [];
    if (isRainy) alerts.push('bring umbrella & closed-toe shoes');
    if (tempSwingC !== undefined && tempSwingC >= 9) {
      alerts.push(`${tempSwingC}°C swing (${minC}°–${maxC}°) · pack a removable layer`);
    }
    if (maxWindKmh >= 24) alerts.push('gusty wind · trousers or heavier hems help');

    const summary = `${tempC}°C (feels ${feelsLikeC}°C), ${label}${
      windKmh >= 18 ? ', breezy' : ''
    }`;

    return NextResponse.json({
      available: true,
      weather: {
        city: place.name,
        tempC,
        feelsLikeC,
        condition: label,
        windKmh,
        isRainy,
        minC,
        maxC,
        tempSwingC,
        layerAlert: alerts.join(' · ') || undefined,
        summary,
      },
    });
  } catch {
    return NextResponse.json({ available: false });
  }
}
