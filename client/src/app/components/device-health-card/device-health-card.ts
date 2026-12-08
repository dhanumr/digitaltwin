import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Device health summary for this location.
 *
 * Behaviour: engine/devices/device-health.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-device-health-card]',
  templateUrl: './device-health-card.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class DeviceHealthCard {}
