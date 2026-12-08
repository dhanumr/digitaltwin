import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Add or edit a Dahua camera or Mimosa antenna.
 *
 * Behaviour: engine/devices/device-manager.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'dialog[app-device-dialog]',
  templateUrl: './device-dialog.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class DeviceDialog {}
