# Public files — stable format

Files in this folder are for external use (e.g. DataBus / open-bus-map-search).
Their format does not change. A breaking change gets a new file with a new `v`; the old file keeps working.

## origin-departures.json

Updated every night with the previous Israel service day.
URL: `https://kavbochan.app/bus/data/public/origin-departures.json` (CORS open).

```json
{"v":1,"source":"https://kavbochan.app/bus/","updated":"2026-11-30T03:43Z","def":"...",
 "cats":["early","ontime","late_5_10","late_10_20","late_20_plus"],
 "days":[{"d":"2026-11-29","o":[279,62966,3623,2201,954]}]}
```

- `o` — number of trips per category, in `cats` order, by departure from the first stop vs. the timetable.
- `early` — left more than 2 minutes before schedule. `ontime` — up to 5 minutes late.
- measured trips = sum of `o`. Days without a measurement are not listed.
