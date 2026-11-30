# VAI-TWIN

An interactive 3D operations digital twin of a container terminal (Penang Port Terminal by default): berths, quay cranes, yard blocks, a terminal truck fleet and an in-gate. Operations are simulated; camera images and antenna status can come from real devices.

## Features

- **Live 3D terminal** (three.js) with orbit controls and preset views: overview, quay, yard, gate, anchorage and plan.
- **Live KPIs** with sparklines: crane moves per hour, berth occupancy, yard utilisation, gate queue, truck turnaround and anchorage waiting.
- **Berth plan Gantt** (-8 h to +40 h) and vessel line-up.
- **Alerts** for crane faults, truck starvation, gate congestion, full yard blocks, long anchorage waits and offline antennas.
- **What-if planning**: change fleet size, cranes per vessel, crane rate, arrival interval, gate lanes and gate demand, then run a 24 h forecast against the default plan.
- **Disruption scenarios**: vessel bunching, two crane breakdowns, a 4 h gate surge.
- **CCTV planning**: place bullet, panoramic or fisheye cameras and see coverage and blind spots.
- **Multiple locations**: switch terminals from the Location menu, or use **+ Add location** to create one with its own layout (berths, quay cranes, yard block columns and rows, gate lanes, truck fleet). Each location runs its own twin.
- **Site image**: upload an aerial photo, drone shot or site plan for a location (left panel, *Site image*). It is laid under the 3D terminal; use opacity, width, move and rotate to line it up.
- **Real camera images in 3D**: click a camera, pick a *Live feed* source, then calibrate heading, mounting height, tilt and lens FOV. *View through camera* shows the model from the camera with the real image on top so you can line them up. Once calibrated, the image is projected onto the 3D ground.
  Sources: uploaded image, snapshot URL (polled), MJPEG URL, HLS (.m3u8), video URL, **Dahua snapshot** and **Dahua live video** (through the local proxy and go2rtc).
- **Antennas**: place Wi-Fi APs, point-to-point radio links or LTE/5G cells. Each shows online state, signal, SNR, throughput and uptime from a **Mimosa radio** (through the local proxy) or any JSON status URL, and is simulated until connected.

Locations, cameras, antennas and calibration are saved in the browser (localStorage), and uploaded images in IndexedDB, so they stay on the computer and browser where you set them up.

## Running it

The simplest way, with live Dahua and Mimosa support, is the bundled proxy (Node.js 18+, no packages to install):

```
node server/proxy.js
```

Then open http://localhost:8080. Without device integration you can also just open `index.html` or serve the folder with any static server. An internet connection is needed to load three.js and the fonts from their CDNs.

## Connecting Dahua cameras and Mimosa radios

Browsers cannot log in to cameras or radios directly (digest auth, RTSP, SNMP, CORS), so `server/proxy.js` does it for them. It listens on `127.0.0.1` only.

1. Copy `server/config.example.json` to `server/config.json` and fill in your devices. `config.json` is git-ignored, so logins are never committed.
2. Restart `node server/proxy.js` (later edits to `config.json` are picked up automatically). Check http://localhost:8080/api/health.

### Dahua

- **Snapshots** use the camera's `snapshot.cgi` with its login. In the app choose *Dahua snapshot (local proxy)* and enter the camera ID from `config.json` (for example `gate1`). Pick a refresh interval of 1 to 5 seconds.
- **Live video**: browsers cannot play RTSP, so run [go2rtc](https://github.com/AlexxIT/go2rtc) next to the proxy with a `go2rtc.yaml` such as:

  ```yaml
  streams:
    gate1: rtsp://admin:PASSWORD@192.168.1.108:554/cam/realmonitor?channel=1&subtype=1
  ```

  Keep `go2rtc.yaml` out of git too, since it holds the login. Then choose *Dahua live video (go2rtc)* in the app and enter the stream name (`gate1`). `subtype=1` is the lighter sub-stream, which suits the browser.

### Mimosa

The proxy polls each radio over SNMP v2c (enable SNMP on the radio and set the community). Out of the box it reads uptime, interface up/down and throughput from the standard interface counters (`ifIndex` picks the wireless/ethernet interface). Signal, SNR and peer count come from Mimosa's own MIB: put those OIDs in `signalOid`, `snrOid` and `peersOid` (with a divisor if the value is in tenths). Take them from the MIB file for your radio model from Mimosa support. In the app, click an antenna, set *Data source* to *Mimosa radio (local proxy)*, and enter the radio's ID from `config.json`.

### Custom status URL

An antenna can also poll any URL that returns JSON such as `{"online": true, "rssi": -61, "snr": 28, "clients": 24, "throughput_mbps": 310, "uptime": 86400}` (fields may also sit under `data`). The URL must allow cross-origin requests, or be served through the proxy.

### Limits

- The published claude.ai artifact can show uploaded images and public HTTPS feeds, but it cannot reach the local proxy or devices on your network. Use the local copy for Dahua and Mimosa.
- A feed whose server does not allow cross-origin access still shows in the camera panel, but it cannot be projected into 3D. Feeds through the proxy do not have this problem.
