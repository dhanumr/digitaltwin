import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Inspect tab: details of the selected vessel, crane, block, camera or antenna.
 *
 * Behaviour: engine/selection/inspector.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'div[app-inspect-pane]',
  templateUrl: './inspect-pane.html',
  styleUrl: './inspect-pane.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class InspectPane {}
