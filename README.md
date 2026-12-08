# VAI-TWIN

An interactive 3D operations digital twin of a container terminal (Penang Port Terminal by default): berths, quay cranes, yard blocks, a terminal truck fleet and an in-gate. Operations are simulated; camera images and antenna status can come from real devices.

## Features

- **Live 3D terminal** (three.js) with orbit controls and preset views: overview, quay, yard, gate, anchorage and plan. Penang Port Terminal is laid out like the real site: an offshore wharf with the quay cranes, linked to the onshore yard by three causeways that the terminal trucks use, plus the port office building, white-roof CFS warehouses, a rail line with a container train along the landside, and the highway. The *Aerial* view looks at it from the landside like the aerial photos. Other locations can choose this layout (*Offshore wharf* in the location form).
- **Live KPIs** with sparklines: crane moves per hour, berth occupancy, yard utilisation, gate queue, truck turnaround and anchorage waiting.
- **Berth plan Gantt** (-8 h to +40 h) and vessel line-up.
- **Alerts** for crane faults, truck starvation, gate congestion, full yard blocks, long anchorage waits and offline antennas.
- **What-if planning**: change fleet size, cranes per vessel, crane rate, arrival interval, gate lanes and gate demand, then run a 24 h forecast against the default plan.
- **Disruption scenarios**: vessel bunching, two crane breakdowns, a 4 h gate surge.
- **CCTV planning**: place bullet, panoramic or fisheye cameras and see coverage and blind spots.
- **Multiple locations**: switch terminals from the Location menu, or use **+ Add location** to create one with its own layout (berths, quay cranes, yard block columns and rows, gate lanes, truck fleet). Each location runs its own twin.
- **Device overview** (header, *Device overview*): totals of cameras and antennas with online / degraded / offline counts, a breakdown per location, and a table of every device (location, status, IP, model, last seen, latency or signal) you can search, filter, sort and export as CSV. Click a row to fly to the device, even at another location. It updates live.
- **AutoCAD PDF → 3D**: upload a PDF plotted from AutoCAD (left panel, *CAD drawing*). Its vector outlines are read with their AutoCAD layers (or grouped by colour if the PDF has no layers), the sheet border is dropped, and you pick the page if there are several. Then set layer types and heights as for DXF, and use **Calibrate scale**: click both ends of a known distance (a scale bar or a quay length) and enter it in metres. A scanned or image-only PDF becomes the site image instead, and **Trace outline** lets you click the corners of buildings and blocks to add them with a type and height. Try `samples/sample-terminal.pdf`.
- **Drawing + aerial photo**: when a drawing is loaded the simulated terminal is hidden (toggle *Hide the simulated terminal*), so only your drawing and site image show. Upload a satellite/aerial photo as the *Site image*, then **Align to photo**: click two points on the drawing and the same two points on the photo, and the drawing is scaled, turned and moved to match. Lower the photo opacity to compare where they differ. Separate line segments are joined into closed outlines, filled areas count as solids, and layers of unknown type use *Auto*, which raises closed outlines by size.
- **AutoCAD drawings → 3D**: upload a location's DXF (left panel, *CAD drawing*). Closed outlines are extruded by layer: buildings, yard blocks and walls get heights, quay/paved layers become flat areas, roads and other layers are drawn as lines. *Layers & heights…* sets each layer's type and height (guessed from layer names such as BLDG, YARD, QUAY, ROAD, FENCE). Units come from the drawing (or set them), and scale, move, rotate and mirror line it up with the site; a new drawing is turned so its quay layer faces the water. DWG files are converted to DXF on your computer when the free ODA File Converter is installed and the app runs through the local server. Try `samples/sample-terminal.dxf`.
- **Site image**: upload an aerial photo, drone shot, site plan or a PDF drawing (its first page) for a location (left panel, *Site image*). It is laid under the 3D terminal; use opacity, width, move and rotate to line it up.
- **Real camera images in 3D**: click a camera, pick a *Live feed* source, then calibrate heading, mounting height, tilt and lens FOV. *View through camera* shows the model from the camera with the real image on top so you can line them up. Once calibrated, the image is projected onto the 3D ground.
  Sources: uploaded image, snapshot URL (polled), MJPEG URL, HLS (.m3u8), video URL, **Dahua snapshot** and **Dahua live video** (through the local proxy and go2rtc).
- **Devices tab**: add, edit, move and remove cameras and antennas for the selected location. A Dahua camera needs its IP, login and channel (optionally live video through go2rtc); a Mimosa radio needs its IP and SNMP community. Click the map to place the device, then calibrate it from the Inspect tab. Devices can also be added to another location; they appear in the middle of that site until moved.
- **Capture real view**: refreshes every camera with a feed at the location and stitches their calibrated images into one top-down picture of the site. Download it as a PNG or use it as the location's site image. *Save 3D view as image* saves the current 3D view.
- **Sign-in**: when run through the local server, VAI-TWIN asks for a login. The first visit creates the admin account; admins can add operator or admin users (header, *Users*) and only admins can add or remove devices.
- **Antennas**: place Wi-Fi APs, point-to-point radio links or LTE/5G cells. Each shows online state, signal, SNR, throughput and uptime from a **Mimosa radio** (through the local proxy) or any JSON status URL, and is simulated until connected.

Locations, cameras, antennas and calibration are saved in the browser (localStorage), and uploaded images in IndexedDB, so they stay on the computer and browser where you set them up.

## Running it

You need Node.js 20 or newer. Once, install and build the Angular app:

```
npm run setup
npm run build
```

Then start the local server (live Dahua and Mimosa support, sign-in, device health):

```
npm start
```

and open http://localhost:8080. After changing the app, run `npm run build` again and reload the page. For live reload while developing, keep `npm start` running and run `npm run dev` in a second terminal, then open http://localhost:4200 (API calls are forwarded to the server on port 8080). An internet connection is needed for the fonts and, when used, the PDF and HLS readers loaded from their CDNs.

## Project structure

The app is an Angular project in `client/`; the local server is plain Node.js in `server/`.

```
client/src/
  index.html, styles.css, main.ts       page shell, shared design tokens, bootstrap
  app/app.ts                            shows the sign-in page at /login, otherwise the twin
  app/login/                            sign-in and first-run admin setup (login.ts/.html/.css)
  app/twin-page/                        the twin page: layout grid and shared styles; starts the engine
  app/components/<name>/                one component per panel and dialog, each with .ts, .html and .css:
    top-bar, left-panel, kpi-card, device-health-card, camera-activity-card, crane-card, views-card,
    layers-card, cad-card, site-image-card, stage, right-panel, berths-pane, alerts-pane, whatif-pane,
    devices-pane, inspect-pane, location-dialog, device-overview-dialog, cad-layers-dialog,
    users-dialog, device-dialog
  app/engine/                           the 3D engine and simulation, one module per feature:
    boot.ts                             starts every module in order once the components are on screen
    core/        helpers, locations, terminal layout, time formatting, main loop, shared state
    sim/         simulation state, truck routing, yard and crane operations, step, metrics and alerts,
                 warm-up, forecast
    scene/       renderer and camera, terrain, quay and causeways, buildings, Penang landside and site
                 features, light masts, containers, cranes, vessels, trucks, labels, camera views,
                 layers, per-frame sync, site labels
    panels/      tabs and controls, KPIs, berth schedule, alerts, what-if
    cameras/     live feeds, look-through calibration, real view capture, camera events
    antennas/    antennas and their status, example antennas
    devices/     device manager, device health, device overview
    cad/         DXF and PDF drawing import
    cctv/, site-image/, storage/, selection/, locations/, auth/
server/
  proxy.js                              start command (loads proxy.mjs)
  proxy.mjs                             routes each request to its module
  lib/  config, http-utils, auth, dahua, mimosa, snmp, go2rtc, devices, health, camera-events,
        cad-convert, static-files
```

## AutoCAD drawings

- **DXF** (recommended): in AutoCAD use *Save As > AutoCAD DXF* (ASCII). Lines, polylines (including arcs), arcs and circles are read. Block references (INSERT) are skipped, so *Explode* blocks you want to see, and close outlines (`PEDIT > Close`) so they can be extruded.
- **DWG**: install the free **ODA File Converter** from the Open Design Alliance website. The local server finds it in `C:\Program Files\ODA\...` automatically, or set `"odaConverter": "C:\\path\\to\\ODAFileConverter.exe"` in `server/config.json`. The DWG is converted on your computer and never uploaded anywhere.
- **PDF / PNG / JPG** exports of drawings: upload them as the *Site image* to use as a flat underlay.
- The drawing, its layer settings and alignment are saved per location in this browser.

## Device health (is everything connected?)

When the app runs through `node server/proxy.js`, the server checks every Dahua camera and Mimosa radio every 15 seconds (set `"healthEvery"` in `server/config.json` to change it) and pushes changes to every open browser instantly:

- **Dahua**: opens a network connection to the camera's web port, then logs in and asks for the device type. *Online* = reachable and login OK; *degraded* = reachable but the login is refused, the web API fails, or it answers slower than 1.5 s; *offline* = not reachable.
- **Mimosa**: asks the radio for its uptime over SNMP. *Online* = SNMP answers; *degraded* = the radio answers on its web port but SNMP does not (SNMP off or wrong community) or it is slow; *offline* = no answer at all.
- Cameras with a direct URL and antennas with a status URL are checked by the browser from their own feed or poll.

What you see:

- **3D map**: a green / amber / red beacon over every connected camera and on every antenna mast. A device that goes down pulses red and gets a "⚠ name · offline" label, even when labels are off. Simulated antennas are blue. Toggle with the *Device status markers* layer.
- **Alerts**: offline devices raise a red alert and degraded ones an amber one, with the reason and the time last seen. Click an alert to fly to the device. The alert clears by itself when the device comes back.
- **Device health** (left panel): how many devices at this location are online, degraded or offline, and whether the live monitor is connected.
- **Devices tab**: each device's state, response time and last-seen time, plus an **up / down log** of every change.
- **Test connection** in the Add / Edit device form checks the address and login before you save.

How to verify a real device: add it in the Devices tab, press **Test connection** (it should say *Online · … login OK*), save and place it, and check it turns green on the map. Then unplug it or block it: within about 15 seconds it turns red, an alert appears and the log records *online → offline*. Plug it back in and it returns to green and the alert clears.

## Camera input (driving the twin from what the cameras see)

The local server opens each Dahua camera's smart-event channel (`eventManager.cgi`, with the camera login) and streams every detection to the app:

- **On the map**: each detection becomes an *observed* marker (vehicle, person, vessel) placed where it is, using the camera's calibration (bottom of the detected box, projected onto the ground). Plate numbers from ANPR are attached to the vehicle. Markers fade after two minutes.
- **Mode** (header): **Simulated** ignores the cameras; **Live** hides the simulated trucks and shows only what the cameras detect; **Blended** (default) keeps the simulation and steers its external-truck demand from the vehicles the cameras count.
- **Camera activity** (left panel): vehicles and people seen in the last 15 minutes, in/out counts, last plate, and how many camera event channels are connected. **Devices tab > Observed activity** lists each detection; the camera's Inspect panel shows its event channel state and has **Send test event** (admins) to try the pipeline without a real detection.

What to enable on each Dahua camera (web UI, *Setting > Event > IVS* or *Smart Plan*):

1. Turn on **IVS** (or *Smart Motion Detection* on cameras without IVS) and draw the rules: **Tripwire** across gate lanes and roads (set the direction), **Intrusion** for restricted areas such as the quay apron. Set the object filter to *Human* and *Vehicle* where offered.
2. For gate cameras with ANPR, enable **ITC / Traffic** plate recognition.
3. For counting, enable **People Counting** / **Vehicle Counting** if the model has it.
4. Make sure the user in `server/config.json` may read events (the *admin* user can; a custom user needs *Event* rights). Events are on by default for every Dahua camera; set `"events": false` for a camera to skip it.
5. Calibrate the camera in VAI-TWIN (*View through camera*), otherwise markers are placed roughly in front of it.

## Sign-in

`node server/proxy.js` puts the whole app behind a login. On the first visit to http://localhost:8080 you create the admin account. Users are stored in `server/users.json` with scrypt-hashed passwords; sessions last 12 hours and use an HttpOnly, SameSite=Strict cookie. Five wrong passwords lock that computer out for 5 minutes. Both `users.json` and `config.json` are git-ignored. Restarting the server signs everyone out.

The page published as a claude.ai artifact has no server behind it, so it cannot enforce a login. Use the local server whenever access needs to be controlled.

## Connecting Dahua cameras and Mimosa radios

Browsers cannot log in to cameras or radios directly (digest auth, RTSP, SNMP, CORS), so `server/proxy.js` does it for them. It listens on `127.0.0.1` only, and its API only answers pages it serves itself to a signed-in user.

1. Easiest: sign in as admin, open the **Devices** tab and use **+ Add camera** / **+ Add antenna**. The proxy saves the device and its login in `server/config.json`, which is git-ignored.
2. Or copy `server/config.example.json` to `server/config.json` and edit it by hand; changes are picked up automatically.

### Dahua

- **Snapshots** use the camera's `snapshot.cgi` with its login. In the app choose *Dahua snapshot (local proxy)* and enter the camera ID from `config.json` (for example `gate1`). Pick a refresh interval of 1 to 5 seconds.
- **Live video**: browsers cannot play RTSP, so run [go2rtc](https://github.com/AlexxIT/go2rtc) next to the proxy with a `go2rtc.yaml` such as:

  ```yaml
  streams:
    gate1: rtsp://admin:PASSWORD@192.168.1.108:554/cam/realmonitor?channel=1&subtype=1
  ```

  Keep `go2rtc.yaml` out of git too, since it holds the login. Then choose *Dahua live video (go2rtc)* in the app and enter the stream name (`gate1`). `subtype=1` is the lighter sub-stream, which suits the browser.

  Simpler: tick *Live video through go2rtc* when adding the camera in the Devices tab. If go2rtc is running, the proxy registers the camera's RTSP stream with it automatically (and again each time the proxy starts).

### Mimosa

The proxy polls each radio over SNMP v2c (enable SNMP on the radio and set the community). Out of the box it reads uptime, interface up/down and throughput from the standard interface counters (`ifIndex` picks the wireless/ethernet interface). Signal, SNR and peer count come from Mimosa's own MIB: put those OIDs in `signalOid`, `snrOid` and `peersOid` (with a divisor if the value is in tenths). Take them from the MIB file for your radio model from Mimosa support. In the app, click an antenna, set *Data source* to *Mimosa radio (local proxy)*, and enter the radio's ID from `config.json`.

### Custom status URL

An antenna can also poll any URL that returns JSON such as `{"online": true, "rssi": -61, "snr": 28, "clients": 24, "throughput_mbps": 310, "uptime": 86400}` (fields may also sit under `data`). The URL must allow cross-origin requests, or be served through the proxy.

### Limits

- The published claude.ai artifact can show uploaded images and public HTTPS feeds, but it cannot reach the local proxy or devices on your network. Use the local copy for Dahua and Mimosa.
- A feed whose server does not allow cross-origin access still shows in the camera panel, but it cannot be projected into 3D. Feeds through the proxy do not have this problem.
