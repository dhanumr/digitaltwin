import { Component, ViewEncapsulation } from '@angular/core';
import { DevicesPane } from '../devices-pane/devices-pane';
import { BerthsPane } from '../berths-pane/berths-pane';
import { AlertsPane } from '../alerts-pane/alerts-pane';
import { WhatifPane } from '../whatif-pane/whatif-pane';
import { InspectPane } from '../inspect-pane/inspect-pane';

/**
 * Right rail with the Berths, Alerts, What-if, Devices and Inspect tabs.
 *
 * Behaviour: engine/panels/tabs-and-controls.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'aside[app-right-panel]',
  templateUrl: './right-panel.html',
  styleUrl: './right-panel.css',
  imports: [DevicesPane, BerthsPane, AlertsPane, WhatifPane, InspectPane],
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class RightPanel {}
