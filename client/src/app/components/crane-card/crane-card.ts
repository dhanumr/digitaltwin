import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Quay crane status chips, truck fleet and gate queue.
 *
 * Behaviour: engine/panels/kpis.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-crane-card]',
  templateUrl: './crane-card.html',
  styleUrl: './crane-card.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class CraneCard {}
