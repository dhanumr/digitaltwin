import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Layer toggles for the 3D map.
 *
 * Behaviour: engine/scene/layers.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-layers-card]',
  templateUrl: './layers-card.html',
  styleUrl: './layers-card.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class LayersCard {}
