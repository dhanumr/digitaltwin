import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Alerts tab: active alerts and log.
 *
 * Behaviour: engine/panels/alerts.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'div[app-alerts-pane]',
  templateUrl: './alerts-pane.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class AlertsPane {}
