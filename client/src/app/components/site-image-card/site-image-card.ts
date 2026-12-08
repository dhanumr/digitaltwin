import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Site image upload and placement.
 *
 * Behaviour: engine/site-image/site-image.ts, engine/site-image/site-image-controls.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-site-image-card]',
  templateUrl: './site-image-card.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class SiteImageCard {}
