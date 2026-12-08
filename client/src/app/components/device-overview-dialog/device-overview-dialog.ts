import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Device overview: every camera and antenna across all locations.
 *
 * Behaviour: engine/devices/device-overview.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'dialog[app-device-overview-dialog]',
  templateUrl: './device-overview-dialog.html',
  styleUrl: './device-overview-dialog.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class DeviceOverviewDialog {}
