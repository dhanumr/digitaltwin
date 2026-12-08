import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Berths tab: berth plan (Gantt) and vessel line-up.
 *
 * Behaviour: engine/panels/berth-schedule.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'div[app-berths-pane]',
  templateUrl: './berths-pane.html',
  styleUrl: './berths-pane.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class BerthsPane {}
