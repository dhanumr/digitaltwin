import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Live KPI tiles with sparklines.
 *
 * Behaviour: engine/panels/kpis.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'section[app-kpi-card]',
  templateUrl: './kpi-card.html',
  styleUrl: './kpi-card.css',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class KpiCard {}
