import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Top bar: brand, location switcher, signed-in user, clock, speed, data source, alerts.
 *
 * Behaviour: engine/locations/location-editor.ts, engine/panels/tabs-and-controls.ts, engine/cameras/camera-events.ts, engine/auth/user-session.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'header[app-top-bar]',
  templateUrl: './top-bar.html',
  styleUrl: './top-bar.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class TopBar {}
