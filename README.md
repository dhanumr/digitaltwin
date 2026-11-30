# VAI-TWIN

An interactive 3D operations digital twin of a simulated container terminal (Mutiara Container Terminal): 3 berths, 12 quay cranes, 28 yard blocks, a terminal truck fleet and an in-gate. All data is simulated.

## Features

- **Live 3D terminal** (three.js) with orbit controls and preset views: overview, quay, yard, gate, anchorage and plan.
- **Live KPIs** with sparklines: crane moves per hour, berth occupancy, yard utilisation, gate queue, truck turnaround and anchorage waiting.
- **Berth plan Gantt** (-8 h to +40 h) and vessel line-up.
- **Alerts** for crane faults, truck starvation, gate congestion, full yard blocks and long anchorage waits.
- **What-if planning**: change fleet size, cranes per vessel, crane rate, arrival interval, gate lanes and gate demand, then run a 24 h forecast against the default plan.
- **Disruption scenarios**: vessel bunching, two crane breakdowns, a 4 h gate surge.
- **CCTV planning**: place bullet, panoramic or fisheye cameras and see coverage and blind spots.
- Simulation speed from pause to 300x.

## Running it

It is a single self-contained page. Open `index.html` in a modern browser, or serve the folder:

```
npx serve .
```

It needs an internet connection to load three.js and the fonts from their CDNs.
