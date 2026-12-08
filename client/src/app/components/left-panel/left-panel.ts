import { Component, ViewEncapsulation } from '@angular/core';
import { KpiCard } from '../kpi-card/kpi-card';
import { DeviceHealthCard } from '../device-health-card/device-health-card';
import { CameraActivityCard } from '../camera-activity-card/camera-activity-card';
import { CraneCard } from '../crane-card/crane-card';
import { ViewsCard } from '../views-card/views-card';
import { LayersCard } from '../layers-card/layers-card';
import { CadCard } from '../cad-card/cad-card';
import { SiteImageCard } from '../site-image-card/site-image-card';

/**
 * Left rail: KPIs, device health, camera activity, cranes, views, layers, CAD and site image.
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'aside[app-left-panel]',
  templateUrl: './left-panel.html',
  imports: [KpiCard, DeviceHealthCard, CameraActivityCard, CraneCard, ViewsCard, LayersCard, CadCard, SiteImageCard],
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class LeftPanel {}
