import { Component, ViewEncapsulation } from '@angular/core';

/**
 * AutoCAD drawing upload, tracing and placement.
 *
 * Behaviour: engine/cad/dxf-import.ts, engine/cad/pdf-import.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-cad-card]',
  templateUrl: './cad-card.html',
  styleUrl: './cad-card.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class CadCard {}
