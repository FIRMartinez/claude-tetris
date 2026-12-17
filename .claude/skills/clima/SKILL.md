---
name: clima
description: Consulta la temperatura actual y el estado del clima de Santa Catarina, Nuevo León (o de otra ciudad si se indica) usando la API gratuita de Open-Meteo. Úsala cuando pidan el clima, la temperatura o el pronóstico del momento.
---

# Clima local

Obtiene el clima actual en tiempo real desde Open-Meteo (sin API key). Responde siempre en español y de forma breve.

## Ubicación por defecto

Santa Catarina, Nuevo León, México: latitud `25.673`, longitud `-100.458`, zona horaria `America/Monterrey`.

Si el usuario pide otra ciudad, búscala primero con la API de geocodificación (sustituye `CIUDAD`, con espacios como `%20`):

```bash
curl -s "https://geocoding-api.open-meteo.com/v1/search?name=CIUDAD&count=1&language=es"
```

Toma `latitude`, `longitude` y `timezone` del primer resultado.

## Consulta

```bash
curl -s "https://api.open-meteo.com/v1/forecast?latitude=25.673&longitude=-100.458&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&timezone=America%2FMonterrey"
```

El bloque `current` trae `temperature_2m` (°C), `apparent_temperature` (°C), `relative_humidity_2m` (%), `wind_speed_10m` (km/h), `weather_code` y `time`.

## Códigos del clima (WMO)

| Código | Estado |
|---|---|
| 0 | Despejado |
| 1, 2 | Mayormente despejado / parcialmente nublado |
| 3 | Nublado |
| 45, 48 | Niebla |
| 51, 53, 55 | Llovizna |
| 56, 57 | Llovizna helada |
| 61, 63, 65 | Lluvia |
| 66, 67 | Lluvia helada |
| 71, 73, 75, 77 | Nieve |
| 80, 81, 82 | Chubascos |
| 85, 86 | Chubascos de nieve |
| 95 | Tormenta eléctrica |
| 96, 99 | Tormenta con granizo |

## Formato de respuesta

```
<Ciudad> (<fecha y hora de la lectura>):

- **Temperatura:** X °C, con sensación térmica de Y °C
- **Estado:** <estado>
- **Humedad:** Z%
- **Viento:** W km/h
```

## Notas

- Open-Meteo actualiza los datos cada 15 minutos (`interval: 900`). Consultas más frecuentes devuelven la misma lectura; indícalo si el usuario pide repetir la consulta en menos de ese tiempo.
- Si `curl` falla o no hay respuesta JSON válida, dilo claramente y no inventes datos.
- No envíes datos personales del usuario a la API; solo coordenadas o nombre de ciudad.
