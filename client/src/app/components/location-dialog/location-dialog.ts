import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Add or edit a terminal location.
 *
 * Behaviour: engine/locations/location-editor.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'dialog[app-location-dialog]',
  templateUrl: './location-dialog.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class LocationDialog {}
