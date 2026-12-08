import { Component, ViewEncapsulation } from '@angular/core';

/**
 * CAD layers and heights.
 *
 * Behaviour: engine/cad/dxf-import.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'dialog[app-cad-layers-dialog]',
  templateUrl: './cad-layers-dialog.html',
  styleUrl: './cad-layers-dialog.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class CadLayersDialog {}
