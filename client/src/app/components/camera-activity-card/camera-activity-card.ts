import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Camera activity: what the Dahua cameras detected in the last minutes.
 *
 * Behaviour: engine/cameras/camera-events.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-camera-activity-card]',
  templateUrl: './camera-activity-card.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class CameraActivityCard {}
