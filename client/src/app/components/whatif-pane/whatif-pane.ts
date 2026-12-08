import { Component, ViewEncapsulation } from '@angular/core';

/**
 * What-if tab: plan parameters, forecast, disruption scenarios, CCTV and antenna planning.
 *
 * Behaviour: engine/panels/what-if.ts, engine/cctv/cctv-planning.ts, engine/antennas/antennas.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'div[app-whatif-pane]',
  templateUrl: './whatif-pane.html',
  styleUrl: './whatif-pane.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class WhatifPane {}
