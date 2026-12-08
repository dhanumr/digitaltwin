import { Component, ViewEncapsulation } from '@angular/core';

/**
 * The 3D view: canvas, labels, placement banner, look-through frame, legend.
 *
 * Behaviour: engine/scene/renderer.ts, engine/scene/labels.ts, engine/cameras/look-through.ts, engine/core/main-loop.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'main[app-stage]',
  templateUrl: './stage.html',
  styleUrl: './stage.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class Stage {}
