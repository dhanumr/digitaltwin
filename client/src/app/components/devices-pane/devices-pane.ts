import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Devices tab: cameras and antennas at this location, logs and real view capture.
 *
 * Behaviour: engine/devices/device-manager.ts, engine/cameras/real-view-capture.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'div[app-devices-pane]',
  templateUrl: './devices-pane.html',
  styleUrl: './devices-pane.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class DevicesPane {}
