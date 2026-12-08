import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Camera view presets.
 *
 * Behaviour: engine/scene/camera-views.ts, engine/panels/tabs-and-controls.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-views-card]',
  templateUrl: './views-card.html',
  styleUrl: './views-card.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class ViewsCard {}
